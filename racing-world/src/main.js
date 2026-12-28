import * as THREE from 'three';
import { createAudio } from './audio.js';
import { applyRacingWorldGraphics, createCarPaint, pickGraphicsPreset } from './graphicsPipeline.js';

const root = document.querySelector('#game-root');
const $ = (id) => document.getElementById(id);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc4e4);
scene.fog = new THREE.Fog(0xb9d3e6, 110, 520);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, .1, 900);
camera.position.set(0, 7, 13);
const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
root.appendChild(renderer.domElement);
const gfxPreset = pickGraphicsPreset();

scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x4a5a3a, 1.9));
const sun = new THREE.DirectionalLight(0xfff0d0, 2.6);
sun.position.set(-70, 90, -40); sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.left=-100; sun.shadow.camera.right=100; sun.shadow.camera.top=100; sun.shadow.camera.bottom=-100;
scene.add(sun);

const mat = (color, roughness=.8, metalness=0) => new THREE.MeshStandardMaterial({color,roughness,metalness});
const sandMat=mat(0x56743d), roadMat=mat(0x353b43,.9), lineMat=mat(0xf2f0e6), yellowMat=mat(0xe8b923), darkMat=mat(0x111820), tireMat=mat(0x090b0e), glassMat=new THREE.MeshStandardMaterial({color:0x193344,metalness:.45,roughness:.2});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400,1400),sandMat); ground.rotation.x=-Math.PI/2; ground.position.y=-.12; ground.receiveShadow=true; scene.add(ground);

