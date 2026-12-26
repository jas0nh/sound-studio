'use strict'
const $=id=>document.getElementById(id), val=id=>$(id).valueAsNumber
const ctx=new AudioContext()
const output=ctx.createGain()
output.connect(ctx.destination)
for(const [id,spec] of Object.entries(bank))$('preset').add(new Option(spec.name,id))
for(const action of ['all','one','layer'])$(action).onclick=()=>{
  if(!notes.length)return msg('请先导入音频或试用练习')
  stop();msg('')
  const id=$('preset').value
  for(const n of action==='all'?notes:[notes[index]]){
    n.parts=action==='layer'?[...new Set([...parts(n),id])]:[id]
  }
  render()
}
let multi=false,buffer,notes=[],raw=[],index=0,sources=[],frame,generation=0,playNonce=0,samplePlayer,samplePromise
const msg=s=>$('message').textContent=s
function stop(){
  playNonce++
  samplePlayer?.stop()
  cancelAnimationFrame(frame)
  for(const source of sources)source.stop()
  sources=[]
  $('original').className=$('synth').className=''
}
function seek(t){
  $('seek').value=t
  if($('cursor'))$('cursor').style.left=t*192+'px'
}
function render(){
  const grid=$('grid'),score=$('score'),n=notes[index]
  grid.replaceChildren();score.replaceChildren()
  const high=Math.max(72,...notes.map(n=>n.pitch))+1,low=Math.min(65,...notes.map(n=>n.pitch))-1
  grid.style.width=(buffer.duration*192)+'px'
  grid.style.height=(high-low+2)*28+'px'
  function add(parent,tag,text,x,y){
    const el=document.createElement(tag)
    el.textContent=text
    parent.append(el)
    if(x!=null)Object.assign(el.style,{left:x+'px',top:y+'px'})
    return el
  }
  for(let t=0;t<buffer.duration;t+=.5)add(grid,'small',t+'s',192*t+4,5)
  const lines=voices(notes)
  let last=0
  notes.forEach(({pitch:p,start,end,confidence},i)=>{
    const b=add(grid,'button',label(p),start*192,(high-p+1)*28+3)
    b.style.width=(end-start)*192+'px'
    b.title=describe(notes[i])+' · '+label(p)+' · '+Math.round(confidence*100)+'%'
    b.className=i===index?'chosen':(multi||confidence<.9)?'weak':''
    if(!multi&&start-last>.025){ const rest=add(score,'button','0');rest.disabled=true;add(rest,'small',((start-last)*2).toFixed(2)+' 拍') }
    const oct=Math.floor(p/12)-5
    const number='1 ♯1 2 ♯2 3 4 ♯4 5 ♯5 6 ♯6 7'.split(' ')[p%12]
    const s=add(score,'button',number+(oct>0?'̇':'̣').repeat(Math.abs(oct)))
    add(s,'small',((end-start)*2).toFixed(2)+' 拍')
    add(s,'small',describe(notes[i]))
    if(multi)add(s,'small','声部 '+(lines.findIndex(l=>l.includes(notes[i]))+1)+' · '+start.toFixed(2)+'s')
    if(i===index)s.className='active'
    b.onclick=s.onclick=()=>{
      stop();index=i;seek(start);render()
      document.querySelector('.chosen').scrollIntoView({block:'nearest',inline:'nearest'})
      score.querySelector('.active').scrollIntoView({block:'nearest',inline:'nearest'})
    }
    last=end
  })
  add(grid,'div','',0,0).id='cursor';seek(val('seek'))
  $('stats').textContent=notes.length+' 个音符 · '+notes.filter(n=>multi||n.confidence<.9).length+' 个待复核'
  $('patch').textContent=n?'当前音 · '+describe(n):''
  $('selected').textContent=n?label(n.pitch)+' · '+(n.edited?'已修改，原始 ':'')+Math.round(n.confidence*100)+'%':'无稳定音符'
  for(const key of ['pitch','start','end'])$(key).value=n?+n[key].toFixed(4):''
  for(const key of ['mid','xml','apply','remove','synth'])$(key).disabled=!n
}
function restore(){
  stop();notes=structuredClone(raw);index=0;seek(0);render();msg('')
}
async function loadPCM(samples,rate,origin,name='项目音频',usePoly=false){
  if(!['user-file','own-recording'].includes(origin)||!(samples instanceof Float32Array)||!samples.length||!(rate>=8000&&rate<=96000)||samples.length>60*rate)throw Error('请提供 60 秒内的本地录音或文件（8–96 kHz）')
  if(usePoly&&samples.length>rate*10)throw Error('复音模式请截取 10 秒以内')
  const id=++generation
  stop();msg('正在本地分析…')
  const audio=ctx.createBuffer(1,samples.length,rate)
  audio.copyToChannel(samples,0)
  await new Promise(r=>setTimeout(r,40))
  if(id!==generation)return
  let result
  if(usePoly){
    try{
      result=await poly(audio,p=>{if(id===generation)msg('本地复音分析 '+p+'%')})
    }catch(e){console.error(e);throw Error('复音分析失败，请使用本地 HTTP 服务或切换单声部')}
  }else result=detect(audio.getChannelData(0),rate)
  if(id!==generation)return
  stop();multi=usePoly;raw=result;buffer=audio
  $('title').textContent=name+(multi?' · 复音':' · 单声部')
  $('left').value=0;$('right').value=$('seek').max=audio.duration
  restore()
}
window.OrcaScore={loadPCM,getNotes:()=>structuredClone(notes),stop}
$('open').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return
  e.target.value=''
  const id=++generation
  try{
    if(f.size>32*1024*1024)throw Error('文件超过 32 MB')
    const a=await ctx.decodeAudioData(await f.arrayBuffer())
    if(id!==generation)return
    await loadPCM(a.getChannelData(0),a.sampleRate,'user-file',f.name,$('multi').checked)
  }catch(err){msg(err.name==='EncodingError'?'解码失败，请尝试 WAV':err.message)}
}
$('chord').onclick=()=>{
  $('multi').checked=true
  const x=new Float32Array(35280)
  for(let i=0;i<x.length;i++){
    const t=i/22050
    if(t>.2&&t<1.4)for(const p of [60,64,67])x[i]+=.18*Math.sin(2*Math.PI*440*2**((p-69)/12)*t)
  }
  loadPCM(x,22050,'own-recording','C 大三和弦',true).catch(e=>msg(e.message))
}
$('demo').onclick=()=>{
  $('multi').checked=false
  const x=new Float32Array(48000)
  for(let i=0;i<x.length;i++){
    const t=i%6000/12000
    x[i]=.24*Math.sin(2*Math.PI*261.6256*2**([0,2,4,5,7,9,11,12][Math.floor(i/6000)]/12)*t)*Math.min(1,t*80,Math.max(0,(.44-t)*30))
  }
  loadPCM(x,12000,'own-recording','C 大调 · 音阶练习')
}
$('apply').onclick=()=>{
  const n=notes[index];if(!n)return
  const pitch=val('pitch'),start=val('start'),end=val('end')
  const overlaps=notes.some(m=>m!==n&&(!multi||m.pitch===pitch)&&start<m.end&&end>m.start)
  if(!(Number.isInteger(pitch)&&pitch>=21&&pitch<=108&&start>=0&&end<=buffer.duration+.00005&&end-start>=.03)||overlaps)return msg('检查音域 21–108、时长 ≥ 30 ms 和边界，复音时同音高不能重叠')
  stop();Object.assign(n,{pitch,start,end:Math.min(end,buffer.duration),edited:true})
  notes.sort((a,b)=>a.start-b.start||a.pitch-b.pitch);index=notes.indexOf(n);render();msg('')
}
$('remove').onclick=()=>{if(notes.length){stop();notes.splice(index,1);index=Math.max(0,index-1);render()}}
$('reset').onclick=()=>buffer&&restore()
$('seek').oninput=()=>{stop();seek(val('seek'))}
for(const id of ['tempo','loop','left','right','soundBank'])$(id).onchange=stop
$('stop').onclick=()=>{stop();seek(0)}
async function play(mode){
  if(!buffer)return msg('请先导入音频或试用练习')
  stop();const token=playNonce;await ctx.resume()
  if(token!==playNonce)return
  const loop=$('loop').checked,rate=val('tempo')/120
  const a=loop?val('left'):0,b=loop?val('right'):buffer.duration
  if(!(rate>=1/3&&rate<=2&&a>=0&&b<=buffer.duration+.00001&&b-a>=.05))return msg('请检查速度 40–240 和循环区间（至少 0.05 秒）')
  const sampled=mode==='synth'&&$('soundBank').value==='fluid'
  if(sampled){
    $('bankStatus').textContent='正在加载 FluidR3 GM 采样…'
    try{
      if(!samplePromise)samplePromise=import('./soundfont.js').then(m=>m.createSamplePlayer(ctx,output)).then(p=>{samplePlayer=p;return p}).catch(e=>{samplePromise=null;throw e})
      await samplePromise
      $('bankStatus').textContent='FluidR3 GM · 本地采样已加载'
    }catch(e){
      console.error(e)
      $('bankStatus').textContent='采样音源加载失败，可切换轻量合成'
      if(token===playNonce)msg('无法加载 FluidR3 GM；请切换轻量合成或重试。')
      return
    }
  }
  if(token!==playNonce)return
  msg('');$(mode).className='active'
  let t=loop||val('seek')>=b? a:val('seek'),epoch=ctx.currentTime+.03
  const level=Math.min(.24,.75/voices(notes).length)
  function schedule(){
    if(mode==='original'){
      const s=ctx.createBufferSource();s.buffer=buffer;s.playbackRate.value=rate
      s.connect(output);s.start(epoch,t,b-t);sources.push(s)
    }else if(sampled){
      const frag=notes.filter(n=>n.end>t&&n.start<b).map(n=>({...n,start:(Math.max(t,n.start)-t)/rate,end:(Math.min(b,n.end)-t)/rate}))
      samplePlayer.schedule(performanceEvents(frag),epoch)
    }else for(const n of notes){
      const on=epoch+(Math.max(t,n.start)-t)/rate,off=epoch+(Math.min(b,n.end)-t)/rate
      if(off<=on)continue
      for(const id of parts(n))sound(id,n.pitch,on,off,level/parts(n).length)

    }
  }
  function tick(){
    const pos=t+Math.max(0,ctx.currentTime-epoch)*rate
    if(pos>=b){
      if(!loop){stop();seek(0);return}
      sources=[];t=a;epoch=ctx.currentTime;schedule()
    }
    seek(pos>=b?a:pos)
    frame=requestAnimationFrame(tick)
  }
  schedule();tick()
}
for(const mode of ['original','synth'])$(mode).onclick=()=>play(mode)
for(const id of ['mid','xml'])$(id).onclick=()=>{
  if(!notes.length)return
  const bpm=val('tempo')
  if(!(bpm>=40&&bpm<=240))return msg('速度应为 40–240')
  const a=document.createElement('a')
  const data=id==='mid'?midi(notes,bpm):xml(notes,bpm)
  a.href=URL.createObjectURL(new Blob([data]))
  a.download='Orca.'+(id==='mid'?'mid':'musicxml');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
