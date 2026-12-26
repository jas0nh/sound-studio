'use strict'
const $=id=>document.getElementById(id), val=id=>$(id).valueAsNumber
const ctx=new AudioContext()
const output=ctx.createGain()
output.connect(ctx.destination)
for(const [id,spec] of Object.entries(bank))$('preset').add(new Option(spec.name,id))
for(const action of ['all','one','layer'])$(action).onclick=()=>{
  const shown=visibleNotes()
  if(!shown.length)return msg('请先导入音频或试用练习')
  stop();msg('')
  undoTiming.delete(notes)
  const id=$('preset').value
  for(const n of action==='all'?notes:[notes[index]]){
    n.parts=action==='layer'?[...new Set([...parts(n),id])]:[id]
  }
  hasManualEdits=true
  render()
  scheduleDraftSave()
}
let multi=false,buffer,notes=[],raw=[],index=0,sources=[],frame,generation=0,playNonce=0,samplePlayer,samplePromise
let mic, sourceName='项目音频', sourceKind='none', hasManualEdits=false, minConfidence=0
let tempo = 120, beatOffset = 0, meter = 4, downbeat = 0
let draftTimer, pendingDraft, pendingProceed
const DRAFT_DB='SoundStudioScoreDB', DRAFT_STORE='drafts', DRAFT_KEY='latest'
function visibleNotes(){
  return minConfidence<=0?notes:notes.filter(n=>n.edited||(n.confidence??1)>=minConfidence)
}
function needsReplaceConfirm(){
  return !!buffer&&(sourceKind==='mic'||sourceKind==='file'||hasManualEdits)
}
function openDraftDB(){
  return new Promise((resolve,reject)=>{
    if(typeof indexedDB==='undefined')return reject(Error('no-idb'))
    const req=indexedDB.open(DRAFT_DB,1)
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(DRAFT_STORE))req.result.createObjectStore(DRAFT_STORE)}
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
async function saveDraftNow(){
  clearTimeout(draftTimer)
  if(!buffer||!(sourceKind==='mic'||sourceKind==='file'||hasManualEdits))return
  try{
    const db=await openDraftDB()
    const payload={
      version:1,savedAt:Date.now(),sourceName,sourceKind,title:$('title').textContent,
      multi,sampleRate:buffer.sampleRate,pcm:buffer.getChannelData(0).slice(),
      raw:structuredClone(raw),notes:structuredClone(notes),
      tempo,meter,downbeat,minConfidence,hasManualEdits
    }
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(DRAFT_STORE,'readwrite')
      tx.objectStore(DRAFT_STORE).put(payload,DRAFT_KEY)
      tx.oncomplete=resolve
      tx.onerror=()=>reject(tx.error)
    })
    db.close()
  }catch{}
}
function scheduleDraftSave(){
  clearTimeout(draftTimer)
  draftTimer=setTimeout(saveDraftNow,250)
}
async function loadDraft(){
  try{
    const db=await openDraftDB()
    const data=await new Promise((resolve,reject)=>{
      const tx=db.transaction(DRAFT_STORE,'readonly')
      const req=tx.objectStore(DRAFT_STORE).get(DRAFT_KEY)
      req.onsuccess=()=>resolve(req.result||null)
      req.onerror=()=>reject(req.error)
    })
    db.close()
    if(data?.pcm?.length&&data.sampleRate>=8000&&data.sampleRate<=96000){
      pendingDraft=data
      const when=new Date(data.savedAt||Date.now()).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})
      $('draftText').textContent='发现上次本地草稿（'+(data.sourceName||'未命名')+' · '+(data.pcm.length/data.sampleRate).toFixed(1)+' 秒 · '+when+'）'
      $('draftBanner').hidden=false
    }
  }catch{}
}
async function deleteDraft(){
  pendingDraft=null
  $('draftBanner').hidden=true
  try{
    const db=await openDraftDB()
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(DRAFT_STORE,'readwrite')
      tx.objectStore(DRAFT_STORE).delete(DRAFT_KEY)
      tx.oncomplete=resolve
      tx.onerror=()=>reject(tx.error)
    })
    db.close()
  }catch{}
}
$('restoreDraft').onclick=()=>{
  const d=pendingDraft
  if(!d)return
  cancelMic();cancelSplit();stop();++generation
  const pcm=d.pcm instanceof Float32Array?d.pcm:new Float32Array(d.pcm)
  const audio=ctx.createBuffer(1,pcm.length,d.sampleRate)
  audio.copyToChannel(pcm,0)
  buffer=audio;multi=!!d.multi;raw=structuredClone(d.raw||[]);notes=structuredClone(d.notes||[])
  sourceName=d.sourceName||'项目音频';sourceKind=d.sourceKind||'mic';hasManualEdits=!!d.hasManualEdits
  tempo=d.tempo||120;meter=d.meter||4;downbeat=d.downbeat||0
  minConfidence=typeof d.minConfidence==='number'?d.minConfidence:0
  $('multi').checked=multi;$('tempo').value=tempo;$('minConf').value=minConfidence
  $('minConfVal').textContent=Math.round(minConfidence*100)+'%'
  $('title').textContent=d.title||(sourceName+(multi?' · 复音':' · 单声部'))
  $('left').value=0;$('right').value=$('seek').max=audio.duration
  updateAnchor();resetTracks();index=0;seek(0);render();updateDiagnosis()
  $('draftBanner').hidden=true
  msg('已恢复上次本地草稿。')
}
$('discardDraft').onclick=()=>deleteDraft()
function exportCurrentWav(){
  if(!buffer)return
  const bytes=encodeWav(buffer.getChannelData(0),buffer.sampleRate)
  const base=(!$('track').hidden&&$('track').value?$('track').value:sourceName||'Orca').replace(/[\\/:*?"<>|]+/g,'_').slice(0,60)
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}))
  a.download=base+'.wav';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('wav').onclick=exportCurrentWav
