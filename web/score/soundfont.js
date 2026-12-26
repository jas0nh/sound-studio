import { WorkletSynthesizer } from './vendor/spessa.js'

// SoundFont playback remains wholly local; load on demand only.
// Scheduled JS timers are cancelled on stop or navigation, rather than leaving
// future note events queued inside the worklet after stopping.
export async function createSamplePlayer(ctx, output) {
  await ctx.audioWorklet.addModule('./vendor/spessasynth_processor.min.js')
  const synth = new WorkletSynthesizer(ctx)
  let watchdog
  try {
    const response=await fetch('./soundfont/FluidR3_GM.sf2')
    if(!response.ok)throw new Error('FluidR3 GM HTTP '+response.status)
    const data=await response.arrayBuffer()
    if(data.byteLength<100_000_000)throw new Error('Incomplete FluidR3 sound bank')
    const readyTimeout = new Promise((_,reject)=>{watchdog=setTimeout(()=>reject(new Error('FluidR3 initialization timed out')),30000)})
    await Promise.race([(async()=>{await synth.soundBankManager.addSoundBank(data,'fluid-r3');await synth.isReady})(),readyTimeout])
    clearTimeout(watchdog)
    const gain=ctx.createGain()
    gain.gain.value=.65
    synth.connect(gain).connect(output)
    let timers=[]
    function stop(){
      for(const timer of timers)clearTimeout(timer)
      timers=[]
      gain.gain.cancelScheduledValues(ctx.currentTime)
      gain.gain.setValueAtTime(0,ctx.currentTime)
      synth.stopAll(true)
    }
    function schedule(performance,epoch){
      stop()
      gain.gain.setValueAtTime(.65,Math.max(ctx.currentTime,epoch))
      for(const [ch,pc] of performance.channels)synth.programChange(ch,pc)
      const events=performance.events.filter(e=>e[0]>0||e[1]>=128)
      for(const [tick,status,key,velocity] of events){
        const ch=status&15, type=status&240
        const due=epoch+tick/960
        timers.push(setTimeout(()=>{
          if(type===144&&velocity>0)synth.noteOn(ch,key,velocity)
          else if(type===128||type===144)synth.noteOff(ch,key)
        },Math.max(0,(due-ctx.currentTime)*1000)))
      }
    }
    return {schedule,stop}
  }catch(e){clearTimeout(watchdog);synth.destroy();throw e}
}
