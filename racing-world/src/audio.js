// Original procedural audio (Web Audio): race music, engine and brake sounds. No audio files, no network.
export function createAudio(){
  const AC=typeof window!=='undefined'?(window.AudioContext||window.webkitAudioContext):null;
  let ctx=null,music=null,sfx=null,noiseBuf=null,eng=null,brk=null,timer=null;
  let held=false,step=0,nextT=0,track=0,musicOn=true,sfxOn=true,musicRunning=false;
  const TRACKS=[
    {name:'حماس',bpm:132,root:110,roots:[0,-4,3,-2],types:[[0,3,7],[0,4,7],[0,4,7],[0,4,7]],lead:'sawtooth',bass:'square'},
    {name:'سرعة',bpm:146,root:73.42,roots:[0,-4,3,-2],types:[[0,3,7],[0,4,7],[0,4,7],[0,4,7]],lead:'square',bass:'sawtooth'}
  ];
  const hz=(root,semi)=>root*Math.pow(2,semi/12);
  function ensure(){
    if(!AC)return false;
    try{
      if(!ctx){
        ctx=new AC();
        music=ctx.createGain();music.gain.value=.16;music.connect(ctx.destination);
        sfx=ctx.createGain();sfx.gain.value=.5;sfx.connect(ctx.destination);
        noiseBuf=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
        const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
        buildLoops();
      }
      if(ctx.state==='suspended'&&!held)ctx.resume();
      return true;
    }catch(e){ctx=null;return false;}
  }
  function buildLoops(){
    const o=ctx.createOscillator(),f=ctx.createBiquadFilter(),g=ctx.createGain();
    o.type='sawtooth';o.frequency.value=55;f.type='lowpass';f.frequency.value=500;g.gain.value=0;
    o.connect(f);f.connect(g);g.connect(sfx);o.start();eng={o,f,g};
    const n=ctx.createBufferSource(),bp=ctx.createBiquadFilter(),bg=ctx.createGain();
    n.buffer=noiseBuf;n.loop=true;bp.type='bandpass';bp.frequency.value=1900;bg.gain.value=0;
    n.connect(bp);bp.connect(bg);bg.connect(sfx);n.start();brk={n,g:bg};
  }
  function tone(type,freq,t,dur,vol,dest){
    const o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.setValueAtTime(freq,t);
    g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime(vol,t+.01);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    o.connect(g);g.connect(dest);o.start(t);o.stop(t+dur+.02);
  }
  function noise(t,dur,vol,type,freq){
    const n=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
    n.buffer=noiseBuf;f.type=type;f.frequency.value=freq;
    g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    n.connect(f);f.connect(g);g.connect(music);n.start(t);n.stop(t+dur+.02);
  }
  function kick(t){
    const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';
    o.frequency.setValueAtTime(150,t);o.frequency.exponentialRampToValueAtTime(45,t+.12);
    g.gain.setValueAtTime(1.1,t);g.gain.exponentialRampToValueAtTime(.0001,t+.2);
    o.connect(g);g.connect(music);o.start(t);o.stop(t+.22);
  }
  function playStep(s,t,T){
    const bar=Math.floor(s/16)%4,k=s%16,r=T.roots[bar],ch=T.types[bar],sl=60/T.bpm/4;
    if(k%4===0)kick(t);
    if(k===4||k===12)noise(t,.14,.5,'bandpass',1800);
    if(k%2===1)noise(t,.04,.22,'highpass',7000);
    if(k%2===0)tone(T.bass,hz(T.root,r),t,sl*1.8,.55,music);
    const semi=ch[(k>>1)%3]+12*((k%8)>=4?1:0);
    if(k%2===1||k%4===2)tone(T.lead,hz(T.root*2,r+semi),t,sl*1.5,.22,music);
  }
  function schedule(){
    if(!ctx||!musicRunning)return;
    const T=TRACKS[track],sl=60/T.bpm/4;
    while(nextT<ctx.currentTime+.2){playStep(step,nextT,T);nextT+=sl;step=(step+1)%64;}
  }
  function startMusic(){
    if(!musicOn||musicRunning||!ensure())return;
    musicRunning=true;step=0;nextT=ctx.currentTime+.06;
    timer=setInterval(schedule,50);schedule();
  }
  function stopMusic(){musicRunning=false;if(timer){clearInterval(timer);timer=null;}}
  return {
    available:!!AC,
    tracks:TRACKS.map(t=>t.name),
    get track(){return track},
    get musicOn(){return musicOn},
    get sfxOn(){return sfxOn},
    unlock(){return ensure()},
    setMusic(on){musicOn=!!on;if(on){startMusic()}else stopMusic()},
    nextTrack(){track=(track+1)%TRACKS.length;step=0;return TRACKS[track].name},
    setSfx(on){sfxOn=!!on;if(!on)this.engine(0,0)},
    engine(v,b){
      if(!ctx||!eng)return;const t=ctx.currentTime,on=sfxOn&&v>=0;
      eng.o.frequency.setTargetAtTime(52+v*190,t,.08);
      eng.f.frequency.setTargetAtTime(380+v*1500,t,.08);
      eng.g.gain.setTargetAtTime(on&&v>0?.07+.08*v:0,t,.08);
      brk.g.gain.setTargetAtTime(on&&b?.12:0,t,.05);
    },
    beep(f,d){if(!sfxOn||!ensure())return;tone('square',f,ctx.currentTime,d||.18,.5,sfx)},
    jingle(){if(!sfxOn||!ensure())return;const t=ctx.currentTime;[523,659,784,1047].forEach((f,i)=>tone('triangle',f,t+i*.14,.3,.5,sfx))},
    suspend(){held=true;if(ctx&&ctx.state==='running')ctx.suspend()},
    resume(){held=false;if(ctx&&ctx.state==='suspended')ctx.resume()}
  };
}