$('confirmCancel').onclick=()=>{pendingProceed=null;$('confirmDialog').close()}
$('confirmExportWav').onclick=exportCurrentWav
$('confirmOk').onclick=()=>{const fn=pendingProceed;pendingProceed=null;$('confirmDialog').close();fn?.()}
$('confirmDialog').oncancel=()=>{pendingProceed=null}
function guardReplace(actionLabel,proceed){
  if(!needsReplaceConfirm())return proceed()
  pendingProceed=proceed
  $('confirmText').textContent='当前已有「'+sourceName+'」（'+buffer.duration.toFixed(1)+' 秒'+(hasManualEdits?'，含手动校对':'')+'），'+actionLabel+'将替换当前内容。确定继续吗？'
  $('confirmDialog').showModal()
}
window.addEventListener('beforeunload',e=>{if(mic||needsReplaceConfirm()){e.preventDefault();e.returnValue=''}})
function updateDiagnosis(hide=false){
  const banner=$('diagnoseBanner')
  if(hide||!buffer){banner.hidden=true;$('diagPoly').hidden=true;$('diagSplit').hidden=true;return}
  const diag=analyzeInput(buffer.getChannelData(0),buffer.sampleRate,notes,multi)
  const hints=[]
  if(diag.clipping)hints.push('检测到录音削波过载（峰值 ≥ −0.2 dBFS，'+diag.clippedSamples+' 处采样削波），可能导致漏音或误判。')
  if(diag.tooQuiet)hints.push('录音整体音量偏弱，建议靠近麦克风或提高输入增益。')
  if(diag.suggestPoly)hints.push('检测到多音/和弦叠加（单声部覆盖率 '+Math.round(diag.coverage*100)+'%），建议切换复音模式重新识谱。')
  const showSplit=diag.suggestStems&&window.isSecureContext&&buffer.duration>=.5
  if(showSplit)hints.push('检测到多乐器/伴奏混音，也可先「自动分轨并识谱」。')
  if(!hints.length){banner.hidden=true;$('diagPoly').hidden=true;$('diagSplit').hidden=true;return}
  $('diagnoseText').textContent=hints.join(' ')
  $('diagPoly').hidden=!diag.suggestPoly
  $('diagSplit').hidden=!showSplit
  banner.hidden=false
}
$('diagPoly').onclick=()=>{$('multi').checked=true;$('reanalyze').click()}
$('diagSplit').onclick=()=>$('split').click()
function beatLength(seconds) {
  return +(seconds * tempo / 60).toFixed(3)
}
function setPulse(audio, result) {
  const pulse = estimateBeat(audio.getChannelData(0), audio.sampleRate, result)
  tempo = pulse?.bpm ?? 120
  const pattern = pulse && estimateMeter(audio.getChannelData(0), audio.sampleRate, tempo, pulse.offset)
  meter = pattern?.beats ?? 4
  downbeat = pattern?.downbeat ?? pulse?.offset ?? 0
  const stability = analyzeTempoStability(audio.getChannelData(0), audio.sampleRate, result, pulse, downbeat)
  updateAnchor()
  $('meterStatus').textContent = (pattern ? '按重音估算' : '重音不明确 · 暂用 4/4') +
    (stability.hasPickup ? ' · 含弱起（约 ' + stability.pickupBeats + ' 拍）' : '')
  $('tempo').value = tempo
  $('beatStatus').textContent = !pulse && result.length >= 4
    ? '自由节奏或变速明显 · 暂用 120 BPM'
    : !pulse ? '节拍不明确 · 暂用 120 BPM'
    : stability.tempoDrift ? '自动估算 · 检测到变速/自由拍'
    : '自动估算 · 可校正'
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
  if (buffer) { render(); scheduleDraftSave() }
}
$('halfTempo').onclick = () => {
  if (tempo / 2 < 40) return msg('已接近下限（40 BPM）')
  tempo = +(tempo / 2).toFixed(1)
  downbeat %= meter * 60 / tempo
  $('tempo').value = tempo
  updateAnchor()
  $('beatStatus').textContent = '手动校正（÷2）'
  if (buffer) { render(); scheduleDraftSave() }
}
$('doubleTempo').onclick = () => {
  if (tempo * 2 > 240) return msg('已接近上限（240 BPM）')
  tempo = +(tempo * 2).toFixed(1)
  downbeat %= meter * 60 / tempo
  $('tempo').value = tempo
  updateAnchor()
  $('beatStatus').textContent = '手动校正（×2）'
  if (buffer) { render(); scheduleDraftSave() }
}
for (const [id, delta] of [['nudgeLeft', -0.01], ['nudgeRight', 0.01]]) $(id).onclick = () => {
  const barDur = meter * 60 / tempo
  downbeat = ((downbeat + delta) % barDur + barDur) % barDur
  updateAnchor()
  $('meterStatus').textContent = '手动微调'
  if (buffer) { render(); scheduleDraftSave() }
}
$('alignFirst').onclick = () => {
  const shown = visibleNotes()
  if (!shown.length) return msg('当前没有可对齐的音符')
  downbeat = shown[0].start % (meter * 60 / tempo)
  updateAnchor()
  $('meterStatus').textContent = '已对齐首音'
  render()
  scheduleDraftSave()
}
$('minConf').oninput = () => {
  minConfidence = val('minConf')
  $('minConfVal').textContent = Math.round(minConfidence * 100) + '%'
  stop()
  if (buffer) { render(); scheduleDraftSave() }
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
  const grid=$('grid'),score=$('score'),shown=visibleNotes()
  if(!shown.includes(notes[index]))index=shown.length?notes.indexOf(shown[0]):0
  const n=shown.length?notes[index]:null
  grid.replaceChildren();score.replaceChildren()
  const high=Math.max(72,...shown.map(n=>n.pitch))+1,low=Math.min(65,...shown.map(n=>n.pitch))-1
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
  $('reanalyze').disabled = !buffer || !!mic
  $('wav').disabled = !buffer
  $('mergeGlides').disabled = !buffer || multi || notes.length < 2
  const lines=voices(shown)
  let last=0
  shown.forEach((note)=>{
    const i=notes.indexOf(note),{pitch:p,start,end,confidence}=note
    const b=add(grid,'button',label(p),start*192,(high-p+1)*28+3)
    b.style.width=(end-start)*192+'px'
    b.title=describe(note)+' · '+label(p)+' · '+Math.round(confidence*100)+'%'
    b.className=i===index?'chosen':(multi||confidence<.9)?'weak':''
    if(!multi&&start-last>.025){ const rest=add(score,'button','0');rest.disabled=true;add(rest,'small',beatLength(start-last)+' 拍') }
    const oct=Math.floor(p/12)-5
    const number='1 ♯1 2 ♯2 3 4 ♯4 5 ♯5 6 ♯6 7'.split(' ')[p%12]
    const s=add(score,'button',number+(oct>0?'̇':'̣').repeat(Math.abs(oct)))
    add(s,'small',beatLength(end-start)+' 拍')
    add(s,'small',describe(note))
    if(multi)add(s,'small','声部 '+(lines.findIndex(l=>l.includes(note))+1)+' · '+start.toFixed(2)+'s')
    if(i===index)s.className='active'
    b.onclick=s.onclick=()=>{
      stop();index=i;seek(start);render()
      document.querySelector('.chosen')?.scrollIntoView({block:'nearest',inline:'nearest'})
      score.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'})
    }
    last=end
  })
  add(grid,'div','',0,0).id='cursor';seek(val('seek'))
  $('stats').textContent=minConfidence>0
    ? shown.length+' / '+notes.length+' 个音符（过滤 <'+Math.round(minConfidence*100)+'%）'
    : notes.length+' 个音符 · '+notes.filter(n=>multi||n.confidence<.9).length+' 个待复核'
  $('patch').textContent=n?'当前音 · '+describe(n):''
  $('selected').textContent=n?label(n.pitch)+' · '+(n.edited?'已修改，原始 ':'')+Math.round(n.confidence*100)+'%':'无稳定音符'
  for(const key of ['pitch','start','end'])$(key).value=n?+n[key].toFixed(4):''
  $('beats').value=n?beatLength(n.end-n.start):''
  for(const key of ['beats','mid','xml','apply','remove','synth'])$(key).disabled=!n
}
function restore(){
  stop();notes=structuredClone(raw);hasManualEdits=false;minConfidence=0
  $('minConf').value=0;$('minConfVal').textContent='0%'
  index=0;seek(0);render();msg('')
}
async function loadPCM(samples,rate,origin,name='项目音频',usePoly=false,kind='external'){
  if(!['user-file','own-recording'].includes(origin)||!(samples instanceof Float32Array)||!samples.length||!(rate>=8000&&rate<=96000)||samples.length>60*rate)throw Error('请提供 60 秒内的本地录音或文件（8–96 kHz）')
  cancelMic()
  cancelSplit()
  const id=++generation
  $('reanalyze').disabled=true
  stop();msg('正在本地分析…')
  const audio=ctx.createBuffer(1,samples.length,rate)
  audio.copyToChannel(samples,0)
  await new Promise(r=>setTimeout(r,40))
  if(id!==generation)return
  let result
  if(usePoly){
    try{
      result=await poly(audio,p=>{if(id===generation)msg('本地复音分析 '+p+'%')})
    }catch(e){console.error(e);$('reanalyze').disabled=!buffer||!!mic;throw Error('复音分析失败，请使用本地 HTTP 服务或切换单声部')}
  }else result=detect(audio.getChannelData(0),rate)
  if(id!==generation)return
  stop();multi=usePoly;raw=result;buffer=audio;sourceName=name;sourceKind=kind;hasManualEdits=false
  cancelSplit()
  setPulse(audio, result)
  resetTracks()
  $('title').textContent=name+(multi?' · 复音':' · 单声部')
  $('left').value=0;$('right').value=$('seek').max=audio.duration
  $('draftBanner').hidden=true
  restore()
  updateDiagnosis()
  if(sourceKind==='mic'||sourceKind==='file')await saveDraftNow()
}
function stopMicTracks(session){
  session.releaseMeter?.()
  session.releaseMeter = null
  clearTimeout(session.timer)
  session.mixSrc1?.disconnect();session.mixSrc2?.disconnect()
  session.mixGain1?.disconnect();session.mixGain2?.disconnect()
  session.mixSrc1=session.mixSrc2=session.mixGain1=session.mixGain2=null
  session.stream?.getTracks().forEach(track=>track.stop())
  session.secondaryStream?.getTracks().forEach(track=>track.stop())
  session.mixDest?.stream?.getTracks().forEach(track=>track.stop())
  session.mixDest=null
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
  $('reanalyze').disabled=!buffer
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
async function refreshDevices(){
  if(!navigator.mediaDevices?.enumerateDevices)return
  try{
    const list=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput')
    const primary=$('micPrimary'),secondary=$('micSecondary')
    const keep1=primary.value,keep2=secondary.value
    primary.replaceChildren(new Option('系统默认麦克风',''))
    secondary.replaceChildren(new Option('关闭（单设备）',''))
    list.forEach((d,i)=>{
      const label=d.label||'麦克风 '+(i+1)
      primary.add(new Option(label,d.deviceId))
      secondary.add(new Option(label,d.deviceId))
    })
    if([...primary.options].some(o=>o.value===keep1))primary.value=keep1
    if([...secondary.options].some(o=>o.value===keep2))secondary.value=keep2
    syncSecondaryUI()
  }catch{}
}
function syncSecondaryUI(){
  const sel=$('micSecondary'),active=!!sel.value
  $('secondaryMeterRow').hidden=!active
  $('mixSecondWrap').hidden=!active
  $('secondaryLabel').textContent=active?'第二路 · '+(sel.selectedOptions[0]?.textContent||'第二路'):'第二路'
}
$('micSecondary').onchange=syncSecondaryUI
$('refreshMics').onclick=refreshDevices
navigator.mediaDevices?.addEventListener?.('devicechange',refreshDevices)
async function startMic(){
  if(!window.isSecureContext){
    msg('局域网录音需要通过浏览器信任的 HTTPS 地址打开工作台。')
    return
  }
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
    msg('当前浏览器无法录制麦克风，请使用支持录音的浏览器打开本地工作台。')
    return
  }
  const usePoly=$('multi').checked,limit=60
  const primaryId=$('micPrimary').value,secondaryId=$('micSecondary').value
  const session={chunks:[]}
  mic=session
  cancelSplit()
  ++generation
  stop()
  $('multi').disabled=true
  $('reanalyze').disabled=true
  $('mic').disabled=true
  msg('请允许访问麦克风…')
  try{
    await ctx.resume()
    if(mic!==session)return
    session.stream=await navigator.mediaDevices.getUserMedia({
      audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false,...(primaryId?{deviceId:{exact:primaryId}}:{})}
    })
    if(mic!==session){stopMicTracks(session);return}
    await refreshDevices()
    if(mic!==session){stopMicTracks(session);return}
    $('secondaryHint').textContent=''
    if(secondaryId&&secondaryId!==primaryId){
      try{
        session.secondaryStream=await navigator.mediaDevices.getUserMedia({
          audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false,deviceId:{exact:secondaryId}}
        })
        if(mic!==session){stopMicTracks(session);return}
      }catch{
        session.secondaryStream=null
        $('secondaryHint').textContent='第二路连接失败，已仅使用主麦克风'
      }
    }
    let recordStream=session.stream
    if(session.secondaryStream&&$('mixSecondary').checked){
      const dest=session.mixDest=ctx.createMediaStreamDestination()
      const s1=session.mixSrc1=ctx.createMediaStreamSource(session.stream)
      const s2=session.mixSrc2=ctx.createMediaStreamSource(session.secondaryStream)
      const g1=session.mixGain1=ctx.createGain()
      const g2=session.mixGain2=ctx.createGain()
      g1.gain.value=g2.gain.value=.7
      s1.connect(g1).connect(dest)
      s2.connect(g2).connect(dest)
      recordStream=dest.stream
    }
    const recorder=session.recorder=new MediaRecorder(recordStream)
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
      const analysis=loadPCM(samples,audio.sampleRate,'own-recording','麦克风录音',usePoly,'mic')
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
$('mic').onclick=()=>mic?finishMic(mic):guardReplace('开始新录音',startMic)
window.addEventListener('pagehide',cancelMic)
window.OrcaScore={loadPCM,getNotes:()=>structuredClone(visibleNotes()),stop:()=>{cancelSplit();cancelMic();stop()}}
$('open').onclick=()=>guardReplace('导入新音频',()=>$('file').click())
$('reanalyze').onclick=()=>{
  if(!buffer||mic)return
  const copy=buffer.getChannelData(0).slice()
  loadPCM(copy,buffer.sampleRate,'own-recording',sourceName,$('multi').checked,sourceKind).catch(e=>msg(e.message))
}
$('file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return
  e.target.value=''
  cancelMic()
  const id=++generation
  try{
    if(f.size>32*1024*1024)throw Error('文件超过 32 MB')
    const a=await ctx.decodeAudioData(await f.arrayBuffer())
    if(id!==generation)return
    const mono=new Float32Array(a.length)
    for(let ch=0;ch<a.numberOfChannels;ch++){
      const data=a.getChannelData(ch)
      for(let i=0;i<a.length;i++)mono[i]+=data[i]/a.numberOfChannels
    }
    await loadPCM(mono,a.sampleRate,'user-file',f.name,$('multi').checked,'file')
  }catch(err){msg(err.name==='EncodingError'?'解码失败，请尝试 WAV':err.message)}
}
$('chord').onclick=()=>guardReplace('载入三和弦示例',()=>{
  $('multi').checked=true
  const x=new Float32Array(35280)
  for(let i=0;i<x.length;i++){
    const t=i/22050
    if(t>.2&&t<1.4)for(const p of [60,64,67])x[i]+=.18*Math.sin(2*Math.PI*440*2**((p-69)/12)*t)
  }
  loadPCM(x,22050,'own-recording','C 大三和弦',true,'demo').catch(e=>msg(e.message))
})
$('demo').onclick=()=>guardReplace('载入音阶练习',()=>{
  $('multi').checked=false
  const x=new Float32Array(48000)
  for(let i=0;i<x.length;i++){
    const t=i%6000/12000
    x[i]=.24*Math.sin(2*Math.PI*261.6256*2**([0,2,4,5,7,9,11,12][Math.floor(i/6000)]/12)*t)*Math.min(1,t*80,Math.max(0,(.44-t)*30))
  }
  loadPCM(x,12000,'own-recording','C 大调 · 音阶练习',false,'demo').catch(e=>msg(e.message))
})
$('apply').onclick=()=>{
  const n=notes[index];if(!n)return
  const pitch=val('pitch'),start=val('start'),end=val('end')
  const overlaps=notes.some(m=>m!==n&&(!multi||m.pitch===pitch)&&start<m.end&&end>m.start)
  if(!(Number.isInteger(pitch)&&pitch>=21&&pitch<=108&&start>=0&&end<=buffer.duration+.00005&&end-start>=.03)||overlaps)return msg('检查音域 21–108、时长 ≥ 30 ms 和边界，复音时同音高不能重叠')
  stop();undoTiming.delete(notes);Object.assign(n,{pitch,start,end:Math.min(end,buffer.duration),edited:true})
  hasManualEdits=true
  notes.sort((a,b)=>a.start-b.start||a.pitch-b.pitch);index=notes.indexOf(n);render();scheduleDraftSave();msg('')
}
$('remove').onclick=()=>{if(notes.length){stop();undoTiming.delete(notes);notes.splice(index,1);index=Math.max(0,index-1);hasManualEdits=true;render();scheduleDraftSave()}}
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
  const shown=visibleNotes()
  const level=Math.min(.24,.75/Math.max(1,voices(shown).length))
  function schedule(){
    if(mode==='original'){
      const s=ctx.createBufferSource();s.buffer=buffer;s.playbackRate.value=rate
      s.connect(output);s.start(epoch,t,b-t);sources.push(s)
    }else if(sampled){
      const frag=shown.filter(n=>n.end>t&&n.start<b).map(n=>({...n,start:(Math.max(t,n.start)-t)/rate,end:(Math.min(b,n.end)-t)/rate}))
      samplePlayer.schedule(performanceEvents(frag),epoch)
    }else for(const n of shown){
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
  const shown=visibleNotes()
  if(!shown.length)return
  const bpm=val('tempo')
  if(!(bpm>=40&&bpm<=240))return msg('速度应为 40–240')
  const a=document.createElement('a')
  const data=id==='mid'?midi(shown,bpm,meter):xml(shown,bpm,meter,downbeat)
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

function monitorInput(session, limit) {
  const source = ctx.createMediaStreamSource(session.stream)
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 2048
  source.connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  const freqBins = new Float32Array(analyser.frequencyBinCount)
  const binWidth = ctx.sampleRate / analyser.fftSize
  const lowEnd = Math.max(1, Math.round(250 / binWidth))
  const midEnd = Math.max(lowEnd + 1, Math.round(2000 / binWidth))
  const highEnd = Math.min(freqBins.length - 1, Math.max(midEnd + 1, Math.round(12000 / binWidth)))
  let source2, analyser2, samples2, held2 = 0
  if (session.secondaryStream) {
    source2 = ctx.createMediaStreamSource(session.secondaryStream)
    analyser2 = ctx.createAnalyser()
    analyser2.fftSize = 2048
    source2.connect(analyser2)
    samples2 = new Float32Array(analyser2.fftSize)
    $('secondaryMeterRow').hidden = false
  }
  const canvas = $('history')
  const graph = canvas.getContext('2d')
  const started = performance.now()
  showTimer(0, limit)
  graph.clearRect(0, 0, canvas.width, canvas.height)
  $('mic').classList.add('recording')
  let held = 0, last = 0
  const percent = db => Math.max(0, Math.min(100, (db + 60) * 100 / 60))
  function setBand(barId, fillId, textId, from, to) {
    let power = 0
    for (let i = from; i <= to; i++) {
      const db = freqBins[i]
      if (Number.isFinite(db)) power += 10 ** (db / 10)
    }
    const bandDb = 10 * Math.log10(Math.max(1e-12, power))
    const pct = percent(bandDb)
    $(barId).setAttribute('aria-valuenow', Math.max(-60, Math.min(0, Math.round(bandDb))))
    $(fillId).style.width = pct + '%'
    $(textId).textContent = (bandDb < -60 ? '<−60' : bandDb.toFixed(0)) + ' dB'
  }
  function update(now) {
    session.frame = requestAnimationFrame(update)
    if (now - last < 45) return
    last = now
    analyser.getFloatTimeDomainData(samples)
    analyser.getFloatFrequencyData(freqBins)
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
    setBand('bandLow', 'bandLowFill', 'bandLowText', 1, lowEnd)
    setBand('bandMid', 'bandMidFill', 'bandMidText', lowEnd + 1, midEnd)
    setBand('bandHigh', 'bandHighFill', 'bandHighText', midEnd + 1, highEnd)
    showTimer((now - started) / 1000, limit)
    graph.drawImage(canvas, -8, 0)
    graph.clearRect(canvas.width - 8, 0, 8, canvas.height)
    graph.fillStyle = peak >= .98 ? '#ff7386' : '#78edca'
    const height = Math.max(1, level * canvas.height / 100)
    graph.fillRect(canvas.width - 8, (canvas.height - height) / 2, 6, height)
    if (analyser2) {
      analyser2.getFloatTimeDomainData(samples2)
      let sum2 = 0, peak2 = 0
      for (const value of samples2) {
        sum2 += value * value
        peak2 = Math.max(peak2, Math.abs(value))
      }
      const db2 = 10 * Math.log10(sum2 / samples2.length)
      const level2 = percent(db2)
      held2 = Math.max(held2 - 1, percent(20 * Math.log10(peak2)))
      $('shade2').style.left = level2 + '%'
      $('peak2').style.left = Math.min(99.5, held2) + '%'
      $('levelBar2').setAttribute('aria-valuenow', Math.max(-60, Math.min(0, Math.round(db2))))
      $('levelText2').textContent = (db2 < -60 ? '< −60' : db2.toFixed(1)) + ' dBFS'
      graph.fillStyle = peak2 >= .98 ? '#ff7386' : '#c2afff'
      const h2 = Math.max(1, level2 * canvas.height / 100)
      graph.fillRect(canvas.width - 5, (canvas.height - h2) / 2, 3, h2)
    }
  }
  session.frame = requestAnimationFrame(update)
  session.releaseMeter = () => {
    showTimer((performance.now() - started) / 1000, limit, true)
    cancelAnimationFrame(session.frame)
    source.disconnect()
    analyser.disconnect()
    source2?.disconnect()
    analyser2?.disconnect()
    $('mic').classList.remove('recording')
    $('inputHint').textContent = '录制已结束 · 上次输入电平'
    $('levelText').textContent = '— dBFS'
    $('levelBar').setAttribute('aria-valuenow', '-60')
    $('shade').style.left = $('peak').style.left = '0%'
    $('levelText2').textContent = '— dBFS'
    $('levelBar2').setAttribute('aria-valuenow', '-60')
    $('shade2').style.left = $('peak2').style.left = '0%'
    for (const [bar, fill, text] of [
      ['bandLow', 'bandLowFill', 'bandLowText'],
      ['bandMid', 'bandMidFill', 'bandMidText'],
      ['bandHigh', 'bandHighFill', 'bandHighText'],
    ]) {
      $(bar).setAttribute('aria-valuenow', '-60')
      $(fill).style.width = '0%'
      $(text).textContent = '—'
    }
  }
}

for (const id of ['meter', 'downbeat']) $(id).onchange = () => {
  meter = Number($('meter').value)
  const anchor = val('downbeat')
  if (Number.isFinite(anchor) && anchor >= 0 && anchor < (buffer?.duration ?? Infinity)) downbeat = anchor
  downbeat %= meter * 60 / tempo
  updateAnchor()
  $('meterStatus').textContent = '手动校正'
  if (buffer) { render(); scheduleDraftSave() }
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
  hasManualEdits = true
  render()
  scheduleDraftSave()
  msg('已对齐起音和音长，可撤销量化。')
}
$('unsnap').onclick = () => {
  if (!undoTiming.has(notes)) return
  stop()
  notes = undoTiming.get(notes)
  render()
  scheduleDraftSave()
  msg('')
}
$('mergeGlides').onclick = () => {
  if (!buffer || multi || notes.length < 2) return
  const { notes: merged, mergedCount } = mergeVocalGlides(notes)
  if (!mergedCount) return msg('未发现明显短滑音。')
  stop()
  undoTiming.set(merged, notes)
  notes = merged
  hasManualEdits = true
  index = Math.min(index, Math.max(0, notes.length - 1))
  render()
  scheduleDraftSave()
  msg('已合并 ' + mergedCount + ' 处人声短滑音，可撤销。')
}
refreshDevices()
loadDraft()
