// Channels are zero-based. Drum keys are explicit manual choices.
const bank={
 piano:{name:'钢琴',ch:0,pc:0,wave:[1,.42,.23,.1,.06],attack:.005,decay:1.35},
 guitar:{name:'吉他',ch:1,pc:24,wave:[1,.1,.58,.32,.11,.17,.12],attack:.002,decay:.55},
 strings:{name:'弦乐',ch:2,pc:48,wave:[1,.58,.38,.32,.22,.16,.12,.1,.08],attack:.12,decay:8},
 bass:{name:'贝斯',ch:3,pc:33,wave:[1,.18,.03],attack:.013,decay:1.8},
 kick:{name:'鼓组 · 底鼓',ch:9,pc:0,key:36},
 snare:{name:'鼓组 · 军鼓',ch:9,pc:0,key:38},
 hat:{name:'鼓组 · 闭镲',ch:9,pc:0,key:42},
 triangle:{name:'三角波',ch:4,pc:80}
}
const parts=n=>n.parts||['piano']
const describe=n=>parts(n).map(id=>bank[id].name).join(' + ')
const waves=new Map()
function sound(id,pitch,on,off,volume){
  const spec=bank[id],freq=440*2**((pitch-69)/12)
  const length=Math.min(off-on,spec.key?(id==='hat'?.11:.36):Infinity)
  const attack=Math.min(length/3,spec.attack||.002)
  const release=Math.min(length/3,.025)
  const env=ctx.createGain()
  env.gain.setValueAtTime(0,on).linearRampToValueAtTime(volume,on+attack)
    .exponentialRampToValueAtTime(volume*Math.max(.001,Math.exp(-length/(spec.decay||(spec.key?length/6:100)))),on+length-release)
    .linearRampToValueAtTime(0,on+length)
  env.connect(output)
  function startSource(s,target=env){
    s.connect(target);s.start(on);s.stop(on+length);sources.push(s)
  }
  if(id==='hat'||id==='snare'){
    const noise=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
    noise.buffer=ctx.createBuffer(1,Math.ceil(length*ctx.sampleRate),ctx.sampleRate)
    const data=noise.buffer.getChannelData(0)
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
    filter.type='highpass';filter.frequency.value=id==='hat'?7200:1100
    filter.connect(env);startSource(noise,filter)
    if(id==='hat')return
  }
  const oscillator=ctx.createOscillator()
  if(spec.key){
    oscillator.frequency.setValueAtTime(id==='kick'?155:245,on)
      .exponentialRampToValueAtTime(id==='kick'?46:165,on+length*.45)
  }else{
    oscillator.frequency.value=freq
    if(spec.wave){
      if(!waves.has(id))waves.set(id,ctx.createPeriodicWave(new Float32Array(spec.wave.length+1),new Float32Array([0,...spec.wave])))
      oscillator.setPeriodicWave(waves.get(id))
    }else oscillator.type='triangle'
  }
  startSource(oscillator)
}
function performanceEvents(notes,bpm=120){
  const channels=new Map(),hits=new Map()
  for(const n of notes)for(const id of parts(n)){
    const {ch,pc,key}=bank[id]
    channels.set(ch,pc)
    const pitch=key??n.pitch,tick=Math.round(n.start*bpm*8),end=Math.round(n.end*bpm*8)
    const k=[ch,pitch,tick].join('/')
    hits.set(k,{tick,end:Math.max(end,hits.get(k)?.end||0),ch,pitch})
  }
  const events=[],previous=new Map()
  for(const h of [...hits.values()].sort((a,b)=>a.tick-b.tick)){
    const k=h.ch+'/'+h.pitch,prior=previous.get(k)
    if(prior)prior[0]=Math.min(prior[0],h.tick)
    const off=[h.end,128+h.ch,h.pitch,0]
    events.push([h.tick,144+h.ch,h.pitch,88],off);previous.set(k,off)
  }
  return {channels,events}
}
