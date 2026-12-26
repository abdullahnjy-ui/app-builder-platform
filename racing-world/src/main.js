import * as THREE from 'three';

const root = document.querySelector('#game-root');
const $ = (id) => document.getElementById(id);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x91b7cb);
scene.fog = new THREE.Fog(0x91b7cb, 95, 260);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .1, 500);
camera.position.set(0, 7, 13);
const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
root.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xd8edff, 0x5a4930, 2.0));
const sun = new THREE.DirectionalLight(0xffe2b4, 2.2);
sun.position.set(-35, 60, 25); sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.left=-100; sun.shadow.camera.right=100; sun.shadow.camera.top=100; sun.shadow.camera.bottom=-100;
scene.add(sun);

const mat = (color, roughness=.8, metalness=0) => new THREE.MeshStandardMaterial({color,roughness,metalness});
const sandMat=mat(0xc6a16a), roadMat=mat(0x303943), lineMat=mat(0xe9e6d9), darkMat=mat(0x111820), tireMat=mat(0x090b0e), glassMat=new THREE.MeshStandardMaterial({color:0x193344,metalness:.45,roughness:.2});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600,600),sandMat); ground.rotation.x=-Math.PI/2; ground.position.y=-.12; ground.receiveShadow=true; scene.add(ground);

// Closed oval circuit: elliptical centerline.
const RX=48, RZ=31, ROAD_W=12, SEGMENTS=240;
function pointAt(t, offset=0, y=0){
  const a=t*Math.PI*2;
  const x=(RX+offset)*Math.cos(a), z=(RZ+offset)*Math.sin(a);
  return new THREE.Vector3(x,y,z);
}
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
makeRibbon(ROAD_W/2-.05,ROAD_W/2+.25,lineMat,.035);
makeRibbon(-ROAD_W/2-1.2,-ROAD_W/2-.65,mat(0xb4b6b2),.025);
makeRibbon(ROAD_W/2+.65,ROAD_W/2+1.2,mat(0xb4b6b2),.025);

// Dashed center markers.
for(let i=0;i<SEGMENTS;i+=6){const t=i/SEGMENTS;const p=pointAt(t,0,.045);const dash=new THREE.Mesh(new THREE.BoxGeometry(.22,.035,2.0),lineMat);dash.position.copy(p);dash.rotation.y=-t*Math.PI*2;scene.add(dash);}

// Decorative desert rocks and low-poly shrubs.
for(let i=0;i<115;i++){
  const a=Math.random()*Math.PI*2, r=65+Math.random()*85;
  const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.5+Math.random()*1.8,0),mat(Math.random()>.5?0x8c7657:0x6d6658));
  rock.position.set(Math.cos(a)*r,.1,Math.sin(a)*r);rock.scale.y=.45+Math.random()*.7;rock.rotation.set(Math.random(),Math.random(),Math.random());rock.castShadow=true;scene.add(rock);
}
for(let i=0;i<34;i++){
  const a=i/34*Math.PI*2, p=pointAt(a/(Math.PI*2),ROAD_W/2+5);
  const post=new THREE.Group();post.position.set(p.x,0,p.z);
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(.12,.16,1.8,6),mat(0xe5e0d2));pole.position.y=.9;post.add(pole);
  const cap=new THREE.Mesh(new THREE.BoxGeometry(.55,.22,.3),mat(0xff633d));cap.position.y=1.7;post.add(cap);scene.add(post);
}

// Start/finish gantry and checker stripe.
const startP=pointAt(0,0);
const gantry=new THREE.Group();gantry.position.set(startP.x,0,startP.z);
const beam=new THREE.Mesh(new THREE.BoxGeometry(ROAD_W+2,.55,.45),mat(0x202b37));beam.position.y=5;gantry.add(beam);
for(const x of [-ROAD_W/2-0.5,ROAD_W/2+0.5]){const pillar=new THREE.Mesh(new THREE.BoxGeometry(.45,5,.45),mat(0x202b37));pillar.position.set(x,2.5,0);gantry.add(pillar);}
scene.add(gantry);
const startLine=new THREE.Mesh(new THREE.BoxGeometry(ROAD_W,.05,1.2),lineMat);startLine.position.set(startP.x,.07,startP.z);scene.add(startLine);

// Car builder. Local forward direction is +Z; model is rotated to track tangent.
function buildCar(color=0xff5636){
  const car=new THREE.Group();
  const body=new THREE.Mesh(new THREE.BoxGeometry(2.25,.65,4.25),mat(color,.35,.35));body.position.y=.85;body.castShadow=true;car.add(body);
  const hood=new THREE.Mesh(new THREE.BoxGeometry(2.05,.22,1.05),mat(color,.3,.25));hood.position.set(0,1.18,1.25);car.add(hood);
  const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.55,.78,1.8),glassMat);cabin.position.set(0,1.48,-.25);cabin.castShadow=true;car.add(cabin);
  const roof=new THREE.Mesh(new THREE.BoxGeometry(1.48,.12,1.55),mat(color,.3,.25));roof.position.set(0,1.9,-.25);car.add(roof);
  const bumper=new THREE.Mesh(new THREE.BoxGeometry(2.1,.25,.25),darkMat);bumper.position.set(0,.62,2.12);car.add(bumper);
  const wheels=[];
  for(const x of [-1.12,1.12])for(const z of [-1.35,1.35]){
    const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.43,.43,.28,16),tireMat);wheel.rotation.z=Math.PI/2;wheel.position.set(x,.48,z);wheel.castShadow=true;car.add(wheel);wheels.push(wheel);
    const hub=new THREE.Mesh(new THREE.CylinderGeometry(.19,.19,.3,12),mat(0x9ba5ad,.3,.7));hub.rotation.z=Math.PI/2;hub.position.copy(wheel.position);car.add(hub);
  }
  const lights=mat(0xffe6a3,.3);for(const x of [-.72,.72]){const l=new THREE.Mesh(new THREE.BoxGeometry(.42,.18,.08),lights);l.position.set(x,.98,2.14);car.add(l);}
  car.userData.wheels=wheels;return car;
}
const player=buildCar(0xff5538);scene.add(player);
const opponents=[
 {mesh:buildCar(0x28a7e8),progress:.012,speed:18,lane:-2.0},
 {mesh:buildCar(0xf2c230),progress:.025,speed:19,lane:2.0},
 {mesh:buildCar(0x9c70dc),progress:.04,speed:17,lane:0}
];
opponents.forEach(o=>scene.add(o.mesh));

