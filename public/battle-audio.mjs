// Short envelopes and filtered noise keep transients distinct from typing feedback.
const gaps={strike:95,tower:180,impact:85,hurt:150,break:140,collapse:300,heal:300,bolt:180,ultimate:350,rubble:170,coin:0,shop:120,purchase:120};
export function createBattleAudio(host){
  let ctx,bus,noise,active=false,muted=false;
  const voices=new Set(),last=new Map();
  const enabled=()=>active&&!muted&&host.isSoundEnabled?.()!==false;
  function unlock(){
    if(!enabled())return;
    try{
      if(!ctx){
        const Audio=host.AudioContext||host.webkitAudioContext;if(!Audio)return;
        ctx=new Audio();bus=ctx.createGain();bus.gain.value=.64;
        const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-13;limiter.ratio.value=5;
        bus.connect(limiter);limiter.connect(ctx.destination);
        noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
        const data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
      }
      if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    }catch{silence();}
  }
  function silence(){
    if(bus)bus.gain.value=0;
    for(const voice of voices){voice.disconnect();try{voice.stop();}catch{ /* Already ended. */ }}
    voices.clear();last.clear();
  }
  function toggle(event){
    muted=event.detail?.enabled===false;
    if(!enabled())silence();else unlock();
  }
  function start(){
    active=true;muted=host.isSoundEnabled?.()===false;
    host.addEventListener('game-sound-change',toggle);
    host.addEventListener('pointerdown',unlock,true);host.addEventListener('keydown',unlock,true);
    unlock();
  }
  function stop(){
    active=false;silence();host.removeEventListener('game-sound-change',toggle);
    host.removeEventListener('pointerdown',unlock,true);host.removeEventListener('keydown',unlock,true);
    ctx?.close().catch(()=>{});ctx=bus=noise=null;
  }
  function play(kind,volume=1,pan=0,local=false){
    if(!enabled()||!bus||ctx.state!=='running'||volume<=0)return;
    const now=ctx.currentTime,key=(local?'local:':'')+kind;
    if(now-(last.get(key)??-Infinity)<(gaps[kind]??90)/1000||voices.size>(local?54:34))return;
    last.set(key,now);bus.gain.value=.64;
    const output=ctx.createStereoPanner?.()||ctx.createGain();
    if(output.pan)output.pan.value=Math.max(-.85,Math.min(.85,pan));output.connect(bus);
    const variation=.95+Math.random()*.1;
    function layer(wave,from,to,duration,gain,delay=0,attack=.004){
      const t=now+delay,air=wave==='noise';
      const source=air?ctx.createBufferSource():ctx.createOscillator(),envelope=ctx.createGain();
      let pitch;
      if(air){
        const filter=ctx.createBiquadFilter();filter.type='bandpass';filter.Q.value=.75;
        source.buffer=noise;source.connect(filter);filter.connect(envelope);pitch=filter.frequency;
      }else{source.type=wave;source.connect(envelope);pitch=source.frequency;}
      pitch.setValueAtTime(from*variation,t);pitch.exponentialRampToValueAtTime(to*variation,t+duration);
      envelope.gain.setValueAtTime(0,t);envelope.gain.linearRampToValueAtTime(gain*volume,t+attack);
      envelope.gain.exponentialRampToValueAtTime(.0001,t+duration);envelope.connect(output);
      voices.add(source);source.onended=()=>{voices.delete(source);source.disconnect();envelope.disconnect();};
      source.start(t);source.stop(t+duration+.01);
    }
    const tone=(...args)=>layer('sine',...args),air=(...args)=>layer('noise',...args);
    switch(kind){
      case 'coin':
        tone(1568,1568,.16,.075);tone(2352,2352,.21,.035,.025);break;
      case 'shop':
        tone(523,659,.15,.07);tone(784,988,.2,.05,.065);break;
      case 'strike': air(950,4200,.12,.095,0,.035);layer('triangle',310,105,.095,.05,.035);break;
      case 'tower': tone(320,61,.26,.15);air(2100,250,.29,.16);tone(920,410,.23,.02);break;
      case 'impact': air(5700,820,.09,.19);tone(194,60,.13,.14);tone(1520,1280,.18,.028,.008);break;
      case 'hurt': tone(112,39,.28,.22);air(580,135,.21,.26);tone(78,48,.19,.1,.13);break;
      case 'bolt': air(800,6800,.24,.16,0,.045);layer('triangle',520,1770,.24,.073);tone(1920,710,.28,.046,.08);break;
      case 'heal':
        air(1100,3500,.59,.066,0,.1);
        [523,659,784,1047].forEach((f,i)=>{tone(f,f,.62,.06,i*.075,.024);tone(f*2,f*2,.33,.013,i*.075);});break;
      case 'ultimate':
        air(4200,160,.39,.24,0,.14);tone(720,60,.33,.11);tone(136,35,.79,.29,.21);
        air(1300,120,.76,.34,.21);tone(440,220,.62,.055,.22);air(1800,380,.52,.09,.36);break;
      case 'collapse':
        tone(123,32,.81,.23);air(800,80,.93,.36);air(3500,270,.46,.17,.085);
        for(let i=0;i<5;i++)air(1800+i*320,360,.18,.12,.13+i*.093);break;
      case 'break': air(3200,510,.24,.17);tone(235,50,.23,.12);tone(1360,880,.17,.035,.03);break;
      case 'rubble': air(1950,475,.12,.11);tone(149,84,.105,.068);break;
      case 'purchase': case 'level':
        [659,988,1318].forEach((f,i)=>tone(f,f,.36,.055,i*.065));break;
    }
  }
  return {start,play,stop,silence};
}
