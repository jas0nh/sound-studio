// Mono YIN cumulative mean normalized difference, 40 ms frame, 10 ms hop.
function detect(samples, rate) {
  const stride=Math.max(1,Math.floor(rate/10000)), sr=rate/stride
  const x=new Float32Array(Math.floor(samples.length/stride))
  for(let i=0;i<x.length;i++)
    for(let j=0;j<stride;j++) x[i]+=samples[i*stride+j]/stride
  const size=Math.floor(sr*.02), hop=Math.round(sr*.01), d=new Float32Array(size)
  const notes=[]
  let run
  function flush(){
    if(run && run.count>=7) {
      run.confidence/=run.count
      notes.push(run)
    }
    run=null
  }
  for(let i=0;i+size*2<=x.length;i+=hop){
    let energy=0,sum=0,lag=0
    for(let k=0;k<size;k++) energy+=x[i+k]**2
    if(energy/size<.0001){flush();continue}
    for(let t=1;t<size;t++){
      let diff=0
      for(let k=0;k<size;k++) diff+=(x[i+k]-x[i+k+t])**2
      sum+=diff
      d[t]=sum?diff*t/sum:1
      if(t>sr/1250 && d[t-1]<.22 && d[t]>=d[t-1]){lag=t-1;break}
    }
    if(!lag){flush();continue}
    const a=d[lag-1],b=d[lag],c=d[lag+1]
    const f=sr/(lag+.5*(a-c)/(a-2*b+c||1))
    if(f<65||f>1200){flush();continue}
    const pitch=Math.round(69+12*Math.log2(f/440)), start=(i+size/2)/sr
    if(run?.pitch!==pitch){flush();run={start,pitch,count:0,confidence:0}}
    run.count++
    run.end=start+hop/sr
    run.confidence+=1-b
  }
  flush()
  return notes
}
const names='C C# D D# E F F# G G# A A# B'.split(' ')
const label=p=>names[p%12]+(Math.floor(p/12)-1)
function midi(notes,bpm){
  const bytes=[],tempo=Math.round(60000000/bpm)
  function delta(n){
    const v=[n&127]
    while(n>>=7)v.unshift(128|(n&127))
    bytes.push(...v)
  }
  bytes.push(0,255,81,3,tempo>>16,tempo>>8&255,tempo&255)
  let last=0
  const {channels,events}=performanceEvents(notes)
  for(const [channel,program] of channels)bytes.push(0,192+channel,program)
  events.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  for(const [tick,status,pitch,velocity] of events){
    delta(tick-last);bytes.push(status,pitch,velocity);last=tick
  }
  bytes.push(0,255,47,0)
  const len=bytes.length
  return new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,len>>>24,len>>>16,len>>>8,len,...bytes])
}
// Free meter preserves unquantized durations. One quarter = 480 divisions.
function xml(notes,bpm){
  let out='<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Orca</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>480</divisions><time><senza-misura/></time><clef><sign>G</sign><line>2</line></clef></attributes><sound tempo="'+bpm+'"/>'
  let last=0
  for(const [v,line] of voices(notes).entries()){
   if(last)out+='<backup><duration>'+last+'</duration></backup>'
   last=0
   for(const {pitch:p,start,end} of line){
    const on=Math.round(start*960),off=Math.round(end*960)
    if(on>last)out+='<note><rest/><duration>'+(on-last)+'</duration><voice>'+(v+1)+'</voice></note>'
    out+='<note><pitch><step>'+label(p)[0]+'</step>'+(label(p).includes('#')?'<alter>1</alter>':'')+'<octave>'+(Math.floor(p/12)-1)+'</octave></pitch><duration>'+(off-on)+'</duration><voice>'+(v+1)+'</voice></note>'
    last=off
  }
  }
  return out+'</measure></part></score-partwise>'
}
