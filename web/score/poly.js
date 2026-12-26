async function poly(audio,progress,signal){
  const offline=new OfflineAudioContext(1,Math.ceil(audio.duration*22050),22050)
  const source=offline.createBufferSource()
  source.buffer=audio;source.connect(offline.destination);source.start()
  const samples=(await offline.startRendering()).getChannelData(0)
  const worker=new Worker('worker.js')
  let abort
  try{
    return await new Promise((resolve,reject)=>{
      signal?.throwIfAborted()
      abort=()=>reject(signal.reason)
      signal?.addEventListener('abort',abort,{once:true})
      worker.onerror=e=>reject(Error(e.message))
      worker.onmessage=({data})=>{
        if(data.error)reject(Error(data.error))
        else if(data.notes)resolve(data.notes)
        else progress(Math.round(data.progress*100))
      }
      worker.postMessage(samples)
    })
  }finally{
    if(abort)signal?.removeEventListener('abort',abort)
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
