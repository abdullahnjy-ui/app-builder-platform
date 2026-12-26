/* game-engine.js — محرّك الألعاب المشترك بين games.html وplay.html. لا يحتوي أي مفاتيح أو بيانات مستخدمين. */
(function(){
/* ===== محرّك القالب: يُنفَّذ داخل إطار معزول (sandbox) ===== */
function gameMain(cfg){
  var W=cfg.w,H=cfg.h;
  function post(m){try{if(window.parent&&window.parent!==window)window.parent.postMessage(m,"*")}catch(e){}}
  var paused=false,broken=false,over=false,won=false,muted=false;
  function fail(m){post({__game:1,type:"error",msg:String(m)});paused=true;broken=true;try{draw()}catch(e){}}
  window.addEventListener("error",function(e){fail(e.message||"خطأ غير معروف")});
  window.addEventListener("unhandledrejection",function(e){fail((e.reason&&e.reason.message)||e.reason||"خطأ غير معروف")});

  var cv=document.createElement("canvas");cv.width=W;cv.height=H;cv.tabIndex=0;
  document.body.style.cssText="margin:0;background:#0b0f14;overflow:hidden;display:flex;align-items:center;justify-content:center;height:100vh";
  document.body.appendChild(cv);
  var ctx=cv.getContext("2d");
  function fit(){var s=Math.min(innerWidth/W,innerHeight/H);cv.style.width=Math.floor(W*s)+"px";cv.style.height=Math.floor(H*s)+"px";cv.style.touchAction="none";cv.style.outline="none"}
  window.addEventListener("resize",fit);fit();

  var ac=null;
  function beep(f,d,type,vol){
    if(!cfg.sound||muted)return;
    try{
      if(!ac){var AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;ac=new AC()}
      if(ac.state==="suspended")ac.resume();
      var o=ac.createOscillator(),g=ac.createGain();
      o.type=type||"sine";o.frequency.value=f;g.gain.value=vol||0.08;
      o.connect(g);g.connect(ac.destination);
      var t=ac.currentTime;g.gain.setValueAtTime(vol||0.08,t);g.gain.exponentialRampToValueAtTime(0.0001,t+d);
      o.start(t);o.stop(t+d);
    }catch(e){}
  }

  /* أصول مخصصة (صور وأصوات): تصل كروابط data فقط ويُتحقق من شكلها هنا أيضاً */
  var IM={},SN={};
  (function(){
    var a=cfg.assetData;if(!a||typeof a!=="object")return;
    ["car","star","cone"].forEach(function(k){var u=a[k];if(typeof u==="string"&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/]+=*$/.test(u)){var im=new Image();im.onload=function(){IM[k]=im};im.src=u}});
    ["collect","crash"].forEach(function(k){var u=a[k];if(typeof u==="string"&&/^data:audio\/(mpeg|wav);base64,[A-Za-z0-9+\/]+=*$/.test(u)){try{var au=new Audio(u);au.preload="auto";SN[k]=au}catch(e){}}});
  })();
  function snd(k){if(!SN[k]||!cfg.sound||muted)return false;try{var a=SN[k].cloneNode();a.volume=0.8;var p=a.play();if(p&&p.catch)p.catch(function(){});return true}catch(e){return false}}

  var CARS={red:"#d62828",blue:"#1d6fd1",yellow:"#f2b705",green:"#2a9d4a"};
  var carColor=CARS[cfg.car]||CARS.red,isTaxi=cfg.car==="yellow";
  var mode=cfg.mode||"free",goal=cfg.goal||20,duration=cfg.duration||60;
  var levels=(mode==="levels"&&cfg.levels&&cfg.levels.length)?cfg.levels:[{speed:cfg.speed,goal:10,cones:30}];
  var lvIdx=0,lvStars=0,banner=0;
  function lv(){return levels[lvIdx]}
  var roadL=W*0.2,roadR=W*0.8,roadW=roadR-roadL;
  var carW=Math.max(28,Math.round(W*0.1)),carH=Math.round(carW*1.8);
  var car,items,scroll,score,level,bump,spawnT,shake,keys={},target=null,last=0,tkey=0,timeLeft,hits;
  function reset(){
    car={x:W/2,y:H*0.78,tilt:0,kick:0};items=[];scroll=0;score=0;level=0;bump=0;spawnT=0.5;shake=0;target=null;tkey=0;
    timeLeft=duration;over=false;won=false;hits=0;lvIdx=0;lvStars=0;banner=mode==="levels"?1.4:0;
  }
  reset();
  function baseSpeed(){return(60+(mode==="levels"?lv().speed:cfg.speed)*40)*(H/600)*(1+0.08*level)}

  window.addEventListener("keydown",function(e){
    var k=e.key;
    if(k==="ArrowLeft"||k==="a"||k==="A"){keys.l=1;e.preventDefault()}
    if(k==="ArrowRight"||k==="d"||k==="D"){keys.r=1;e.preventDefault()}
    if(k===" "){e.preventDefault()}
    if(ac&&ac.state==="suspended")ac.resume();
  });
  window.addEventListener("keyup",function(e){
    var k=e.key;
    if(k==="ArrowLeft"||k==="a"||k==="A")keys.l=0;
    if(k==="ArrowRight"||k==="d"||k==="D")keys.r=0;
  });
  function pxy(e){var r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)*(W/r.width),y:(e.clientY-r.top)*(H/r.height)}}
  cv.addEventListener("pointerdown",function(e){
    cv.focus();var p=pxy(e);
    if(p.y>H*0.86){tkey=p.x<W/2?-1:1;target=null}else{tkey=0;target=p.x}
    if(ac&&ac.state==="suspended")ac.resume();
  });
  cv.addEventListener("pointermove",function(e){
    if(!(e.buttons||e.pointerType==="touch"))return;
    var p=pxy(e);if(p.y>H*0.86){tkey=p.x<W/2?-1:1;target=null}else{tkey=0;target=p.x}
  });
  function up(){target=null;tkey=0}
  cv.addEventListener("pointerup",up);cv.addEventListener("pointercancel",up);

  window.addEventListener("message",function(e){
    var d=e.data;if(!d||d.__game!==1||broken&&d.cmd!=="restart")return;
    if(d.cmd==="play"){if(over){reset();post({__game:1,type:"started"})}paused=false;last=0}
    else if(d.cmd==="pause"){paused=true}
    else if(d.cmd==="restart"){broken=false;reset();paused=false;last=0;post({__game:1,type:"started"})}
    else if(d.cmd==="mute"){muted=true}
    else if(d.cmd==="unmute"){muted=false}
    post({__game:1,type:"state",playing:!paused&&!over});
  });

  function finish(w){over=true;won=w;beep(w?990:330,0.5,"triangle");post({__game:1,type:"done",won:w});post({__game:1,type:"state",playing:false})}

  function update(dt){
    var sp=baseSpeed()*(bump>0?0.4:1);
    scroll+=sp*dt;
    var cs=W*0.7,dir=(keys.r?1:0)-(keys.l?1:0)+tkey,old=car.x;
    dir=Math.max(-1,Math.min(1,dir));
    if(dir)car.x+=dir*cs*dt;
    else if(target!==null){var dx=target-car.x,st=cs*dt;car.x+=Math.max(-st,Math.min(st,dx))}
    if(car.kick){car.x+=car.kick*dt;car.kick*=Math.max(0,1-4*dt);if(Math.abs(car.kick)<5)car.kick=0}
    car.x=Math.max(roadL+carW/2+4,Math.min(roadR-carW/2-4,car.x));
    car.tilt=Math.max(-0.25,Math.min(0.25,(car.x-old)/(cs*dt+0.0001)*0.25));
    if(bump>0)bump-=dt;if(shake>0)shake-=dt;if(banner>0)banner-=dt;
    if(mode==="time"){timeLeft-=dt;if(timeLeft<=0){timeLeft=0;finish(true);return}}
    spawnT-=dt;
    if(spawnT<=0){
      spawnT=(0.55+Math.random()*0.5)*(260/(160+sp));
      var star=mode==="levels"?Math.random()>=lv().cones/100:Math.random()>=(cfg.cones==null?30:cfg.cones)/100;
      items.push({t:star?"s":"c",x:roadL+30+Math.random()*(roadW-60),y:-30});
    }
    for(var i=items.length-1;i>=0;i--){
      var it=items[i];it.y+=sp*dt;
      if(it.y>H+40){items.splice(i,1);continue}
      var ddx=Math.abs(it.x-car.x),ddy=Math.abs(it.y-car.y);
      if(ddx<carW/2+12&&ddy<carH/2+12){
        if(it.t==="s"){
          score++;
          if(score%10===0)level++;if(!snd("collect")){if(score%10===0)beep(880,0.25,"triangle");else beep(660,0.12,"sine")}
          items.splice(i,1);
          if(mode==="stars"&&score>=goal){finish(true);return}
          if(mode==="levels"){
            lvStars++;
            if(lvStars>=lv().goal){
              if(lvIdx>=levels.length-1){finish(true);return}
              lvIdx++;lvStars=0;banner=1.6;items.length=0;beep(990,0.3,"triangle");post({__game:1,type:"level",n:lvIdx+1});break;
            }
          }
        }else if(bump<=0){
          bump=0.7;shake=0.25;hits++;
          car.kick=(car.x<it.x?-1:1)*W*0.9;
          if(!snd("crash"))beep(140,0.25,"sawtooth",0.1);items.splice(i,1);
        }
      }
    }
  }

  var PAL=["#e76f51","#f4a261","#e9c46a","#2a9d8f","#8ecae6","#b392ac"];
  function hash(r,s){var v=Math.sin(r*12.9898+s*78.233)*43758.5453;return v-Math.floor(v)}
  var FONT="Tahoma, Arial, sans-serif";
  function draw(){
    ctx.save();
    if(shake>0)ctx.translate((Math.random()-0.5)*6,(Math.random()-0.5)*6);
    ctx.fillStyle="#2f8f4e";ctx.fillRect(-10,-10,W+20,H+20);
    var slotH=Math.max(60,H/5),r0=Math.floor((scroll-H)/slotH)-1,r1=Math.ceil(scroll/slotH)+1;
    for(var r=r0;r<=r1;r++){
      var y=scroll-r*slotH;
      for(var s=0;s<2;s++){
        var h=hash(r,s);if(h<0.3)continue;
        var bw=roadL*0.62,bx=s===0?roadL*0.2:roadR+roadL*0.18,by=y-slotH*0.8,bh=slotH*0.55;
        ctx.fillStyle=PAL[Math.floor(h*PAL.length)%PAL.length];ctx.fillRect(bx,by+bh*0.3,bw,bh*0.7);
        ctx.fillStyle="#8d3b2f";ctx.beginPath();ctx.moveTo(bx-3,by+bh*0.3);ctx.lineTo(bx+bw/2,by);ctx.lineTo(bx+bw+3,by+bh*0.3);ctx.fill();
        ctx.fillStyle="#fff8";ctx.fillRect(bx+bw*0.2,by+bh*0.5,bw*0.2,bh*0.25);ctx.fillRect(bx+bw*0.6,by+bh*0.5,bw*0.2,bh*0.25);
      }
    }
    ctx.fillStyle="#3a4350";ctx.fillRect(roadL,-10,roadW,H+20);
    ctx.fillStyle="#fff";ctx.fillRect(roadL,-10,4,H+20);ctx.fillRect(roadR-4,-10,4,H+20);
    ctx.fillStyle="#ffffffcc";
    var dash=H/10,off=scroll%(dash*2);
    for(var l=1;l<=2;l++){var lx=roadL+roadW*l/3-2;for(var yy=-dash*2+off;yy<H+dash;yy+=dash*2)ctx.fillRect(lx,yy,4,dash)}
    for(var i=0;i<items.length;i++){
      var it=items[i];
      if(it.t==="s"&&IM.star){ctx.drawImage(IM.star,it.x-16,it.y-16,32,32)}
      else if(it.t!=="s"&&IM.cone){ctx.drawImage(IM.cone,it.x-16,it.y-18,32,34)}
      else if(it.t==="s"){
        ctx.fillStyle="#ffd23f";ctx.beginPath();
        for(var k=0;k<10;k++){var a=-Math.PI/2+k*Math.PI/5,rad=k%2?7:15;ctx.lineTo(it.x+Math.cos(a)*rad,it.y+Math.sin(a)*rad)}
        ctx.closePath();ctx.fill();
      }else{
        ctx.fillStyle="#ff7a1a";ctx.beginPath();ctx.moveTo(it.x,it.y-16);ctx.lineTo(it.x+13,it.y+14);ctx.lineTo(it.x-13,it.y+14);ctx.closePath();ctx.fill();
        ctx.fillStyle="#fff";ctx.fillRect(it.x-8,it.y+2,16,4);
      }
    }
    ctx.save();ctx.translate(car.x,car.y);ctx.rotate(car.tilt);
    if(bump>0&&Math.floor(bump*12)%2)ctx.globalAlpha=0.5;
    if(IM.car){ctx.drawImage(IM.car,-carW/2,-carH/2,carW,carH)}else{
    ctx.fillStyle="#111";ctx.fillRect(-carW/2-3,-carH*0.32,5,carH*0.22);ctx.fillRect(carW/2-2,-carH*0.32,5,carH*0.22);ctx.fillRect(-carW/2-3,carH*0.15,5,carH*0.22);ctx.fillRect(carW/2-2,carH*0.15,5,carH*0.22);
    ctx.fillStyle=carColor;ctx.fillRect(-carW/2,-carH/2,carW,carH);
    ctx.fillStyle="#9ad1f5";ctx.fillRect(-carW/2+4,-carH*0.28,carW-8,carH*0.22);
    ctx.fillStyle="#fff";ctx.fillRect(-carW/2+3,-carH/2+2,carW*0.22,5);ctx.fillRect(carW/2-3-carW*0.22,-carH/2+2,carW*0.22,5);
    if(isTaxi){ctx.fillStyle="#111";ctx.fillRect(-carW*0.2,carH*0.02,carW*0.4,carH*0.12)}
    }
    ctx.restore();
    ctx.restore();
    /* أزرار اللمس */
    ctx.fillStyle="#ffffff26";ctx.fillRect(8,H*0.9,W/2-12,H*0.08);ctx.fillRect(W/2+4,H*0.9,W/2-12,H*0.08);
    ctx.fillStyle="#ffffffaa";ctx.font="bold 20px "+FONT;ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.fillText("◀",W/4,H*0.94);ctx.fillText("▶",W*3/4,H*0.94);
    /* الواجهة */
    ctx.fillStyle="#000a";ctx.fillRect(0,0,W,34);
    ctx.fillStyle="#fff";ctx.font="bold 16px "+FONT;ctx.textBaseline="middle";
    ctx.textAlign="right";ctx.fillText("⭐ "+(mode==="levels"?lvStars+" / "+lv().goal:score+(mode==="stars"?" / "+goal:"")),W-10,17);
    ctx.textAlign="left";ctx.fillText(mode==="time"?("⏱ "+Math.ceil(timeLeft)):mode==="levels"?("المرحلة "+(lvIdx+1)+" / "+levels.length):cfg.name,10,17);
    if(mode==="time"){ctx.textAlign="center";ctx.font="14px "+FONT;ctx.fillText(cfg.name,W/2,17)}
    if(banner>0&&!over&&!paused){
      ctx.fillStyle="#000a";ctx.fillRect(0,H*0.4,W,H*0.12);ctx.fillStyle="#ffd23f";ctx.textAlign="center";ctx.font="bold 24px "+FONT;
      ctx.fillText("المرحلة "+(lvIdx+1),W/2,H*0.46);
    }
    if(paused||over){
      ctx.fillStyle="#000b";ctx.fillRect(0,0,W,H);
      ctx.fillStyle="#fff";ctx.textAlign="center";ctx.font="bold 22px "+FONT;
      ctx.fillText(broken?"حدث خطأ في اللعبة":over?(won?"أحسنت! 🎉":"انتهى الوقت"):"متوقفة مؤقتاً",W/2,H/2-14);
      if(over){ctx.font="16px "+FONT;ctx.fillText("النجوم: "+score,W/2,H/2+16);ctx.fillText("اضغط «إعادة تشغيل» للعب مرة أخرى",W/2,H/2+42)}
    }
  }

  function loop(t){
    try{
      if(!last)last=t;
      var dt=Math.min(0.05,(t-last)/1000);last=t;
      if(!paused&&!broken&&!over)update(dt);
      draw();
    }catch(e){fail(e&&e.message||e);return}
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  post({__game:1,type:"ready"});
  post({__game:1,type:"state",playing:true});
}

