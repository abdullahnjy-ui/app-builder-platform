/* محرك الصوت: سلسلة معالجة Web Audio فوق عنصر المشغّل. يُنشأ عند أول استعمال فقط. */
(function(){
"use strict";
var E={ctx:null,src:null,post:null,fxIn:null,mode:"off",stage:[],bass:true};
var AC=window.AudioContext||window.webkitAudioContext;
function ensure(){
 if(E.ctx)return true;
 if(!AC||!window.SadaPlayer)return false;
 try{
  E.ctx=new AC();
  E.src=E.ctx.createMediaElementSource(window.SadaPlayer.audio);
  E.fxIn=E.ctx.createGain();E.post=E.ctx.createGain();
  E.post.channelCount=2;E.post.channelCountMode="explicit";E.post.channelInterpretation="speakers";
  E.fxIn.connect(E.post);E.post.connect(E.ctx.destination);
 }catch(e){E.ctx=null;return false}
 return true}
function clear(){
 E.stage.forEach(function(n){try{n.disconnect()}catch(e){}});E.stage=[];
 try{E.src.disconnect()}catch(e){}}
function node(n){E.stage.push(n);return n}
function build(){
 var c=E.ctx;clear();
 if(E.mode==="off"){E.src.connect(E.fxIn);return}
 var spl=node(c.createChannelSplitter(2));E.src.connect(spl);
 if(E.mode==="karaoke"){
  /* الصوت غالباً في منتصف الاستريو: فرق القناتين يلغيه */
  var gl=node(c.createGain()),gr=node(c.createGain()),diff=node(c.createGain()),hp=node(c.createBiquadFilter());
  gr.gain.value=-1;spl.connect(gl,0);spl.connect(gr,1);gl.connect(diff);gr.connect(diff);
  hp.type="highpass";hp.frequency.value=150;diff.connect(hp);hp.connect(E.fxIn);
  if(E.bass){/* نُبقي الجهير والطبلة الكبيرة لأنها في المنتصف أيضاً */
   var lp=node(c.createBiquadFilter());lp.type="lowpass";lp.frequency.value=150;E.src.connect(lp);lp.connect(E.fxIn)}
 }else if(E.mode==="voice"){
  /* مجموع القناتين يُبرز ما في المنتصف، ثم نحصر المجال في نطاق الصوت البشري */
  var a=node(c.createGain()),b=node(c.createGain()),mid=node(c.createGain()),h2=node(c.createBiquadFilter()),l2=node(c.createBiquadFilter()),g2=node(c.createGain());
  a.gain.value=.5;b.gain.value=.5;spl.connect(a,0);spl.connect(b,1);a.connect(mid);b.connect(mid);
  h2.type="highpass";h2.frequency.value=200;l2.type="lowpass";l2.frequency.value=4500;g2.gain.value=1.6;
  mid.connect(h2);h2.connect(l2);l2.connect(g2);g2.connect(E.fxIn)}
}
E.setMode=function(m){
 if(m==="off"&&!E.ctx){E.mode="off";return true}
 if(!ensure())return false;
 E.mode=m;build();E.resume();return true};
E.setBass=function(v){E.bass=!!v;if(E.ctx&&E.mode==="karaoke")build()};
E.resume=function(){if(E.ctx&&E.ctx.state==="suspended")E.ctx.resume().catch(function(){})};
E.supported=!!AC;
window.addEventListener("pointerdown",E.resume,true);
window.SadaAudio=E;
})();
