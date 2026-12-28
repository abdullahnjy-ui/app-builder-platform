// graphicsPipeline.js — وحدة الرسوميات المعزولة لمشروع racing-world (Three.js)
// أصلها من ملف المستخدم، مع تعديلات للتوافق مع اللعبة الحالية (انظر README: «ما فُعّل وما لم يُفعّل»).
// مفاتيح الجودة: low / medium / high — تُختار تلقائياً حسب الجهاز، أو يدوياً بـ ?q=low|medium|high

import * as THREE from 'three';

export const GRAPHICS_PRESETS = {
  low: {
    instanceCount: 80,
    enableRayTracingFallback: false,
    envSize: 0,
    envEvery: 0,
    subdivisionLevel: 1,
    enableFeatherGroom: false,
    enableVolumetricLight: false,
    enableMotionBlur: false,
    exposure: 1.0,
  },
  medium: {
    instanceCount: 200,
    enableRayTracingFallback: true,
    envSize: 64,
    envEvery: 300,
    subdivisionLevel: 2,
    enableFeatherGroom: false,
    enableVolumetricLight: true,
    enableMotionBlur: true,
    exposure: 1.05,
  },
  high: {
    instanceCount: 400,
    enableRayTracingFallback: true,
    envSize: 256,
    envEvery: 120,
    subdivisionLevel: 3,
    enableFeatherGroom: false,
    enableVolumetricLight: true,
    enableMotionBlur: true,
    exposure: 1.08,
  },
};

// اختيار الجودة: ?q=… يغلب، وإلا الجوال (لمس) = medium والحاسوب = high
export function pickGraphicsPreset() {
  try {
    const q = new URLSearchParams(location.search).get('q');
    if (q === 'low' || q === 'medium' || q === 'high') return q;
    if (matchMedia('(pointer: coarse)').matches) return 'medium';
  } catch (_e) { /* نتجاهل */ }
  return 'high';
}

// 2. PBR — طلاء السيارة بطبقة لامعة (clearcoat). في low نبقي الخامة العادية الأخف.
export function createCarPaint(color, presetName = 'medium') {
  if (presetName === 'low') {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.35 });
  }
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.28,
    metalness: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
}