function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function clamp(v,a,b,d){v=parseInt(v,10);if(isNaN(v))v=d;return Math.max(a,Math.min(b,v))}
function pick(v,list,d){return list.indexOf(v)>=0?v:d}
var TEMPLATES={
  city:{label:"سائق المدينة الصغيرة (قيادة للأطفال، 2D)",engine:gameMain,
    defaults:{w:360,h:640,speed:5,sound:true,name:"سائق المدينة الصغيرة",mode:"free",car:"red",goal:20,duration:60}}
};
var MODES=["free","stars","time","levels"],CARS=["red","blue","yellow","green"];
var MAXLV=8;
var ASSET_SLOTS=["car","star","cone","collect","crash"],ASSET_KIND={car:"image",star:"image",cone:"image",collect:"audio",crash:"audio"};
var IMG_RE=/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/]+=*$/,AUD_RE=/^data:audio\/(mpeg|wav);base64,[A-Za-z0-9+\/]+=*$/;
function cleanAssetData(d){var o={};if(!d||typeof d!=="object")return o;ASSET_SLOTS.forEach(function(k){var u=d[k];if(typeof u==="string"&&u.length<=1500000&&(ASSET_KIND[k]==="image"?IMG_RE:AUD_RE).test(u))o[k]=u});return o}
function defaultLevels(){return[{speed:3,goal:6,cones:15},{speed:5,goal:8,cones:30},{speed:7,goal:10,cones:40}]}
function normLevels(a,sp){
  var arr=Array.isArray(a)?a.slice(0,MAXLV):[];
  arr=arr.map(function(x){x=(x&&typeof x==="object")?x:{};return{speed:clamp(x.speed,1,10,sp),goal:clamp(x.goal,3,50,8),cones:clamp(x.cones,0,60,30)}});
  return arr.length?arr:defaultLevels();
}
function normCfg(o,tpl){
  o=(o&&typeof o==="object")?o:{};
  var id=TEMPLATES[tpl]?tpl:"city",d=TEMPLATES[id].defaults;
  var name=String(o.name==null?d.name:o.name).replace(/[\u0000-\u001f]/g,"").trim().slice(0,40)||d.name;
  var out={template:id,name:name,w:clamp(o.w,240,1000,d.w),h:clamp(o.h,240,1000,d.h),speed:clamp(o.speed,1,10,d.speed),
    sound:o.sound===undefined?d.sound:!!o.sound,mode:pick(o.mode,MODES,d.mode),car:pick(o.car,CARS,d.car),
    goal:clamp(o.goal,5,100,d.goal),duration:clamp(o.duration,15,180,d.duration),cones:clamp(o.cones,0,60,30),popts:!!o.popts};
  if(out.mode==="levels")out.levels=normLevels(o.levels,out.speed);
  var AS={};
  if(o.assets&&typeof o.assets==="object"){ASSET_SLOTS.forEach(function(k){var v=o.assets[k];if(typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))AS[k]=v.toLowerCase()})}
  if(Object.keys(AS).length)out.assets=AS;
  return out;
}
function cfgBody(c){var b={};for(var k in c){if(k!=="template")b[k]=c[k]}return b}
var CSP="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:";
function gameDoc(c,assetData){
  var eng=TEMPLATES[c.template].engine;
  var body=cfgBody(c),ad=cleanAssetData(assetData);if(Object.keys(ad).length)body.assetData=ad;
  var js=JSON.stringify(body).replace(/</g,"\\u003c");
  return '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+CSP+'"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><title>'+esc(c.name)+'</title></head><body><script>('+eng.toString()+')('+js+');<\/script></body></html>';
}
window.GameKit={MAXLV:MAXLV,defaultLevels:defaultLevels,TEMPLATES:TEMPLATES,MODES:MODES,CARS:CARS,normCfg:normCfg,cfgBody:cfgBody,gameDoc:gameDoc,esc:esc,clamp:clamp,ASSET_SLOTS:ASSET_SLOTS,ASSET_KIND:ASSET_KIND,cleanAssetData:cleanAssetData};
})();
