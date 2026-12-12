// Keyfall sound: everything is synthesized with WebAudio, so there are no audio files to load.
window.Sfx=(function(){
  const api={on:true,vol:.7,ambience:true,ready:false};
  let ac=null,master=null,ambG=null,noiseBuf=null,ambNodes=null,bubbleTimer=0;
  const last={};
  const SCALE=[0,2,4,7,9,12,14,16,19,21,24];

  // browsers only allow audio after a click or key press
  api.unlock=function(){
    if(!ac){
      const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
      ac=new C();
      const comp=ac.createDynamicsCompressor();comp.threshold.value=-14;comp.ratio.value=5;
      master=ac.createGain();master.connect(comp);comp.connect(ac.destination);
      ambG=ac.createGain();ambG.connect(comp);
      noiseBuf=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate);
      const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
      api.ready=true;api.apply();
    }
    if(ac.state==="suspended")ac.resume();
  };
  api.apply=function(){
    if(!ac)return;
    master.gain.value=api.on?api.vol*.9:0;
    ambG.gain.value=api.on&&api.ambience?api.vol*.5:0;
    if(api.on&&api.ambience)startAmbience();else stopAmbience();
  };
  api.set=function(o){Object.assign(api,o);api.apply()};

  const ok=name=>{
    if(!ac||!api.on||ac.state!=="running")return false;
    const t=ac.currentTime,gap={key:.018,thud:.05,splash:.06,click:.08}[name]||.03;
    if(last[name]&&t-last[name]<gap)return false;
    last[name]=t;return true;
  };
  function tone(f,type,t,dur,gain,o){
    o=o||{};const osc=ac.createOscillator(),g=ac.createGain();
    osc.type=type;osc.frequency.setValueAtTime(f,t);
    if(o.to)osc.frequency.exponentialRampToValueAtTime(o.to,t+(o.bend||dur));
    g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(gain,t+(o.attack||.006));
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    let out=g;
    if(o.lp){const f2=ac.createBiquadFilter();f2.type="lowpass";f2.frequency.value=o.lp;osc.connect(f2);f2.connect(g)}else osc.connect(g);
    out.connect(master);osc.start(t);osc.stop(t+dur+.05);
  }
  function noise(t,dur,gain,type,f0,f1,q){
    const src=ac.createBufferSource();src.buffer=noiseBuf;src.loop=true;
    const f=ac.createBiquadFilter();f.type=type||"lowpass";f.Q.value=q||.8;
    f.frequency.setValueAtTime(f0,t);if(f1)f.frequency.exponentialRampToValueAtTime(f1,t+dur);
    const g=ac.createGain();g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(gain,t+Math.min(.03,dur*.3));
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    src.connect(f);f.connect(g);g.connect(master);src.start(t,Math.random()*1.5);src.stop(t+dur+.05);
  }
  const bloop=(t,f,gain)=>tone(f,"sine",t,.14,gain,{to:f*1.9,bend:.07,attack:.004});
  const T=()=>ac.currentTime;

  api.key=function(combo){if(!ok("key"))return;const n=SCALE[Math.min(SCALE.length-1,combo|0)];tone(520*Math.pow(2,n/12),"triangle",T(),.07,.05,{lp:3200})};
  api.word=function(kind){
    if(!ok("word"))return;const t=T();
    const f={shield:420,small:560,big:340,dig:480,steal:700}[kind]||520;
    bloop(t,f,.16);if(kind==="big")bloop(t+.05,f*.75,.14);
  };
  api.typo=function(){if(!ok("thud"))return;const t=T();tone(110,"sine",t,.12,.2,{to:62});noise(t,.08,.05,"lowpass",600,150)};
  api.launch=function(n){if(!ok("launch"))return;const t=T();noise(t,.3,.1+Math.min(n,6)*.012,"bandpass",300,2600,1.4);tone(300,"sine",t,.25,.05,{to:900})};
  api.hit=function(n){if(!ok("hit"))return;const t=T();noise(t,.45,.12+Math.min(n,6)*.015,"lowpass",1400,160);tone(90,"sine",t,.3,.22,{to:45})};
  api.land=function(n){
    if(!ok("splash"))return;const t=T();noise(t,.35,.16,"highpass",1800,500);
    for(let i=0;i<Math.min(4,1+n);i++)bloop(t+.03+i*.06,rnd(260,520),.07);
  };
  const rnd=(a,b)=>a+Math.random()*(b-a);
  api.shield=function(){if(!ok("shield"))return;const t=T();tone(880,"sine",t,.6,.1);tone(1319,"sine",t,.5,.06);tone(1760,"sine",t+.02,.35,.03)};
  api.wall=function(){if(!ok("wall"))return;const t=T();tone(523,"sine",t,.7,.13);tone(784,"sine",t,.6,.07);tone(1568,"sine",t,.3,.03)};
  api.block=function(big){if(!ok("block"))return;const t=T();[0,4,7,12].forEach((n,i)=>tone(523*Math.pow(2,n/12),"triangle",t+i*.05,.35,.1,{lp:4000}));if(big)noise(t,.5,.1,"bandpass",800,3000)};
  api.mirror=function(){if(!ok("mirror"))return;const t=T();for(let i=0;i<5;i++)tone(1400+i*260,"sine",t+i*.025,.22,.04)};
  api.bomb=function(){if(!ok("bomb"))return;const t=T();tone(220,"square",t,.09,.06,{lp:900});tone(220,"square",t+.14,.09,.06,{lp:900})};
  api.tick=function(urgent){if(!ok("tick"))return;tone(urgent?1500:1000,"square",T(),.025,.035,{lp:3000})};
  api.boom=function(){if(!ok("boom"))return;const t=T();noise(t,.9,.35,"lowpass",900,50);tone(70,"sine",t,.7,.35,{to:28})};
  api.fire=function(n){if(!ok("fire"))return;const t=T();tone(180,"sawtooth",t,.5,.07,{to:760,lp:2400});noise(t,.5,.15,"bandpass",250,3000,1.2);tone(60,"sine",t+.35,.3,.2,{to:35})};
  api.fog=function(){if(!ok("fog"))return;noise(T(),.9,.09,"bandpass",500,900,2.5)};
  api.swap=function(){if(!ok("swap"))return;const t=T();tone(300,"sine",t,.3,.12,{to:900});tone(900,"sine",t,.3,.12,{to:300})};
  api.overheat=function(){if(!ok("overheat"))return;const t=T();tone(160,"sawtooth",t,.4,.1,{to:70,lp:1200});noise(t,.35,.12,"lowpass",3000,300)};
  api.steal=function(){if(!ok("steal"))return;const t=T();tone(700,"triangle",t,.12,.12,{to:1400});tone(1400,"triangle",t+.1,.2,.1,{to:700})};
  api.cancel=function(){if(!ok("cancel"))return;const t=T();bloop(t,900,.06);bloop(t+.06,1200,.05)};
  api.ko=function(){if(!ok("ko"))return;const t=T();[0,-3,-7].forEach((n,i)=>tone(440*Math.pow(2,n/12),"triangle",t+i*.12,.4,.12,{lp:2500}))};
  api.count=function(n){if(!ok("count"))return;tone(n>0?440:880,"sine",T(),n>0?.18:.4,.14);if(n===0)tone(1320,"sine",T(),.4,.08)};
  api.win=function(){if(!ok("end"))return;const t=T();[0,4,7,12,16].forEach((n,i)=>{tone(523*Math.pow(2,n/12),"triangle",t+i*.1,.6,.12,{lp:4000});tone(523*Math.pow(2,n/12)*2,"sine",t+i*.1,.5,.04)})};
  api.lose=function(){if(!ok("end"))return;const t=T();[0,-2,-5,-9].forEach((n,i)=>tone(392*Math.pow(2,n/12),"triangle",t+i*.18,.7,.11,{lp:1800}));noise(t,1.4,.1,"lowpass",600,80)};
  api.heart=function(){if(!ok("heart"))return;const t=T();tone(62,"sine",t,.18,.3,{to:44});tone(58,"sine",t+.2,.2,.22,{to:40})};
  api.click=function(){if(!ok("click"))return;tone(700,"sine",T(),.05,.06,{to:500})};

  // slow ocean: low noise swelling through a moving filter, plus the odd far-off bubble
  function startAmbience(){
    if(ambNodes||!ac)return;
    const src=ac.createBufferSource();src.buffer=noiseBuf;src.loop=true;
    const f=ac.createBiquadFilter();f.type="lowpass";f.frequency.value=420;f.Q.value=.9;
    const lfo=ac.createOscillator(),lg=ac.createGain();lfo.frequency.value=.11;lg.gain.value=260;lfo.connect(lg);lg.connect(f.frequency);
    const g=ac.createGain();g.gain.value=.16;
    const lfo2=ac.createOscillator(),lg2=ac.createGain();lfo2.frequency.value=.07;lg2.gain.value=.06;lfo2.connect(lg2);lg2.connect(g.gain);
    src.connect(f);f.connect(g);g.connect(ambG);src.start();lfo.start();lfo2.start();
    ambNodes=[src,lfo,lfo2];
    const blip=()=>{
      if(!ambNodes)return;
      if(ac.state==="running"&&api.on&&!document.hidden){const t=ac.currentTime;bloop(t,rnd(500,1100),.02)}
      bubbleTimer=setTimeout(blip,rnd(2500,7000));
    };
    bubbleTimer=setTimeout(blip,2000);
  }
  function stopAmbience(){
    if(!ambNodes)return;
    for(const n of ambNodes){try{n.stop()}catch{}}
    ambNodes=null;clearTimeout(bubbleTimer);
  }
  return api;
})();