export function applyRacingWorldGraphics({
  renderer,
  scene,
  camera,
  vehicle,
  sunDirection = new THREE.Vector3(0.4, 0.7, 0.5).normalize(),
  presetName = 'medium',
  // هذان البندان معطّلان افتراضياً لأن اللعبة فيها سماء وحواجز طريق خاصة بها
  // (الحواجز هنا خط مستقيم والمضمار متعرّج، والسماء هنا نصف قطرها 400 فتخفي الجبال البعيدة).
  enableBarriers = false,
  enableSky = false,
}) {
  const cfg = (presetName === 'low' || presetName === 'high') ? GRAPHICS_PRESETS[presetName] : GRAPHICS_PRESETS.medium;
  const dummy = new THREE.Object3D();

  // 12. ACES Tone Mapping — معايرة الألوان ومنع احتراق الإضاءة
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cfg.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // 1. Instancing — استنساخ العناصر المتكررة (اختياري، معطّل هنا)
  let barriers = null;
  if (enableBarriers) {
    const barrierGeo = new THREE.BoxGeometry(1.2, 0.9, 0.4);
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45, metalness: 0.15 });
    barriers = new THREE.InstancedMesh(barrierGeo, barrierMat, cfg.instanceCount);
    for (let i = 0; i < cfg.instanceCount; i++) {
      const side = i % 2 === 0 ? -10 : 10;
      const z = -Math.floor(i / 2) * 6;
      dummy.position.set(side, 0.45, z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      barriers.setMatrixAt(i, dummy.matrix);
    }
    barriers.instanceMatrix.needsUpdate = true;
    scene.add(barriers);
  }

  // 3. انعكاسات بيئية — بديل خفيف (ليس تتبّع أشعة حقيقياً): CubeCamera حول السيارة
  // تُحدَّث كل 2 إلى 5 ثوانٍ فقط (حسب الجودة)، وتُخفى السيارة لحظة اللقطة كي لا تنعكس على نفسها.
  let cubeCamera = null, cubeRT = null, pmrem = null, envRT = null, frame = 0;
  if (cfg.enableRayTracingFallback && cfg.envSize > 0) {
    cubeRT = new THREE.WebGLCubeRenderTarget(cfg.envSize, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    cubeCamera = new THREE.CubeCamera(0.5, 500, cubeRT);
    scene.add(cubeCamera);
    pmrem = new THREE.PMREMGenerator(renderer);
    scene.environmentIntensity = 0.35;
  }
  function refreshEnvironment() {
    if (!cubeCamera || !vehicle) return;
    const wasVisible = vehicle.visible;
    vehicle.visible = false;
    cubeCamera.position.copy(vehicle.position);
    cubeCamera.position.y += 1.5;
    cubeCamera.update(renderer, scene);
    vehicle.visible = wasVisible;
    const next = pmrem.fromCubemap(cubeRT.texture);
    scene.environment = next.texture;
    if (envRT) envRT.dispose();
    envRT = next;
  }

  // 4. LOD — جاهز للاستعمال (غير مُضاف للمشهد؛ العجلات الحالية أسطوانات خفيفة)
  const lod = new THREE.LOD();
  const segmentsByLevel = [8, 16, 32];
  const seg = segmentsByLevel[Math.min(cfg.subdivisionLevel - 1, 2)];
  lod.addLevel(new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.16, seg, seg * 2), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7 })), 0);
  lod.addLevel(new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.16, 6, 12), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 })), 35);

  // 5. Feather Groom — معطّل دائماً هنا (لا معنى له في سباق سيارات)
  const featherGroup = new THREE.Group();
  featherGroup.visible = false;

  // 6. Inverse Kinematics — حل IK مبسط (جاهز، غير مستعمل في هذه اللعبة)
  function solveSimpleIK(joint, targetWorldPos, factor = 0.25) {
    const currentQuat = joint.quaternion.clone();
    joint.lookAt(targetWorldPos);
    const targetQuat = joint.quaternion.clone();
    joint.quaternion.copy(currentQuat).slerp(targetQuat, factor);
  }

  // 7. Rayleigh Scattering — سماء بتشتت الضوء (اختيارية، معطّلة هنا)
  let skyMesh = null;
  if (enableSky) {
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: sunDirection.clone() },
        uZenithColor: { value: new THREE.Color(0x1e3a8a) },
        uHorizonColor: { value: new THREE.Color(0xfbbf24) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          float sunGlow = pow(max(dot(dir, normalize(uSunDir)), 0.0), 12.0);
          vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.55));
          col += vec3(1.0, 0.85, 0.55) * sunGlow * 0.65;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    skyMesh = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), skyMat);
    scene.add(skyMesh);
  }

  // 8. Emission — انبعاث ضوئي للمصابيح (يُستعمل في بناء السيارة)
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 3.0 });
  const taillightMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 2.5 });

  // 9. Volumetric Light — مخروطان خفيفان أمام السيارة (المحور +Z هو الأمام في هذه اللعبة)
  const volumetricGroup = new THREE.Group();
  volumetricGroup.visible = cfg.enableVolumetricLight;
  if (cfg.enableVolumetricLight) {
    const beamGeo = new THREE.ConeGeometry(1.3, 8, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const x of [-0.72, 0.72]) {
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.rotation.x = -Math.PI / 2;      // قمة المخروط عند السيارة واتساعه للأمام
      beam.position.set(x, 0.98, 2.2 + 4);
      beam.renderOrder = 2;
      volumetricGroup.add(beam);
    }
  }
  if (vehicle) vehicle.add(volumetricGroup);

  // 10. حركة السرعة — توسيع زاوية الرؤية مع السرعة (ليس ضبابية حركة حقيقية)
  function updateMotionBlur(speed, baseFov = 60) {
    if (!cfg.enableMotionBlur) return 0;
    const factor = THREE.MathUtils.clamp(speed / 160, 0, 1);
    const target = baseFov + factor * 12;
    if (Math.abs(camera.fov - target) > 0.02) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, target, 0.1);
      camera.updateProjectionMatrix();
    }
    return factor;
  }

  // 11. Quaternion Rotation — دوران سلس بدون قفل محاور
  function rotateSmoothly(object3D, targetEuler, alpha = 0.15) {
    const targetQuat = new THREE.Quaternion().setFromEuler(targetEuler);
    object3D.quaternion.slerp(targetQuat, alpha);
  }

  refreshEnvironment();

  return {
    preset: presetName,
    materials: { carPaintMat: null, headlightMat, taillightMat },
    objects: { barriers, skyMesh, featherGroup, volumetricGroup, lod, cubeCamera },
    // speed بالكم/س
    update({ speed = 0, targetEuler = null, ikJoint = null, ikTarget = null } = {}) {
      frame++;
      if (cubeCamera && frame % cfg.envEvery === 0) refreshEnvironment();
      if (vehicle && targetEuler) rotateSmoothly(vehicle, targetEuler, 0.15);
      if (ikJoint && ikTarget) solveSimpleIK(ikJoint, ikTarget, 0.25);
      return updateMotionBlur(speed);
    },
  };
}
