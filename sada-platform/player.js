/* أداة المشغّل: تشغيل ملفات صوتية يختارها المستخدم من جهازه. لا شيء يُرفع لأي خادم. */
(function(){
"use strict";
var tracks=[],idx=-1,repeat="off",shuffle=false,audio=new Audio(),seeking=false,played={},MAXT=200,volOK=(function(){var a=new Audio();a.volume=.5;return a.volume===.5})();
audio.preload="metadata";
var el={};
function mk(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e}
function fmt(t){if(!isFinite(t)||t<0)t=0;var m=Math.floor(t/60),s=Math.floor(t%60);return m+":"+(s<10?"0":"")+s}
function okPlay(p,m){if(p&&p.catch)p.catch(function(e){if(e&&e.name==="AbortError")return;msg(m)})}
function nameOf(f){return f.name.replace(/\.[^.]+$/,"")||"بدون اسم"}
function add(files){
 msg(""); var n=0;for(var i=0;i<files.length;i++){var f=files[i];if(!/^audio\//.test(f.type)&&!/\.(mp3|m4a|aac|wav|ogg|oga|flac|opus|weba)$/i.test(f.name))continue;
  if(tracks.length>=MAXT){msg("الحد الأقصى "+MAXT+" ملف في القائمة.");break}
  var key=f.name+"|"+f.size;if(tracks.some(function(t){return t.key===key}))continue;
  tracks.push({name:nameOf(f),url:URL.createObjectURL(f),key:key});n++}
 if(!n){if(!msgSet())msg("لم يُضف شيء. اختر ملفات صوتية جديدة مثل mp3 أو m4a أو wav.");return}
 msg("");if(idx<0)load(0,false);list()}
function msg(t){if(el.msg)el.msg.textContent=t}
function msgSet(){return !!(el.msg&&el.msg.textContent)}
function load(i,play){
 if(i<0||i>=tracks.length)return;idx=i;audio.src=tracks[i].url;audio.load();
 if(el.title)el.title.textContent=tracks[i].name;
 played[i]=1;if(play)okPlay(audio.play(),"تعذّر التشغيل. اضغط زر التشغيل مرة أخرى.")
 list();ui()}
function next(auto){
 if(!tracks.length)return;
 if(auto&&repeat==="one"){audio.currentTime=0;okPlay(audio.play(),"تعذّر التشغيل.");return}
 var n;
 if(shuffle&&tracks.length>1){var left=[];for(var k=0;k<tracks.length;k++)if(!played[k])left.push(k);
  if(!left.length){if(auto&&repeat!=="all"){audio.pause();audio.currentTime=0;ui();return}played={};played[idx]=1;for(k=0;k<tracks.length;k++)if(k!==idx)left.push(k)}
  n=left[Math.floor(Math.random()*left.length)]}
 else{n=idx+1;if(n>=tracks.length){if(repeat==="all"||!auto)n=0;else{audio.pause();audio.currentTime=0;ui();return}}}
 load(n,true)}
function prev(){
 if(!tracks.length)return;
 if(audio.currentTime>3){audio.currentTime=0;return}
 load(idx<=0?tracks.length-1:idx-1,true)}
function toggle(){
 if(idx<0){if(tracks.length)load(0,true);return}
 if(audio.paused)okPlay(audio.play(),"تعذّر التشغيل لهذا الملف.");else audio.pause()}
function clearAll(){audio.pause();audio.removeAttribute("src");audio.load();tracks.forEach(function(t){URL.revokeObjectURL(t.url)});tracks=[];idx=-1;played={};if(el.title)el.title.textContent="لا توجد أغنية";list();ui();msg("")}
function list(){
 if(!el.list)return;el.list.textContent="";
 tracks.forEach(function(t,i){var b=mk("button","row"+(i===idx?" cur":""));b.type="button";b.textContent=(i+1)+". "+t.name;b.addEventListener("click",function(){load(i,true)});var li=mk("li");li.appendChild(b);el.list.appendChild(li)});
 el.empty.hidden=tracks.length>0;el.clear.hidden=!tracks.length}
function ui(){
 if(!el.play)return;
 el.play.textContent=audio.paused?"تشغيل":"إيقاف";
 el.rep.setAttribute("aria-label","وضع التكرار");el.rep.textContent="تكرار: "+(repeat==="off"?"لا":repeat==="all"?"الكل":"أغنية");
 el.shuf.textContent="خلط: "+(shuffle?"نعم":"لا");el.shuf.setAttribute("aria-pressed",shuffle);
 var d=audio.duration;el.tot.textContent=fmt(d);
 if(!seeking){el.cur.textContent=fmt(audio.currentTime);el.seek.max=isFinite(d)&&d>0?d:0;el.seek.value=audio.currentTime||0}}
audio.addEventListener("timeupdate",ui);audio.addEventListener("loadedmetadata",ui);audio.addEventListener("play",ui);audio.addEventListener("pause",ui);
audio.addEventListener("ended",function(){next(true)});
audio.addEventListener("error",function(){if(idx<0)return;msg("تعذّر تشغيل «"+tracks[idx].name+"». قد لا يدعم جهازك هذا النوع من الملفات.");ui()});
function mount(v){
 var c=mk("div","card");
 var h=mk("h2",null,"المشغّل");c.appendChild(h);
 var pick=mk("label","pick","افتح أغانيك من الجوال");
 var inp=mk("input");inp.type="file";inp.accept="audio/*";inp.multiple=true;inp.addEventListener("change",function(){add(inp.files);inp.value=""});pick.appendChild(inp);c.appendChild(pick);
 c.appendChild(mk("p","hint","الملفات تبقى في جوالك ولا تُرفع إلى أي مكان."));
 el.msg=mk("p","msg");el.msg.setAttribute("role","status");c.appendChild(el.msg);
 el.title=mk("div","now",idx>=0?tracks[idx].name:"لا توجد أغنية");c.appendChild(el.title);
 var sk=mk("div","seekrow");el.cur=mk("span",null,"0:00");el.tot=mk("span",null,"0:00");
 el.seek=mk("input");el.seek.type="range";el.seek.min=0;el.seek.max=0;el.seek.step="any";el.seek.value=0;el.seek.setAttribute("aria-label","موضع التشغيل");
 el.seek.addEventListener("input",function(){seeking=true;el.cur.textContent=fmt(+el.seek.value)});
 el.seek.addEventListener("change",function(){audio.currentTime=+el.seek.value;seeking=false;ui()});
 function endSeek(){if(seeking){seeking=false;ui()}}el.seek.addEventListener("pointerup",endSeek);el.seek.addEventListener("touchend",endSeek);el.seek.addEventListener("blur",endSeek);
 sk.appendChild(el.cur);sk.appendChild(el.seek);sk.appendChild(el.tot);c.appendChild(sk);
 var ctl=mk("div","ctl");
 var bp=mk("button","btn","السابق");bp.type="button";bp.addEventListener("click",prev);
 el.play=mk("button","btn big","تشغيل");el.play.type="button";el.play.addEventListener("click",toggle);
 var bn=mk("button","btn","التالي");bn.type="button";bn.addEventListener("click",function(){next(false)});
 ctl.appendChild(bp);ctl.appendChild(el.play);ctl.appendChild(bn);c.appendChild(ctl);
 var opt=mk("div","ctl");
 el.rep=mk("button","btn");el.rep.type="button";el.rep.addEventListener("click",function(){repeat=repeat==="off"?"all":repeat==="all"?"one":"off";ui()});
 el.shuf=mk("button","btn");el.shuf.type="button";el.shuf.addEventListener("click",function(){shuffle=!shuffle;ui()});
 opt.appendChild(el.rep);opt.appendChild(el.shuf);c.appendChild(opt);
 if(volOK){var vr=mk("div","seekrow");vr.appendChild(mk("span",null,"الصوت"));var vol=mk("input");vol.type="range";vol.min=0;vol.max=1;vol.step=.01;vol.value=audio.volume;vol.setAttribute("aria-label","مستوى الصوت");vol.addEventListener("input",function(){audio.volume=+vol.value});vr.appendChild(vol);c.appendChild(vr)}
 el.empty=mk("p","hint","القائمة فارغة. اضغط «افتح أغانيك» واختر ملفاً أو أكثر.");c.appendChild(el.empty);
 el.list=mk("ul","plist");c.appendChild(el.list);
 el.clear=mk("button","btn","مسح القائمة");el.clear.type="button";el.clear.addEventListener("click",clearAll);c.appendChild(el.clear);
 v.appendChild(c);list();ui()}
window.SadaPlayer={audio:audio,hasTrack:function(){return idx>=0}};
window.Sada.register({id:"player",title:"المشغّل",mount:mount});
})();