// Closed oval circuit: elliptical centerline.
const RX=48, RZ=31, ROAD_W=12, SEGMENTS=240;
function centerAt(t){
  const a=t*Math.PI*2;
  const w=1+.08*Math.sin(3*a+.6)+.04*Math.sin(5*a+1.9);
  return {x:RX*w*Math.cos(a), z:RZ*w*Math.sin(a)};
}
// Offset is measured perpendicular to the road, so the road keeps a constant width in curves.
function pointAt(t, offset=0, y=0){
  const c=centerAt(t),c2=centerAt(t+.0005);
  const dx=c2.x-c.x,dz=c2.z-c.z,l=Math.hypot(dx,dz)||1;
  return new THREE.Vector3(c.x+(dz/l)*offset,y,c.z-(dx/l)*offset);
}
const TRACK_LEN=(()=>{let L=0,p=centerAt(0);for(let i=1;i<=720;i++){const q=centerAt(i/720);L+=Math.hypot(q.x-p.x,q.z-p.z);p=q;}return L;})();
function makeRibbon(inner, outer, material, y=.02){
  const verts=[], idx=[];
  for(let i=0;i<=SEGMENTS;i++){
    const t=i/SEGMENTS;
    const p1=pointAt(t,inner,y),p2=pointAt(t,outer,y);
    verts.push(p1.x,p1.y,p1.z,p2.x,p2.y,p2.z);
    if(i<SEGMENTS){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.setIndex(idx);g.computeVertexNormals();
  const mesh=new THREE.Mesh(g,material);mesh.receiveShadow=true;scene.add(mesh);return mesh;
}
makeRibbon(-ROAD_W/2,ROAD_W/2,roadMat,.015);
makeRibbon(-ROAD_W/2-.25,-ROAD_W/2+.05,lineMat,.035);
makeRibbon(ROAD_W/2-.05,ROAD_W/2+.25,yellowMat,.035);
makeRibbon(-ROAD_W/2-1.2,-ROAD_W/2-.65,mat(0x8f9690),.025);
makeRibbon(ROAD_W/2+.65,ROAD_W/2+1.2,mat(0x8f9690),.025);

// Dashed center markers.
for(let i=0;i<SEGMENTS;i+=6){const t=i/SEGMENTS;const p=pointAt(t,0,.045);const dash=new THREE.Mesh(new THREE.BoxGeometry(.22,.035,2.0),lineMat);dash.position.copy(p);dash.rotation.y=-t*Math.PI*2;scene.add(dash);}

// Alpine environment: sky dome, snowy mountains, pine forest, rocks, guardrails, sun glare.
(function sky(){
  const g=new THREE.SphereGeometry(700,24,16),cols=[],pos=g.attributes.position;
  const top=new THREE.Color(0x4f8fd0),mid=new THREE.Color(0xa9cdea),low=new THREE.Color(0xe4eef5);
  for(let i=0;i<pos.count;i++){const h=Math.max(0,pos.getY(i)/700);const c=h<.25?low.clone().lerp(mid,h/.25):mid.clone().lerp(top,Math.min(1,(h-.25)/.6));cols.push(c.r,c.g,c.b);}
  g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
  const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide,fog:false}));scene.add(m);
})();
function rnd(a,b){return a+Math.random()*(b-a);}
function makeMountain(x,z,radius,height){
  const g=new THREE.ConeGeometry(radius,height,14,8),pos=g.attributes.position,cols=[];
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i),k=1-(y+height/2)/height;
    if(y<height/2-.01){pos.setX(i,pos.getX(i)*(1+(Math.random()-.5)*.28*k));pos.setZ(i,pos.getZ(i)*(1+(Math.random()-.5)*.28*k));pos.setY(i,y+(Math.random()-.5)*height*.05);}
  }
  g.computeVertexNormals();
  const n=g.toNonIndexed(),p2=n.attributes.position;
  for(let i=0;i<p2.count;i++){const h=(p2.getY(i)+height/2)/height;const c=h>.62?new THREE.Color(0xf4f7fa):h>.45?new THREE.Color(0x8b8f94):new THREE.Color(0x4f6a3f).lerp(new THREE.Color(0x6f6f68),h*1.6);cols.push(c.r,c.g,c.b);}
  n.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
  const m=new THREE.Mesh(n,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,flatShading:true}));
  m.position.set(x,height/2-1,z);m.castShadow=false;scene.add(m);
}
for(let i=0;i<30;i++){
  const a=i/30*Math.PI*2+rnd(-.08,.08),r=rnd(150,230);
  makeMountain(Math.cos(a)*r*1.25,Math.sin(a)*r,rnd(45,80),rnd(70,150));
}
// Pine forest (instanced for speed).
{
  const N=520,trunkG=new THREE.CylinderGeometry(.25,.35,2.2,6),coneG=new THREE.ConeGeometry(2.1,6,8);
  const trunks=new THREE.InstancedMesh(trunkG,mat(0x5a4330),N),cones=new THREE.InstancedMesh(coneG,mat(0x2f5a34,.9),N);
  const d=new THREE.Object3D();let k=0;
  while(k<N){
    const a=Math.random()*Math.PI*2,r=rnd(.9,1.9);
    const x=Math.cos(a)*RX*r*1.05,z=Math.sin(a)*RZ*r*1.05;
    const t=((Math.atan2(z/RZ,x/RX)/(Math.PI*2))+1)%1;
    const rd=pointAt(t,0,0);if(Math.hypot(x-rd.x,z-rd.z)<ROAD_W/2+7)continue;
    const sc=rnd(.8,1.7);
    d.position.set(x,1.1*sc,z);d.scale.set(sc,sc,sc);d.rotation.set(0,Math.random()*6,0);d.updateMatrix();trunks.setMatrixAt(k,d.matrix);
    d.position.y=(2.2+3)*sc;d.updateMatrix();cones.setMatrixAt(k,d.matrix);k++;
  }
  trunks.castShadow=cones.castShadow=true;scene.add(trunks);scene.add(cones);
}
// Boulders near the road shoulder.
for(let i=0;i<46;i++){
  const t=Math.random(),side=Math.random()>.5?1:-1,p=pointAt(t,side*(ROAD_W/2+rnd(7,18)),.1);
  const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(rnd(.9,3.2),0),mat(Math.random()>.5?0x77736c:0x5f5d58,.95));
  rock.position.copy(p);rock.scale.y=rnd(.55,1);rock.rotation.set(Math.random(),Math.random(),Math.random());rock.castShadow=true;scene.add(rock);
}
// Guardrails on both sides (instanced boxes following the road).
{
  const M=110,railG=new THREE.BoxGeometry(.18,.55,3.6),postG=new THREE.BoxGeometry(.14,.8,.14);
  const rails=new THREE.InstancedMesh(railG,mat(0xb9bec3,.45,.6),M*2),posts=new THREE.InstancedMesh(postG,mat(0x6d7378),M*2);
  const d=new THREE.Object3D();let k=0;
  for(const side of [-1,1])for(let i=0;i<M;i++){
    const t=i/M,p=pointAt(t,side*(ROAD_W/2+2.1),0),tan=tangentAt(t);
    d.position.set(p.x,.62,p.z);d.rotation.set(0,Math.atan2(tan.x,tan.z),0);d.updateMatrix();rails.setMatrixAt(k,d.matrix);
    d.position.y=.4;d.updateMatrix();posts.setMatrixAt(k,d.matrix);k++;
  }
  rails.castShadow=true;scene.add(rails);scene.add(posts);
}
// Sun glare sprite (soft additive flare toward the sun).
(function glare(){
  try{
    const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');if(!x)return;
    const g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,250,225,.95)');g.addColorStop(.25,'rgba(255,235,170,.45)');g.addColorStop(1,'rgba(255,220,150,0)');
    x.fillStyle=g;x.fillRect(0,0,128,128);
    const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),blending:THREE.AdditiveBlending,depthWrite:false,transparent:true,fog:false}));
    sp.position.copy(sun.position).normalize().multiplyScalar(560);sp.scale.set(190,190,1);scene.add(sp);
  }catch(e){}
})();

