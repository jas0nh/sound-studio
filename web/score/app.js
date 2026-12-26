'use strict'
const $=id=>document.getElementById(id), val=id=>$(id).valueAsNumber
const ctx=new AudioContext()
const output=ctx.createGain()
output.connect(ctx.destination)
for(const [id,spec] of Object.entries(bank))$('preset').add(new Option(spec.name,id))
for(const action of ['all','one','layer'])$(action).onclick=()=>{
  if(!notes.length)return msg('请先导入音频或试用练习')
  stop();msg('')
  undoTiming.delete(notes)
  const id=$('preset').value
  for(const n of action==='all'?notes:[notes[index]]){
    n.parts=action==='layer'?[...new Set([...parts(n),id])]:[id]
  }
  render()
}
let multi=false,buffer,notes=[],raw=[],index=0,sources=[],frame,generation=0,playNonce=0,samplePlayer,samplePromise
let mic
let tempo = 120, beatOffset = 0, meter = 4, downbeat = 0
function beatLength(seconds) {
  return +(seconds * tempo / 60).toFixed(3)
}
function setPulse(audio, result) {
  const pulse = estimateBeat(audio.getChannelData(0), audio.sampleRate, result)
  tempo = pulse?.bpm ?? 120
  const pattern = pulse && estimateMeter(audio.getChannelData(0), audio.sampleRate, tempo, pulse.offset)
  meter = pattern?.beats ?? 4
  downbeat = pattern?.downbeat ?? pulse?.offset ?? 0
  updateAnchor()
  $('meterStatus').textContent = pattern ? '按重音估算' : '重音不明确 · 暂用 4/4'
  $('tempo').value = tempo
  $('beatStatus').textContent = pulse ? '自动估算 · 可校正' : '节拍不明确 · 暂用 120 BPM'
}
$('tempo').onchange = () => {
  const bpm = val('tempo')
  if (!(bpm >= 40 && bpm <= 240)) {
    $('tempo').value = tempo
    return msg('速度应为 40–240 BPM')
  }
  tempo = bpm
  downbeat %= meter * 60 / bpm
  updateAnchor()
  $('beatStatus').textContent = '手动校正'
  if (buffer) render()
}
$('beats').oninput = () => {
  if (val('beats') > 0) $('end').value = +(val('start') + val('beats') * 60 / tempo).toFixed(5)
}
for (const id of ['start', 'end']) $(id).oninput = () => {
  $('beats').value = beatLength(val('end') - val('start')) || ''
}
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
  grid.style.setProperty('--beat', 192 * 60 / tempo + 'px')
  grid.style.backgroundPosition = (192 * beatOffset) + 'px 0, 0 0'
  for(let t=beatOffset;t<buffer.duration;t+=60/tempo) {
    const beat = Math.round((t - downbeat) * tempo / 60)
    const position = (beat % meter + meter) % meter
    const bar = Math.floor(beat / meter) + 1
    const strong = position === 0
    const secondary = meter === 4 && position === 2
    const mark = add(grid,'small',(bar || '起') + '.' + (position + 1),192*t,0)
    mark.className = 'beatMark' + (strong ? ' downbeat' : secondary ? ' secondary' : '')
    mark.title = t.toFixed(3) + ' 秒 · ' + (strong ? '强拍' : secondary ? '次强拍' : '弱拍')
    add(mark,'i','').style.width = (strong ? 24 : secondary ? 15 : 7) + 'px'
  }
  $('snap').disabled = !notes.length
  $('unsnap').disabled = !undoTiming.has(notes)
  const lines=voices(notes)
  let last=0
  notes.forEach(({pitch:p,start,end,confidence},i)=>{
    const b=add(grid,'button',label(p),start*192,(high-p+1)*28+3)
    b.style.width=(end-start)*192+'px'
    b.title=describe(notes[i])+' · '+label(p)+' · '+Math.round(confidence*100)+'%'
    b.className=i===index?'chosen':(multi||confidence<.9)?'weak':''
    if(!multi&&start-last>.025){ const rest=add(score,'button','0');rest.disabled=true;add(rest,'small',beatLength(start-last)+' 拍') }
    const oct=Math.floor(p/12)-5
    const number='1 ♯1 2 ♯2 3 4 ♯4 5 ♯5 6 ♯6 7'.split(' ')[p%12]
    const s=add(score,'button',number+(oct>0?'̇':'̣').repeat(Math.abs(oct)))
    add(s,'small',beatLength(end-start)+' 拍')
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
  $('beats').value=n?beatLength(n.end-n.start):''
  for(const key of ['beats','mid','xml','apply','remove','synth'])$(key).disabled=!n
}
function restore(){
  stop();notes=structuredClone(raw);index=0;seek(0);render();msg('')
}
async function loadPCM(samples,rate,origin,name='项目音频',usePoly=false){
  if(!['user-file','own-recording'].includes(origin)||!(samples instanceof Float32Array)||!samples.length||!(rate>=8000&&rate<=96000)||samples.length>60*rate)throw Error('请提供 60 秒内的本地录音或文件（8–96 kHz）')
  if(usePoly&&samples.length>rate*10)throw Error('复音模式请截取 10 秒以内')
  cancelMic()
  cancelSplit()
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
  cancelSplit()
  setPulse(audio, result)
  resetTracks()
  $('title').textContent=name+(multi?' · 复音':' · 单声部')
  $('left').value=0;$('right').value=$('seek').max=audio.duration
  restore()
}
function stopMicTracks(session){
  session.releaseMeter?.()
  session.releaseMeter = null
  clearTimeout(session.timer)
  session.stream?.getTracks().forEach(track=>track.stop())
}
function cancelMic(){
  if(!mic)return
  const session=mic
  mic=null
  if(session.recorder?.state==='recording')session.recorder.stop()
  stopMicTracks(session)
  $('mic').textContent='录制麦克风'
  $('mic').disabled=false
  $('multi').disabled=false
  msg('')
}
function finishMic(session){
  if(mic!==session||session.recorder.state!=='recording')return
  session.recorder.stop()
  stopMicTracks(session)
  $('mic').textContent='处理录音…'
  $('mic').disabled=true
  msg('正在读取麦克风录音…')
}
async function startMic(){
  if(!window.isSecureContext){
    msg('局域网录音需要通过浏览器信任的 HTTPS 地址打开工作台。')
    return
  }
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
    msg('当前浏览器无法录制麦克风，请使用支持录音的浏览器打开本地工作台。')
    return
  }
  const usePoly=$('multi').checked,limit=usePoly?10:60
  const session={chunks:[]}
  mic=session
  cancelSplit()
  ++generation
  stop()
  $('multi').disabled=true
  $('mic').disabled=true
  msg('请允许访问麦克风…')
  try{
    await ctx.resume()
    if(mic!==session)return
    session.stream=await navigator.mediaDevices.getUserMedia({
      audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}
    })
    if(mic!==session){stopMicTracks(session);return}
    const recorder=session.recorder=new MediaRecorder(session.stream)
    recorder.ondataavailable=e=>{if(mic===session&&e.data.size)session.chunks.push(e.data)}
    recorder.onerror=()=>{
      if(mic!==session)return
      cancelMic()
      msg('麦克风录制中断，请检查输入设备后再试。')
    }
    recorder.onstop=async()=>{
      stopMicTracks(session)
      if(mic!==session)return
      let audio
      try{
        if(!session.chunks.length)throw Error('没有录到声音，请重新录制。')
        const recorded=new Blob(session.chunks,{type:recorder.mimeType})
        audio=await ctx.decodeAudioData(await recorded.arrayBuffer())
      }catch(err){
        if(mic!==session)return
        cancelMic()
        msg(err.name==='EncodingError'?'录音无法解码，请重新录制。':err.message)
        return
      }
      if(mic!==session)return
      const samples=audio.getChannelData(0).subarray(0,limit*audio.sampleRate)
      const analysis=loadPCM(samples,audio.sampleRate,'own-recording','麦克风录音',usePoly)
      const id=generation
      try{await analysis}catch(err){
        if(id===generation){
          cancelMic()
          msg(err.message)
        }
      }
    }
    recorder.start()
    monitorInput(session,limit)
    session.timer=setTimeout(()=>finishMic(session),limit*1000)
    $('mic').textContent='停止并识谱'
    $('mic').disabled=false
    msg('麦克风录制中，最长 '+limit+' 秒。')
  }catch(err){
    if(mic!==session)return
    cancelMic()
    msg(err.name==='NotAllowedError'?'麦克风权限未开启，请在浏览器中允许后再试。':
      err.name==='NotFoundError'?'找不到麦克风，请连接输入设备后再试。':'无法录制麦克风，请检查输入设备。')
  }
}
$('mic').onclick=()=>mic?finishMic(mic):startMic()
window.addEventListener('pagehide',cancelMic)
window.OrcaScore={loadPCM,getNotes:()=>structuredClone(notes),stop:()=>{cancelSplit();cancelMic();stop()}}
$('open').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return
  e.target.value=''
  cancelMic()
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
  stop();undoTiming.delete(notes);Object.assign(n,{pitch,start,end:Math.min(end,buffer.duration),edited:true})
  notes.sort((a,b)=>a.start-b.start||a.pitch-b.pitch);index=notes.indexOf(n);render();msg('')
}
$('remove').onclick=()=>{if(notes.length){stop();undoTiming.delete(notes);notes.splice(index,1);index=Math.max(0,index-1);render()}}
$('reset').onclick=()=>buffer&&restore()
$('seek').oninput=()=>{stop();seek(val('seek'))}
for(const id of ['speed','loop','left','right','soundBank'])$(id).onchange=stop
$('stop').onclick=()=>{stop();seek(0)}
async function play(mode){
  if(mic)return
  if(!buffer)return msg('请先导入音频或试用练习')
  stop();const token=playNonce;await ctx.resume()
  if(token!==playNonce)return
  const loop=$('loop').checked,rate=Number($('speed').value)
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
  const data=id==='mid'?midi(notes,bpm,meter):xml(notes,bpm,meter,downbeat)
  a.href=URL.createObjectURL(new Blob([data]))
  a.download=($('track').value||'Orca')+'.'+(id==='mid'?'mid':'musicxml');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}

