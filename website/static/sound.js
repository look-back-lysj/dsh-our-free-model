/* Original chimes, rolling stock, clicks and wind. No external assets. */
const SFX=(()=>{
 let ac,enabled=false,bus,nBuf,prev=-1,bed=[],events=[];
 function buffer(a){const b=a.createBuffer(1,a.sampleRate*2,a.sampleRate);let r=12345678,v=b.getChannelData(0)
  for(let i=0;i<v.length;i++){r=(1664525*r+1013904223)>>>0;v[i]=r/2147483648-1}return b}
 function set(v){
  if(v&&!ac){try{ac=new (window.AudioContext||window.webkitAudioContext)();bus=ac.createGain();bus.gain.value=.65;bus.connect(ac.destination);nBuf=buffer(ac)}catch{ac=null;return false}}
  enabled=v;if(ac){if(v)ac.resume();bus.gain.setTargetAtTime(v?.65:0,ac.currentTime,.04)}return v
 }
 function voice(a,target,b,at,m){
  let [type,hz,to,dur,gain,delay=0,attack=.012]=m
  const t=at+delay,g=a.createGain(),w=type==='noise'?a.createBufferSource():a.createOscillator()
  if(type==='noise'){w.buffer=b;w.loop=true;let f=a.createBiquadFilter();f.type='bandpass';f.frequency.value=hz;f.frequency.exponentialRampToValueAtTime(to,t+dur);f.Q.value=1.4;w.connect(f);f.connect(g)}
  else{w.type=type;w.frequency.setValueAtTime(hz,t);w.frequency.exponentialRampToValueAtTime(to,t+dur);w.connect(g)}
  g.connect(target);g.gain.setValueAtTime(.00001,t);g.gain.linearRampToValueAtTime(gain,t+attack)
  g.gain.exponentialRampToValueAtTime(.00001,t+dur);w.start(t);w.stop(t+dur+.02)
 }
 function play(kind,n=0){
  if(!enabled||!ac)return;const time=ac.currentTime
  if(kind==='hover'&&time-prev<.09)return;prev=time
  let notes=[]
  function note(hz,delay=0,vol=.06,d=.66){notes.push(['sine',hz,hz*.999,d,vol,delay],['sine',hz*2.003,hz*2,d*.57,vol*.23,delay,.005])}
  function tap(delay=0){notes.push(['noise',2450,600,.095,.14,delay,.002],['sine',237,84,.14,.10,delay,.001])}
  const pitch=[261.63,293.66,329.63,349.23,392,440,493.88,523.25][Math.abs(n)%8]
  n=Math.abs(n)%6
  const tones=[392,440,523.25,587.33,659.25,784]
  switch(kind){
   case 'piano':note(pitch*2,0,.085,1.08);note(pitch,0,.045,.76);break
   case 'stamped':tap(.025);tap(.113);note(pitch*1.5,.14,.05);note(pitch*2,.23,.045,.8);break
   case 'finale':[523.25,659.25,784,1046.5].forEach((f,i)=>note(f,.13+i*.09,.056,1.55));break
   case 'hover':note(tones[n]*2,0,.016,.16);break
   case 'punch':tap();tap(.078);note(tones[n],.105,.064);break
   case 'copy':tap();note(784,.12);note(1046,.18,.045);break
   case 'open':notes.push(['noise',600,1300,.38,.075,0,.04]);note(tones[n],0,.046);note(tones[n]*1.5,.055,.037);break
   case 'close':tap();note(523,0,.03);note(392,.05,.034);break
   case 'horn':notes.push(['sine',244,292,1.5,.087,0,.14],['sine',369,431,1.2,.078,.07,.16],['noise',425,200,1.55,.08,.02,.2]);for(let i=0;i<5;i++)notes.push(['noise',419,160,.15,.13,.05+i*.143,.005]);break
   case 'splash':for(let i=0;i<4;i++)notes.push(['sine',287+i*74,650+i*157,.285,.05,.04*i,.028]);break
   case 'secret':[392,494,587,784,988,1175,1568].forEach((f,i)=>note(f,i*.115,.06,1.56));break
   case 'wind':notes.push(['noise',1100,270,2,.13,0,.43]);break
   case 'purr':notes.push(['triangle',520,815,.22,.04,0,.021],['triangle',815,410,.4,.057,.21,.03]);break
   case 'bell':note(1046,0,.06,1.8);note(784,.09,.06,1.5);break
   default:note(tones[n]*1.5,0,.053,.7);note(tones[n]*2,.085,.036,.8)
  }
  for(const m of notes){voice(ac,bus,nBuf,time,m)}
  if(window.__soundLog)window.__soundLog(performance.now(),notes)
 }
 return {set,play,get on(){return enabled},voice,buffer}
})()