// Start/finish gantry and checker stripe.
const startP=pointAt(0,0);
const gantry=new THREE.Group();gantry.position.set(startP.x,0,startP.z);
const beam=new THREE.Mesh(new THREE.BoxGeometry(ROAD_W+2,.55,.45),mat(0x202b37));beam.position.y=5;gantry.add(beam);
for(const x of [-ROAD_W/2-0.5,ROAD_W/2+0.5]){const pillar=new THREE.Mesh(new THREE.BoxGeometry(.45,5,.45),mat(0x202b37));pillar.position.set(x,2.5,0);gantry.add(pillar);}
scene.add(gantry);
const startLine=new THREE.Mesh(new THREE.BoxGeometry(ROAD_W,.05,1.2),lineMat);startLine.position.set(startP.x,.07,startP.z);scene.add(startLine);

// Car builder. Local forward direction is +Z; model is rotated to track tangent.
function buildCar(color=0xff5636,scale){
  const car=new THREE.Group();
  if(scale)car.scale.set(scale[0],scale[1],scale[2]);
  const paint=createCarPaint(color,gfxPreset);
  const body=new THREE.Mesh(new THREE.BoxGeometry(2.25,.65,4.25),paint);body.position.y=.85;body.castShadow=true;car.add(body);
  const hood=new THREE.Mesh(new THREE.BoxGeometry(2.05,.22,1.05),paint);hood.position.set(0,1.18,1.25);car.add(hood);
  const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.55,.78,1.8),glassMat);cabin.position.set(0,1.48,-.25);cabin.castShadow=true;car.add(cabin);
  const roof=new THREE.Mesh(new THREE.BoxGeometry(1.48,.12,1.55),paint);roof.position.set(0,1.9,-.25);car.add(roof);
  const bumper=new THREE.Mesh(new THREE.BoxGeometry(2.1,.25,.25),darkMat);bumper.position.set(0,.62,2.12);car.add(bumper);
  const wheels=[];
  for(const x of [-1.12,1.12])for(const z of [-1.35,1.35]){
    const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.43,.43,.28,16),tireMat);wheel.rotation.z=Math.PI/2;wheel.position.set(x,.48,z);wheel.castShadow=true;car.add(wheel);wheels.push(wheel);
    const hub=new THREE.Mesh(new THREE.CylinderGeometry(.19,.19,.3,12),mat(0x9ba5ad,.3,.7));hub.rotation.z=Math.PI/2;hub.position.copy(wheel.position);car.add(hub);
  }
  const lights=new THREE.MeshStandardMaterial({color:0xffe6a3,emissive:0xffe6a3,emissiveIntensity:2.2,roughness:.3});for(const x of [-.72,.72]){const l=new THREE.Mesh(new THREE.BoxGeometry(.42,.18,.08),lights);l.position.set(x,.98,2.14);car.add(l);}
  const tail=new THREE.MeshStandardMaterial({color:0xff2a1a,emissive:0xff2210,emissiveIntensity:1.6,roughness:.3});
  for(const x of [-.78,.78]){const l=new THREE.Mesh(new THREE.BoxGeometry(.5,.2,.08),tail);l.position.set(x,1.0,-2.14);car.add(l);}
  const wingMat=mat(0x14181d,.4,.3);
  const wing=new THREE.Mesh(new THREE.BoxGeometry(2.3,.1,.62),wingMat);wing.position.set(0,1.78,-2.0);wing.castShadow=true;car.add(wing);
  for(const x of [-.75,.75]){const st=new THREE.Mesh(new THREE.BoxGeometry(.1,.6,.18),wingMat);st.position.set(x,1.45,-1.95);car.add(st);}
  for(const x of [-1.18,1.18]){const mr=new THREE.Mesh(new THREE.BoxGeometry(.18,.14,.3),mat(color,.3,.3));mr.position.set(x,1.3,.55);car.add(mr);}
  const diff=new THREE.Mesh(new THREE.BoxGeometry(1.7,.22,.3),darkMat);diff.position.set(0,.55,-2.1);car.add(diff);
  car.userData.wheels=wheels;return car;
}
const player=new THREE.Group();scene.add(player);
const opponents=[
 {mesh:new THREE.Group(),progress:.012,speed:18,lane:-2.0},
 {mesh:new THREE.Group(),progress:.025,speed:19,lane:2.0},
 {mesh:new THREE.Group(),progress:.04,speed:17,lane:0}
];
opponents.forEach(o=>scene.add(o.mesh));
const gfx=applyRacingWorldGraphics({renderer,scene,camera,vehicle:player,presetName:gfxPreset});