function showTimer(seconds, limit, ended = false) {
  const elapsed = Math.min(limit, Math.floor(seconds))
  const left = limit - elapsed
  const two = value => String(value).padStart(2, '0')
  $('elapsed').textContent = '已录 ' + two(Math.floor(elapsed / 60)) + ':' + two(elapsed % 60)
  $('remaining').textContent = ended ? '已停止' : '剩余 ' + left + ' 秒'
  $('remaining').classList.toggle('ending', !ended && left <= 10)
  $('recordProgress').max = limit
  $('recordProgress').value = seconds
}
$('multi').onchange = () => showTimer(0, $('multi').checked ? 10 : 60)

function monitorInput(session, limit) {
  const source = ctx.createMediaStreamSource(session.stream)
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 2048
  source.connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  const canvas = $('history')
  const graph = canvas.getContext('2d')
  const started = performance.now()
  showTimer(0, limit)
  graph.clearRect(0, 0, canvas.width, canvas.height)
  $('mic').classList.add('recording')
  let held = 0, last = 0
  const percent = db => Math.max(0, Math.min(100, (db + 60) * 100 / 60))
  function update(now) {
    session.frame = requestAnimationFrame(update)
    if (now - last < 45) return
    last = now
    analyser.getFloatTimeDomainData(samples)
    let sum = 0, peak = 0
    for (const value of samples) {
      sum += value * value
      peak = Math.max(peak, Math.abs(value))
    }
    const db = 10 * Math.log10(sum / samples.length)
    const level = percent(db)
    held = Math.max(held - 1, percent(20 * Math.log10(peak)))
    $('shade').style.left = level + '%'
    $('peak').style.left = Math.min(99.5, held) + '%'
    $('levelBar').setAttribute('aria-valuenow', Math.max(-60, Math.min(0, Math.round(db))))
    $('levelText').textContent = (db < -60 ? '< −60' : db.toFixed(1)) + ' dBFS'
    $('inputHint').textContent = peak >= .98 ? '接近削波，请降低输入' : db < -50 ? '输入较弱' : '正在录制'
    showTimer((now - started) / 1000, limit)
    graph.drawImage(canvas, -8, 0)
    graph.clearRect(canvas.width - 8, 0, 8, canvas.height)
    graph.fillStyle = peak >= .98 ? '#ff7386' : '#78edca'
    const height = Math.max(1, level * canvas.height / 100)
    graph.fillRect(canvas.width - 8, (canvas.height - height) / 2, 6, height)
  }
  session.frame = requestAnimationFrame(update)
  session.releaseMeter = () => {
    showTimer((performance.now() - started) / 1000, limit, true)
    cancelAnimationFrame(session.frame)
    source.disconnect()
    analyser.disconnect()
    $('mic').classList.remove('recording')
    $('inputHint').textContent = '录制已结束 · 上次输入电平'
    $('levelText').textContent = '— dBFS'
    $('levelBar').setAttribute('aria-valuenow', '-60')
    $('shade').style.left = $('peak').style.left = '0%'
  }
}

