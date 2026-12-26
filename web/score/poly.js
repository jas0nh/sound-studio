async function poly(audio,progress,signal,options={}){
  const rate=22050
  const offline=new OfflineAudioContext(1,Math.ceil(audio.duration*rate),rate)
  const source=offline.createBufferSource()
  source.buffer=audio;source.connect(offline.destination);source.start()
  const rendered=(await offline.startRendering()).getChannelData(0)
  // Gently peak-normalize quiet clips without boosting silence or noise floor.
  let peak=0
  for(let i=0;i<rendered.length;i++){const a=Math.abs(rendered[i]);if(a>peak)peak=a}
  const samples=peak>.005&&peak<.5?rendered.map(v=>v*(.85/peak)):rendered
  const worker=new Worker('worker.js')
  function runChunk(chunk,onProgress){
    return new Promise((resolve,reject)=>{
      signal?.throwIfAborted()
      const abort=()=>reject(signal.reason)
      signal?.addEventListener('abort',abort,{once:true})
      const cleanup=()=>{if(abort)signal?.removeEventListener('abort',abort)}
      worker.onerror=e=>{cleanup();reject(Error(e.message))}
      worker.onmessage=({data})=>{
        if(data.error){cleanup();reject(Error(data.error))}
        else if(data.notes){cleanup();resolve(data.notes)}
        else onProgress(data.progress)
      }
      worker.postMessage({samples:chunk,...options})
    })
  }
  try{
    if(audio.duration<=10){
      return await runChunk(samples,p=>progress(Math.round(p*100)))
    }
    const step=8*rate, pad=rate, chunks=Math.ceil(samples.length/step)
    const collected=[]
    for(let index=0;index<chunks;index++){
      signal?.throwIfAborted()
      const offset=index*step
      const first=Math.max(0,offset-pad)
      const last=Math.min(samples.length,offset+step+pad)
      const chunk=samples.slice(first,last)
      const found=await runChunk(chunk,p=>{
        progress(Math.round(((index+p)/chunks)*100))
      })
      const minStart=offset/rate, maxStart=Math.min(audio.duration,(offset+step)/rate)
      for(const note of found){
        const start=note.start+first/rate
        if(start<minStart||start>=maxStart)continue
        collected.push({...note,start,end:Math.min(audio.duration,note.end+first/rate)})
      }
    }
    collected.sort((a,b)=>a.start-b.start||a.pitch-b.pitch)
    const merged=[]
    for(const note of collected){
      const prev=merged.findLast(n=>n.pitch===note.pitch)
      if(prev&&note.start<prev.end){
        prev.end=Math.max(prev.end,note.end)
        prev.confidence=Math.max(prev.confidence,note.confidence)
      }else merged.push(note)
    }
    return merged
  }finally{
    worker.terminate()
  }
}
function voices(notes){
  const lines=[]
  for(const n of notes){
    let line=lines.find(l=>l.at(-1).end<=n.start)
    if(!line){line=[];lines.push(line)}
    line.push(n)
  }
  return lines
}