const state={running:false,paused:false,started:false,progress:0,speed:0,steer:0,lap:1,time:0,finished:false,keys:{},countdown:0};
const TOTAL_LAPS=3, BRAKE=28;
const CARS=[
  {name:'سبورت',desc:'متوازنة في كل شيء',max:37,acc:17,grip:1,scale:[1,1,1]},
  {name:'جي تي',desc:'الأسرع لكن توجيهها أثقل',max:43,acc:14,grip:.82,scale:[1,.94,1.07]},
  {name:'تيربو',desc:'تسارع قوي وتوجيه خفيف',max:34,acc:23,grip:1.2,scale:[1.05,1,.97]}
];
const COLORS=[['أحمر',0xd8242a],['أزرق',0x2c7be0],['أخضر',0x17a05a],['أصفر',0xf0b323],['أبيض',0xf1f1f1],['بنفسجي',0x8a3fd0]];
const DIFFS=[['سهل',.5],['متوسط',.72],['صعب',.9]];
const BASE_OPP=[18,19,17];
const oppSpeed=i=>CARS[opts.car].max*DIFFS[opts.diff][1]*BASE_OPP[i]/19;
const opts={car:0,color:0,diff:1};
const audio=createAudio();
const curCar=()=>CARS[opts.car];
const SHARED=new Set([sandMat,roadMat,lineMat,yellowMat,darkMat,tireMat,glassMat]);
function disposeTree(o){o.traverse(n=>{if(n.geometry)n.geometry.dispose();if(n.material){(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>{if(!SHARED.has(m))m.dispose();});}});}
function swapModel(group,color,scale){
  while(group.children.length){const c=group.children[0];group.remove(c);disposeTree(c);}
  const c=buildCar(color,scale);group.add(c);group.userData.wheels=c.userData.wheels;
}
let oppColor=-1;
function applyOptions(rebuildPlayer=true){
  const C=curCar(),pc=COLORS[opts.color][1];
  if(rebuildPlayer)swapModel(player,pc,C.scale);
  if(oppColor!==pc){oppColor=pc;
    const pool=[0xf0b323,0x17a05a,0x2c7be0,0xd8242a,0x8a3fd0,0xf1f1f1].filter(c=>c!==pc);
    opponents.forEach((o,i)=>swapModel(o.mesh,pool[i],null));}
  opponents.forEach((o,i)=>{o.speed=oppSpeed(i);});
}
applyOptions();
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const wrap=t=>((t%1)+1)%1;
function tangentAt(t){const p1=pointAt(t),p2=pointAt(t+.001);return p2.sub(p1).normalize();}
function placeCar(mesh,progress,lane=0){
  const t=wrap(progress),p=pointAt(t,lane,.02),tan=tangentAt(t);
  mesh.position.set(p.x,.02,p.z);mesh.rotation.y=Math.atan2(tan.x,tan.z);
}
function updateHud(){
  $('speed').textContent=Math.round(state.speed*3.6);
  $('lap').textContent=`${Math.min(state.lap,TOTAL_LAPS)} / ${TOTAL_LAPS}`;
  const ranking=1+opponents.filter(o=>o.progress>state.progress).length;
  $('position').textContent=`${ranking} / 4`;
  const m=Math.floor(state.time/60),s=(state.time%60).toFixed(1).padStart(4,'0');
  $('timer').textContent=`${String(m).padStart(2,'0')}:${s}`;
}
function finish(){
  state.running=false;state.finished=true;audio.engine(0,false);audio.jingle();
  const place=1+opponents.filter(o=>o.progress>state.progress).length;
  $('result-title').textContent=place===1?'المركز الأول!':'انتهى السباق';
  $('result-copy').textContent=`أنهيت السباق بسيارة ${curCar().name} في المركز ${place} من 4 خلال ${$('timer').textContent}.`;
  $('result').classList.remove('hidden');
}
function reset(){
  state.running=false;state.paused=false;state.started=false;state.progress=0;state.speed=0;state.steer=0;state.lap=1;state.time=0;state.finished=false;
  placeCar(player,0,0);
  audio.engine(0,false);
  opponents.forEach((o,i)=>{o.progress=.012+i*.013;o.speed=oppSpeed(i);o.lane=[-2,2,0][i];placeCar(o.mesh,o.progress,o.lane);});
  $('result').classList.add('hidden');$('menu').classList.remove('hidden');$('countdown').classList.add('hidden');updateHud();
}
placeCar(player,0);opponents.forEach(o=>placeCar(o.mesh,o.progress,o.lane));