for (const id of ['meter', 'downbeat']) $(id).onchange = () => {
  meter = Number($('meter').value)
  const anchor = val('downbeat')
  if (Number.isFinite(anchor) && anchor >= 0 && anchor < (buffer?.duration ?? Infinity)) downbeat = anchor
  downbeat %= meter * 60 / tempo
  updateAnchor()
  $('meterStatus').textContent = '手动校正'
  if (buffer) render()
}

function updateAnchor() {
  beatOffset = downbeat % (60 / tempo)
  if (60 / tempo - beatOffset < .0001) beatOffset = 0
  $('downbeat').value = +downbeat.toFixed(4)
  $('meter').value = meter
}

const undoTiming = new WeakMap()
$('snap').onclick = () => {
  const adjusted = quantizeNotes(notes, 60 / tempo / Number($('division').value), downbeat, buffer.duration, multi)
  if (!adjusted) return msg('有音符会重叠或超出片段，请选更细的网格或手动校对。')
  stop()
  undoTiming.set(adjusted, notes)
  notes = adjusted
  render()
  msg('已对齐起音和音长，可撤销量化。')
}
$('unsnap').onclick = () => {
  if (!undoTiming.has(notes)) return
  stop()
  notes = undoTiming.get(notes)
  render()
  msg('')
}
