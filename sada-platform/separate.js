/* أداة الفصل: موسيقى بلا صوت، أو الصوت فقط، بطريقة تقريبية داخل الجوال. */
(function(){
"use strict";
var MODES=[["off","الأصلي"],["karaoke","موسيقى بلا صوت (كاريوكي)"],["voice","الصوت فقط"]];
function mk(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e}
function mount(v){
 var c=mk("div","card");c.appendChild(mk("h2",null,"فصل الصوت"));
 var E=window.SadaAudio;
 if(!E||!E.supported){c.appendChild(mk("p","msg","هذا المتصفح لا يدعم معالجة الصوت."));v.appendChild(c);return}
 c.appendChild(mk("p","hint","يعمل على الأغنية التي تشغّلها في «المشغّل». افتح أغنية ثم اختر الوضع."));
 var status=mk("p","msg");status.setAttribute("role","status");
 var grp=mk("div","modes");grp.setAttribute("role","radiogroup");grp.setAttribute("aria-label","وضع الفصل");
 var btns={};
 function paint(){for(var k in btns)btns[k].setAttribute("aria-checked",E.mode===k?"true":"false");bass.hidden=E.mode!=="karaoke"}
 MODES.forEach(function(m){var b=mk("button","btn mode",m[1]);b.type="button";b.setAttribute("role","radio");btns[m[0]]=b;
  b.addEventListener("click",function(){
   if(m[0]!=="off"&&!(window.SadaPlayer&&window.SadaPlayer.hasTrack())){status.textContent="افتح أغنية من المشغّل أولاً.";return}
   status.textContent="";
   if(!E.setMode(m[0])){status.textContent="تعذّر تشغيل معالجة الصوت على هذا الجهاز.";return}
   paint()});
  grp.appendChild(b)});
 c.appendChild(grp);
 var bass=mk("label","chk");var cb=mk("input");cb.type="checkbox";cb.checked=E.bass;cb.addEventListener("change",function(){E.setBass(cb.checked)});
 bass.appendChild(cb);bass.appendChild(document.createTextNode(" أبقِ الجهير والطبلة"));c.appendChild(bass);
 c.appendChild(status);
 c.appendChild(mk("p","hint","الفصل تقريبي: يعتمد على أن صوت المغني في منتصف الاستريو. قد يبقى أثر خافت منه، وقد تضعف أجزاء من الموسيقى. لا يعمل مع الأغاني الأحادية (مونو)."));
 v.appendChild(c);paint()}
window.Sada.register({id:"separate",title:"فصل الصوت",mount:mount});
})();