// Inputs: keyboard and touch buttons.
addEventListener('pointerdown',grabFocus);
addEventListener('keydown',e=>{state.keys[e.code]=true;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();});
addEventListener('keyup',e=>state.keys[e.code]=false);
const touch={left:false,right:false,accelerate:false,brake:false};
document.querySelectorAll('[data-control]').forEach(btn=>{
  const key=btn.dataset.control;
  const down=e=>{e.preventDefault();touch[key]=true;};
  const up=e=>{e.preventDefault();touch[key]=false;};
  btn.addEventListener('pointerdown',down);btn.addEventListener('pointerup',up);btn.addEventListener('pointercancel',up);btn.addEventListener('pointerleave',up);
});
function pressed(...codes){return codes.some(c=>state.keys[c]);}
function input(name){
  if(name==='accelerate')return pressed('ArrowUp','KeyW')||touch.accelerate;
  if(name==='brake')return pressed('ArrowDown','KeyS','Space')||touch.brake;
  if(name==='left')return pressed('ArrowLeft','KeyA')||touch.left;
  if(name==='right')return pressed('ArrowRight','KeyD')||touch.right;
  return false;
}
function beginCountdown(){
  $('menu').classList.add('hidden');state.started=true;state.countdown=3;
  const el=$('countdown');el.classList.remove('hidden');el.textContent='3';
  audio.beep(440,.15);
  const tick=()=>{state.countdown--;if(state.countdown>0){el.textContent=String(state.countdown);audio.beep(440,.15);setTimeout(tick,750);}else{el.textContent='انطلق!';audio.beep(880,.4);state.running=true;setTimeout(()=>el.classList.add('hidden'),650);}};
  setTimeout(tick,750);
}
// ---- Menu options UI (DOM only; colours set through CSSOM so the page CSP stays strict) ----
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function bar(label,pct){const r=el('div','stat-row');r.appendChild(el('span','stat-label',label));const t=el('span','stat-track'),f=el('span','stat-fill');f.style.width=Math.round(pct*100)+'%';t.appendChild(f);r.appendChild(t);return r;}
function renderCars(){
  const list=$('car-list'),info=$('car-info');list.textContent='';info.textContent='';
  CARS.forEach((c,i)=>{const b=el('button','chip'+(i===opts.car?' on':''),c.name);b.type='button';b.setAttribute('aria-pressed',String(i===opts.car));
    b.addEventListener('click',()=>{opts.car=i;applyOptions();renderCars();});list.appendChild(b);});
  const C=curCar();info.appendChild(el('div','car-desc',C.desc+' — '+Math.round(C.max*3.6)+' كم/س كحد أقصى'));
  info.appendChild(bar('السرعة',C.max/43));info.appendChild(bar('التسارع',C.acc/23));info.appendChild(bar('حدّة التوجيه',C.grip/1.2));
}
function renderColors(){
  const box=$('swatches');box.textContent='';
  COLORS.forEach((c,i)=>{const b=el('button','swatch'+(i===opts.color?' on':''));b.type='button';b.title=c[0];b.setAttribute('aria-label',c[0]);b.setAttribute('aria-pressed',String(i===opts.color));
    b.style.background='#'+c[1].toString(16).padStart(6,'0');b.addEventListener('click',()=>{opts.color=i;applyOptions();renderColors();});box.appendChild(b);});
}
function renderDiff(){
  const box=$('diff-list');box.textContent='';
  DIFFS.forEach((d,i)=>{const b=el('button','chip'+(i===opts.diff?' on':''),d[0]);b.type='button';b.setAttribute('aria-pressed',String(i===opts.diff));
    b.addEventListener('click',()=>{opts.diff=i;applyOptions(false);renderDiff();});box.appendChild(b);});
}
function renderAudioBtns(){
  $('music-btn').textContent='🎵 الموسيقى: '+(audio.musicOn?'تشغيل':'إيقاف');
  $('track-btn').textContent='اللحن: '+audio.tracks[audio.track];
  $('sfx-btn').textContent='🔊 المؤثرات: '+(audio.sfxOn?'تشغيل':'إيقاف');
  $('mute').textContent=(audio.musicOn||audio.sfxOn)?'🔊':'🔇';
}
$('music-btn').addEventListener('click',()=>{audio.unlock();audio.setMusic(!audio.musicOn);renderAudioBtns();});
$('track-btn').addEventListener('click',()=>{audio.unlock();audio.nextTrack();renderAudioBtns();});
$('sfx-btn').addEventListener('click',()=>{audio.unlock();audio.setSfx(!audio.sfxOn);renderAudioBtns();});
$('mute').addEventListener('click',()=>{const on=!(audio.musicOn||audio.sfxOn);audio.unlock();audio.setMusic(on);audio.setSfx(on);renderAudioBtns();});
if(!audio.available){['music-btn','track-btn','sfx-btn','mute'].forEach(i=>$(i).classList.add('hidden'));}
renderCars();renderColors();renderDiff();renderAudioBtns();