const state={running:false,paused:false,started:false,progress:0,speed:0,steer:0,lap:1,time:0,finished:false,keys:{},countdown:0};
const TOTAL_LAPS=3, MAX_SPEED=37, ACCEL=17, BRAKE=28;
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
  state.running=false;state.finished=true;
  const place=1+opponents.filter(o=>o.progress>state.progress).length;
  $('result-title').textContent=place===1?'المركز الأول!':'انتهى السباق';
  $('result-copy').textContent=`أنهيت السباق في المركز ${place} من 4 خلال ${$('timer').textContent}.`;
  $('result').classList.remove('hidden');
}
function reset(){
  state.running=false;state.paused=false;state.started=false;state.progress=0;state.speed=0;state.steer=0;state.lap=1;state.time=0;state.finished=false;
  placeCar(player,0,0);
  opponents.forEach((o,i)=>{o.progress=.012+i*.013;o.speed=17+i;o.lane=[-2,2,0][i];placeCar(o.mesh,o.progress,o.lane);});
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
  const tick=()=>{state.countdown--;if(state.countdown>0){el.textContent=String(state.countdown);setTimeout(tick,750);}else{el.textContent='انطلق!';state.running=true;setTimeout(()=>el.classList.add('hidden'),650);}};
  setTimeout(tick,750);
}
function grabFocus(){try{window.focus();document.body.tabIndex=-1;document.body.focus({preventScroll:true})}catch(e){}}
$('start').addEventListener('click',()=>{grabFocus();beginCountdown();});
$('restart').addEventListener('click',()=>{grabFocus();reset();beginCountdown();});
$('pause').addEventListener('click',()=>{if(!state.started||state.finished)return;state.paused=!state.paused;$('pause').textContent=state.paused?'▶':'Ⅱ';$('tip').textContent=state.paused?'اللعبة متوقفة مؤقتاً':'استخدم الأسهم أو WASD للقيادة';});
addEventListener('blur',()=>{if(state.running){state.paused=true;$('pause').textContent='▶';}});

// Follow camera and update.
const clock=new THREE.Clock();
const desiredCam=new THREE.Vector3(),lookTarget=new THREE.Vector3();
function update(dt){
  if(state.running&&!state.paused){
    state.time+=dt;
    const accelerating=input('accelerate'),braking=input('brake');
    if(accelerating)state.speed=Math.min(MAX_SPEED,state.speed+ACCEL*dt);
    else state.speed=Math.max(0,state.speed-(braking?BRAKE:5.5)*dt);
    if(braking)state.speed=Math.max(0,state.speed-BRAKE*dt);
    const steer=(input('left')?-1:0)+(input('right')?1:0);
    state.steer=THREE.MathUtils.damp(state.steer,steer,5,dt);
    const speedFactor=.25+state.speed/MAX_SPEED;
    state.progress+=dt*(state.speed/(2*Math.PI*((RX+RZ)/2)))*.95;
    const lane=clamp(state.steer*2.4*speedFactor,-4.1,4.1);
    placeCar(player,state.progress,lane);
    player.rotation.y+=-state.steer*.08*speedFactor;
    player.userData.wheels.forEach(w=>w.rotation.x-=state.speed*dt*1.7);
    opponents.forEach((o,i)=>{
      const targetSpeed=o.speed+(Math.sin(state.time*.7+i)*1.4);
      o.progress+=dt*(targetSpeed/(2*Math.PI*((RX+RZ)/2)))*.95;
      placeCar(o.mesh,o.progress,o.lane);
      o.mesh.userData.wheels.forEach(w=>w.rotation.x-=targetSpeed*dt*1.7);
    });
    const newLap=Math.floor(state.progress)+1;
    if(newLap>state.lap){state.lap=newLap;if(state.lap>TOTAL_LAPS){finish();}}
    updateHud();
  }
  const p=player.position;
  const forward=new THREE.Vector3(Math.sin(player.rotation.y),0,Math.cos(player.rotation.y));
  desiredCam.copy(p).addScaledVector(forward,-11);desiredCam.y+=6.2;
  camera.position.lerp(desiredCam,1-Math.exp(-4*dt));
  lookTarget.copy(p).add(new THREE.Vector3(0,1.3,0)).addScaledVector(forward,5);
  camera.lookAt(lookTarget);
}
function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),.04);
  if(!state.paused)update(dt);else{camera.lookAt(player.position.x,1,player.position.z);}
  renderer.render(scene,camera);
}
animate();
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));});
updateHud();