function grabFocus(){try{window.focus();document.body.tabIndex=-1;document.body.focus({preventScroll:true})}catch(e){}}
$('start').addEventListener('click',()=>{grabFocus();audio.unlock();if(audio.musicOn)audio.setMusic(true);beginCountdown();});
$('restart').addEventListener('click',()=>{grabFocus();reset();});
$('pause').addEventListener('click',()=>{if(!state.started||state.finished)return;state.paused=!state.paused;if(state.paused){audio.engine(0,false);audio.suspend();}else audio.resume();$('pause').textContent=state.paused?'▶':'Ⅱ';$('tip').textContent=state.paused?'اللعبة متوقفة مؤقتاً':'استخدم الأسهم أو WASD للقيادة';});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(state.running){state.paused=true;$('pause').textContent='▶';}audio.engine(0,false);audio.suspend();}});
addEventListener('blur',()=>{if(state.running){state.paused=true;audio.engine(0,false);audio.suspend();$('pause').textContent='▶';}});

// Follow camera and update.
const clock=new THREE.Clock();
const desiredCam=new THREE.Vector3(),lookTarget=new THREE.Vector3();
function update(dt){
  if(state.running&&!state.paused){
    state.time+=dt;
    const accelerating=input('accelerate'),braking=input('brake');
    const C=curCar();
    if(accelerating)state.speed=Math.min(C.max,state.speed+C.acc*dt);
    else state.speed=Math.max(0,state.speed-(braking?BRAKE:5.5)*dt);
    if(braking)state.speed=Math.max(0,state.speed-BRAKE*dt);
    const steer=(input('left')?-1:0)+(input('right')?1:0);
    state.steer=THREE.MathUtils.damp(state.steer,steer,5,dt);
    const speedFactor=.25+state.speed/C.max;
    state.progress+=dt*(state.speed/TRACK_LEN)*.95;
    const lane=clamp(state.steer*2.4*speedFactor*C.grip,-4.1,4.1);
    placeCar(player,state.progress,lane);
    player.rotation.y+=-state.steer*.08*speedFactor*C.grip;
    audio.engine(state.speed/C.max,braking&&state.speed>8);
    player.userData.wheels.forEach(w=>w.rotation.x-=state.speed*dt*1.7);
    opponents.forEach((o,i)=>{
      const targetSpeed=o.speed+(Math.sin(state.time*.7+i)*1.4);
      o.progress+=dt*(targetSpeed/TRACK_LEN)*.95;
      placeCar(o.mesh,o.progress,o.lane);
      o.mesh.userData.wheels.forEach(w=>w.rotation.x-=targetSpeed*dt*1.7);
    });
    const newLap=Math.floor(state.progress)+1;
    if(newLap>state.lap){state.lap=newLap;if(state.lap>TOTAL_LAPS){finish();}}
    updateHud();
  }
  const p=player.position;
  const forward=new THREE.Vector3(Math.sin(player.rotation.y),0,Math.cos(player.rotation.y));
  desiredCam.copy(p).addScaledVector(forward,-9);desiredCam.y+=4.3;
  camera.position.lerp(desiredCam,1-Math.exp(-4*dt));
  lookTarget.copy(p).add(new THREE.Vector3(0,1.6,0)).addScaledVector(forward,7);
  camera.lookAt(lookTarget);
}
function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),.04);
  if(!state.paused)update(dt);else{camera.lookAt(player.position.x,1,player.position.z);}
  gfx.update({speed:state.paused?0:state.speed*3.6});
  renderer.render(scene,camera);
}
animate();
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));});
updateHud();
