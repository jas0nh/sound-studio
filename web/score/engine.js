// YIN uses an 80 ms frame for bass, 40 ms for other voices, and a 10 ms hop.
function detect(samples, rate, bass = false) {
  const stride=Math.max(1,Math.floor(rate/10000)), sr=rate/stride
  const x=new Float32Array(Math.floor(samples.length/stride))
  for(let i=0;i<x.length;i++)
    for(let j=0;j<stride;j++) x[i]+=samples[i*stride+j]/stride
  // 4th-order Butterworth high-pass filter removes DC offset and low-frequency mic rumble.
  const fc=bass?25:65, w0=2*Math.PI*fc/sr, cos=Math.cos(w0), sin=Math.sin(w0)
  for(const q of [.5411961,1.306563]){
    const alpha=sin/(2*q), a0=1+alpha
    const b0=(1+cos)/2/a0, b1=-(1+cos)/a0, b2=b0
    const a1=-2*cos/a0, a2=(1-alpha)/a0
    let x1=0, x2=0, y1=0, y2=0
    for(let i=0;i<x.length;i++){
      const v=x[i], y=b0*v+b1*x1+b2*x2-a1*y1-a2*y2
      x2=x1; x1=v; y2=y1; y1=y; x[i]=y
    }
  }
  const size=Math.floor(sr*(bass ? .04 : .02)), hop=Math.round(sr*.01), d=new Float32Array(size)
  const nFrames=Math.max(0,Math.floor((x.length-size*2)/hop)+1)
  const meanEnergy=new Float32Array(nFrames)
  let peakEnergy=0
  for(let f=0;f<nFrames;f++){
    const i=f*hop
    let energy=0
    for(let k=0;k<size;k++) energy+=x[i+k]**2
    const mean=energy/size
    meanEnergy[f]=mean
    if(mean>peakEnergy) peakEnergy=mean
  }
  const energyGate=Math.max(.000008,Math.min(.000025,peakEnergy*.0008))
  const audibleGate=Math.max(.000003,energyGate*.36)
  const minLag=Math.max(2,Math.floor(sr/1400))
  const midi=new Float32Array(nFrames).fill(NaN)
  const conf=new Float32Array(nFrames)
  const rms=new Float32Array(nFrames)
  for(let f=0;f<nFrames;f++){
    rms[f]=Math.sqrt(meanEnergy[f])
    if(meanEnergy[f]<energyGate) continue
    const i=f*hop
    let sum=0, lag=0, bestLag=0, bestD=.34
    for(let t=1;t<size;t++){
      let diff=0
      for(let k=0;k<size;k++) diff+=(x[i+k]-x[i+k+t])**2
      sum+=diff
      d[t]=sum?diff*t/sum:1
      if(t-1>=minLag&&d[t-1]<=d[t]&&d[t-1]<bestD&&(t-1===minLag||d[t-1]<=d[t-2])){
        bestD=d[t-1]; bestLag=t-1
      }
      if(t-1>=minLag&&d[t-1]<.22&&d[t]>=d[t-1]){lag=t-1;break}
    }
    if(!lag&&bestLag) lag=bestLag
    if(!lag) continue
    const a=d[lag-1], b=d[lag], c=d[lag+1]
    const freq=sr/(lag+.5*(a-c)/(a-2*b+c||1))
    if(freq<(bass?28:65)||freq>1350) continue
    midi[f]=69+12*Math.log2(freq/440)
    conf[f]=Math.max(0,1-b)
  }
  // Fill 1–2 frame unvoiced gaps when neighbouring pitches match and energy holds.
  for(let f=1;f<nFrames-1;f++){
    if(Number.isFinite(midi[f])||!Number.isFinite(midi[f-1])) continue
    let g=f
    while(g<nFrames&&!Number.isFinite(midi[g])) g++
    const gap=g-f
    if(gap<=2&&g<nFrames&&Number.isFinite(midi[g])&&Math.abs(midi[f-1]-midi[g])<=.7){
      let keep=true
      for(let k=f;k<g;k++) if(meanEnergy[k]<audibleGate){keep=false;break}
      if(keep){
        for(let k=f;k<g;k++){
          const w=(k-(f-1))/(gap+1)
          midi[k]=midi[f-1]+(midi[g]-midi[f-1])*w
          conf[k]=Math.min(conf[f-1],conf[g])*.85
        }
      }
    }
    f=g
  }
  // 5-frame median filter removes 1–2 frame octave jumps without shifting edges.
  const smooth=new Float32Array(nFrames).fill(NaN)
  const win=[]
  for(let f=0;f<nFrames;f++){
    if(!Number.isFinite(midi[f])) continue
    win.length=0
    for(let k=Math.max(0,f-2);k<=Math.min(nFrames-1,f+2);k++){
      if(Number.isFinite(midi[k])) win.push(midi[k])
    }
    if(win.length>=3){
      win.sort((a,b)=>a-b)
      smooth[f]=win[win.length>>1]
    }else smooth[f]=midi[f]
  }
  const notes=[]
  let run
  function flush(){
    if(run && run.count>=3){
      notes.push({start:run.start,end:run.end,pitch:run.pitch,count:run.count,confidence:run.confidence/run.count,split:run.split})
    }
    run=null
  }
  const splitFloor=Math.sqrt(energyGate)*3
  for(let f=0;f<nFrames;f++){
    if(!Number.isFinite(smooth[f])){flush();continue}
    const start=(f*hop+size/2)/sr
    const pitch=run&&Math.abs(smooth[f]-run.pitch)<=.6?run.pitch:Math.round(smooth[f])
    if(run?.pitch===pitch){
      if(run.count>=6&&run.valleyRms<run.peakRms*.45&&rms[f]>run.valleyRms*1.85&&rms[f]>rms[f-1]*1.25&&rms[f]>splitFloor){
        const avgConf=run.confidence/run.count
        const splitEnd=Math.max(run.start+hop/sr,(run.valleyFrame*hop+size/2)/sr)
        const prevCount=Math.max(1,run.valleyFrame-run.startFrame+1)
        run.end=splitEnd
        run.count=prevCount
        run.confidence=avgConf*prevCount
        flush()
        run={start,end:start+hop/sr,pitch,count:1,confidence:conf[f],startFrame:f,peakRms:rms[f],valleyRms:rms[f],valleyFrame:f,split:true}
        continue
      }
      if(rms[f]>=run.peakRms){
        run.peakRms=rms[f]; run.valleyRms=rms[f]; run.valleyFrame=f
      }else if(rms[f]<run.valleyRms){
        run.valleyRms=rms[f]; run.valleyFrame=f
      }
      run.count++
      run.end=start+hop/sr
      run.confidence+=conf[f]
    }else{
      flush()
      run={start,end:start+hop/sr,pitch,count:1,confidence:conf[f],startFrame:f,peakRms:rms[f],valleyRms:rms[f],valleyFrame:f,split:false}
    }
  }
  flush()
  // Bridge a brief pitch dropout only if the signal stays audible.
  const joined = []
  for (const note of notes) {
    const prev = joined.at(-1)
    if (prev?.pitch === note.pitch && !note.split && note.start - prev.end <= .06 &&
        audible(x, sr, prev.end, note.start, audibleGate)) {
      prev.confidence = (prev.confidence * prev.count + note.confidence * note.count) / (prev.count + note.count)
      prev.count += note.count
      prev.end = note.end
    } else joined.push(note)
  }
  const stable = []
  for (const note of joined) {
    if (note.count < 4) continue
    const prev = stable.at(-1)
    if (prev?.pitch === note.pitch && !note.split && note.start - prev.end <= .06 &&
        audible(x, sr, prev.end, note.start, audibleGate)) {
      prev.confidence = (prev.confidence * prev.count + note.confidence * note.count) / (prev.count + note.count)
      prev.count += note.count
      prev.end = note.end
    } else stable.push(note)
  }
  // Recover attacks and releases omitted by the pitch window, respecting rests and onset splits.
  for (const [i, note] of stable.entries()) {
    const left = i ? stable[i - 1].end : 0
    const right = stable[i + 1]?.start ?? samples.length / rate
    const attack = Math.max(left, note.start - (bass ? .04 : .02))
    const release = Math.min(right, note.end + (bass ? .06 : .03))
    if (!note.split) {
      while (note.start - .005 >= attack && audible(x, sr, note.start - .005, note.start, audibleGate)) note.start -= .005
    }
    if (!stable[i + 1]?.split) {
      while (note.end + .005 <= release && audible(x, sr, note.end, note.end + .005, audibleGate)) note.end += .005
    }
  }
  return stable.map(({ start, end, pitch, count, confidence }) => ({ start, end, pitch, count, confidence }))
}

function audible(samples, rate, start, end, gate = .000009) {
  const step = Math.round(rate * .005)
  const last = Math.min(samples.length, Math.round(end * rate))
  for (let i = Math.round(start * rate); i < last; i += step) {
    let energy = 0
    const limit = Math.min(i + step, last)
    for (let j = i; j < limit; j++) energy += samples[j] ** 2
    if (energy < (limit - i) * gate) return false
  }
  return true
}

// Vote for a steady pulse from energy attacks and separately detected note starts.
function estimateBeat(samples, rate, notes) {
  const hop = Math.round(rate * .005)
  const attacks = []
  let previous = 0, peak = 0
  for (let i = 0; i + hop <= samples.length; i += hop) {
    let energy = 0
    for (let j = i; j < i + hop; j++) energy += samples[j] ** 2
    const level = Math.sqrt(energy / hop)
    const strength = level - previous
    if (strength > .006 && level > previous * 1.35) {
      attacks.push({ time: i / rate, strength })
      peak = Math.max(peak, strength)
    }
    previous = level
  }
  const times = []
  for (const attack of attacks) {
    if (attack.strength < peak * .12) continue
    if (!times.length || attack.time - times.at(-1) > .08) times.push(attack.time)
  }
  if (times.length < 4) {
    times.length = 0
    for (const note of notes) {
      if (!times.length || note.start - times.at(-1) > .08) times.push(note.start)
    }
  }
  if (times.length < 4) return null
  const intervals = []
  for (let i = 0; i < times.length; i++) {
    for (let j = i + 1; j < Math.min(i + 9, times.length); j++) {
      intervals.push(times[j] - times[i])
    }
  }
  let best = 0, bpm
  for (let candidate = 50; candidate <= 210; candidate++) {
    const period = 60 / candidate
    let score = 0
    for (const interval of intervals) {
      const beats = Math.max(1, Math.round(interval / period))
      const distance = Math.abs(interval - beats * period)
      score += Math.max(0, 1 - distance / .055) / beats
    }
    if (score > best) { best = score; bpm = candidate }
  }
  if (best < .62 * (times.length - 1)) return null
  const period = 60 / bpm
  let cos = 0, sin = 0
  for (const time of times) {
    const angle = 2 * Math.PI * time / period
    cos += Math.cos(angle)
    sin += Math.sin(angle)
  }
  if (Math.hypot(cos, sin) < times.length * .35) return null
  const phase = Math.atan2(sin, cos) / (2 * Math.PI) * period
  return { bpm, offset: Math.abs(phase) < .012 ? 0 : (phase + period) % period }
}
const names='C C# D D# E F F# G G# A A# B'.split(' ')
const label=p=>names[p%12]+(Math.floor(p/12)-1)
function midi(notes,bpm,meter=4){
  const bytes=[],tempo=Math.round(60000000/bpm)
  function delta(n){
    const v=[n&127]
    while(n>>=7)v.unshift(128|(n&127))
    bytes.push(...v)
  }
  bytes.push(0,255,81,3,tempo>>16,tempo>>8&255,tempo&255)
  bytes.push(0,255,88,4,meter,2,24,8)
  let last=0
  const {channels,events}=performanceEvents(notes,bpm)
  for(const [channel,program] of channels)bytes.push(0,192+channel,program)
  events.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  for(const [tick,status,pitch,velocity] of events){
    delta(tick-last);bytes.push(status,pitch,velocity);last=tick
  }
  bytes.push(0,255,47,0)
  const len=bytes.length
  return new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,len>>>24,len>>>16,len>>>8,len,...bytes])
}
// Split sustained notes at measure boundaries and retain their sounding duration.
function xml(notes, bpm, meter = 4, downbeat = 0) {
  const tick = time => Math.round(time * bpm * 8)
  const pickup = tick(downbeat) % (meter * 480)
  const lines = voices(notes)
  const end = Math.max(...notes.map(n => tick(n.end)))
  let out = '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Orca</part-name></score-part></part-list><part id="P1">'
  let number = pickup ? 0 : 1
  for (let left = 0; left < end; number++) {
    const right = left + (number === 0 ? pickup : meter * 480)
    out += '<measure number="' + number + '"' + (number ? '' : ' implicit="yes"') + '>'
    if (!left) out += '<attributes><divisions>480</divisions><time><beats>' + meter + '</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><sound tempo="' + bpm + '"/>'
    for (const [v, line] of lines.entries()) {
      if (v) out += '<backup><duration>' + (right-left) + '</duration></backup>'
      let cursor = left
      const voice = '<voice>' + (v+1) + '</voice>'
      function rest(until) {
        if (until > cursor) out += '<note><rest/><duration>' + (until-cursor) + '</duration>' + voice + '</note>'
      }
      for (const note of line) {
        const start = tick(note.start), stop = tick(note.end)
        if (start >= right || stop <= left || start >= stop) continue
        const on = Math.max(left, start), off = Math.min(right, stop)
        rest(on)
        const pitch = label(note.pitch)
        out += '<note><pitch><step>' + pitch[0] + '</step>' + (pitch.includes('#') ? '<alter>1</alter>' : '') + '<octave>' + (Math.floor(note.pitch/12)-1) + '</octave></pitch><duration>' + (off-on) + '</duration>'
        if (start < left) out += '<tie type="stop"/>'
        if (stop > right) out += '<tie type="start"/>'
        out += voice + '</note>'
        cursor = off
      }
      rest(right)
    }
    out += '</measure>'
    left = right
  }
  return out + '</part></score-partwise>'
}

// Compare repeated accents across complete cycles, leaving ambiguous clips unclassified.
function estimateMeter(samples, rate, bpm, offset) {
  const period = 60 / bpm
  const strengths = []
  for (let t = offset; t + .05 <= samples.length / rate; t += period) {
    const first = Math.max(0, Math.round((t - .025) * rate))
    const last = Math.min(samples.length, Math.round((t + .12) * rate))
    let energy = 0
    for (let i = first; i < last; i++) energy += samples[i] ** 2
    strengths.push(Math.sqrt(energy / (last - first)))
  }
  const candidates = []
  for (const beats of [3, 4]) {
    if (strengths.length < beats * 2) continue
    const means = Array.from({length: beats}, (_, phase) => {
      const group = strengths.filter((_, i) => i % beats === phase)
      return group.reduce((sum, value) => sum + value, 0) / group.length
    })
    const sorted = [...means].sort((a, b) => b - a)
    const phase = means.indexOf(sorted[0])
    const contrast = (sorted[0] - sorted[1]) / Math.max(.01, sorted[0])
    const accents = strengths.filter((_, i) => i % beats === phase)
    const consistent = accents.filter(x => x > sorted[1] * 1.1).length / accents.length
    if (consistent >= .66) candidates.push({ beats, phase, contrast })
  }
  candidates.sort((a, b) => b.contrast - a.contrast)
  const best = candidates[0]
  if (!best || best.contrast < .16 || best.contrast - (candidates[1]?.contrast || 0) < .08) return null
  return { beats: best.beats, downbeat: offset + best.phase * period }
}

function quantizeNotes(notes, step, anchor, duration, polyphonic) {
  const snap = t => anchor + Math.round((t - anchor) / step) * step
  const result = structuredClone(notes)
  const previous = new Map()
  for (const note of result) {
    const lane = polyphonic ? note.pitch : 0
    const prev = previous.get(lane)
    const start = Math.max(0, snap(note.start))
    const end = Math.min(duration, Math.max(snap(note.end), start + step))
    // Preserve fast runs that cannot fit this grid without losing a note.
    if (end - start < .02999 || (prev && prev.end > start + 1e-6)) return null
    Object.assign(note, { start, end, edited: true })
    previous.set(lane, note)
  }
  return result
}

function encodeWav(samples, rate) {
  const dataSize = samples.length * 2
  const out = new Uint8Array(44 + dataSize)
  const view = new DataView(out.buffer)
  const text = (offset, str) => { for (let i = 0; i < str.length; i++) out[offset + i] = str.charCodeAt(i) }
  text(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, dataSize, true)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true)
  }
  return out
}

function analyzeInput(samples, rate, notes, multi = false) {
  let peak = 0, clippedSamples = 0
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i])
    if (a > peak) peak = a
    if (a >= .98) clippedSamples++
  }
  const clipping = peak >= .98 && clippedSamples >= Math.max(8, samples.length * .0002)
  const frameSize = Math.max(1, Math.round(rate * .02))
  const frameCount = Math.floor(samples.length / frameSize)
  const frameRms = new Float32Array(frameCount)
  let peakRms = 0
  for (let f = 0; f < frameCount; f++) {
    let sum = 0
    const start = f * frameSize
    for (let i = start; i < start + frameSize; i++) sum += samples[i] * samples[i]
    const rms = Math.sqrt(sum / frameSize)
    frameRms[f] = rms
    if (rms > peakRms) peakRms = rms
  }
  const activeFloor = Math.max(.012, peakRms * .12)
  const activeIndices = []
  let activeDur = 0, coveredDur = 0
  for (let f = 0; f < frameCount; f++) {
    if (frameRms[f] < activeFloor) continue
    activeIndices.push(f)
    const t0 = f * frameSize / rate, t1 = t0 + frameSize / rate
    activeDur += frameSize / rate
    if (notes.some(n => n.end > t0 && n.start < t1)) coveredDur += frameSize / rate
  }
  const coverage = activeDur ? coveredDur / activeDur : 1
  const tooQuiet = peak < .02 && activeDur > .2
  // Downsample for Goertzel chroma estimation and rough spectral spread.
  const stride = Math.max(1, Math.floor(rate / 11025)), sr = rate / stride
  const x = new Float32Array(Math.floor(samples.length / stride))
  for (let i = 0; i < x.length; i++) {
    let acc = 0
    for (let j = 0; j < stride; j++) acc += samples[i * stride + j]
    x[i] = acc / stride
  }
  const aLow = 1 - Math.exp(-2 * Math.PI * 200 / sr)
  const aHigh = 1 - Math.exp(-2 * Math.PI * 1500 / sr)
  let lpLow = 0, lpHigh = 0, eLow = 0, eHigh = 0, eTot = 0
  for (let i = 0; i < x.length; i++) {
    const v = x[i]
    lpLow += aLow * (v - lpLow)
    lpHigh += aHigh * (v - lpHigh)
    eLow += lpLow * lpLow
    eHigh += (v - lpHigh) * (v - lpHigh)
    eTot += v * v
  }
  const lowPct = eTot ? eLow / eTot : 0
  const highPct = eTot ? eHigh / eTot : 0
  const win = Math.max(64, Math.round(sr * .092))
  const hann = new Float32Array(win)
  for (let n = 0; n < win; n++) hann[n] = .5 * (1 - Math.cos(2 * Math.PI * n / (win - 1)))
  const coeffs = Array.from({ length: 36 }, (_, idx) => {
    const freq = 440 * 2 ** ((48 + idx - 69) / 12)
    return 2 * Math.cos(2 * Math.PI * freq / sr)
  })
  const eligible = activeIndices.filter(f => {
    const start = Math.floor((f * frameSize / rate) * sr)
    return start + win <= x.length
  })
  const sampleLimit = Math.min(48, eligible.length)
  const chroma = new Float32Array(12)
  let chordFrames = 0
  for (let s = 0; s < sampleLimit; s++) {
    const f = eligible[Math.floor(s * eligible.length / sampleLimit)]
    const start = Math.floor((f * frameSize / rate) * sr)
    chroma.fill(0)
    for (let k = 0; k < coeffs.length; k++) {
      const c = coeffs[k]
      let s1 = 0, s2 = 0
      for (let n = 0; n < win; n++) {
        const s0 = x[start + n] * hann[n] + c * s1 - s2
        s2 = s1; s1 = s0
      }
      chroma[(48 + k) % 12] += Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2)
    }
    let maxIdx = 0, maxChroma = 0
    for (let c = 0; c < 12; c++) if (chroma[c] > maxChroma) { maxChroma = chroma[c]; maxIdx = c }
    if (maxChroma <= 0) continue
    let extra = 0
    const fifth = (maxIdx + 7) % 12
    for (let c = 0; c < 12; c++) {
      const dist = Math.min((c - maxIdx + 12) % 12, (maxIdx - c + 12) % 12)
      if (dist < 2) continue
      if (chroma[c] < chroma[(c + 1) % 12] || chroma[c] < chroma[(c + 11) % 12]) continue
      const threshold = (c === fifth ? .55 : .36) * maxChroma
      if (chroma[c] >= threshold) extra++
    }
    if (extra >= 2) chordFrames++
  }
  const chordRatio = sampleLimit ? chordFrames / sampleLimit : 0
  const suggestPoly = !multi && activeDur >= .6 && (chordRatio >= .28 || (coverage < .58 && chordRatio >= .15))
  const suggestStems = activeDur >= 2.0 && (chordRatio >= .35 || (multi && notes.length >= 12 && lowPct >= .08 && highPct >= .08))
  return { peak, clipping, clippedSamples, tooQuiet, activeDur, coveredDur, coverage, chordRatio, suggestPoly, suggestStems }
}

function analyzeTempoStability(samples, rate, notes, pulse, downbeat = 0) {
  const bpm = pulse?.bpm ?? 120
  const hasPickup = downbeat > .05 && notes.some(n => n.start < downbeat - .04)
  const pickupBeats = hasPickup ? +(downbeat * bpm / 60).toFixed(2) : 0
  const hop = Math.max(1, Math.round(rate * .005))
  const attacks = []
  let previous = 0, peak = 0
  for (let i = 0; i + hop <= samples.length; i += hop) {
    let energy = 0
    for (let j = i; j < i + hop; j++) energy += samples[j] ** 2
    const level = Math.sqrt(energy / hop)
    const strength = level - previous
    if (strength > .006 && level > previous * 1.35) {
      attacks.push({ time: i / rate, strength })
      peak = Math.max(peak, strength)
    }
    previous = level
  }
  const times = []
  for (const attack of attacks) {
    if (attack.strength < peak * .12) continue
    if (!times.length || attack.time - times.at(-1) > .08) times.push(attack.time)
  }
  if (times.length < 4) {
    times.length = 0
    for (const note of notes) {
      if (!times.length || note.start - times.at(-1) > .08) times.push(note.start)
    }
  }
  if (!pulse) return { hasPickup, pickupBeats, tempoDrift: times.length >= 4 }
  const half = 30 / pulse.bpm
  const errors = times.map(t => {
    const pos = Math.abs(t - pulse.offset) % half
    return Math.min(pos, half - pos) / half
  }).sort((a, b) => a - b)
  const medianErr = errors.length ? errors[errors.length >> 1] : 0
  let splitDrift = false
  if (times.length >= 8) {
    const bestBpm = list => {
      const intervals = []
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < Math.min(i + 9, list.length); j++) intervals.push(list[j] - list[i])
      }
      let best = 0, pick = pulse.bpm
      for (let cand = 50; cand <= 210; cand++) {
        const period = 60 / cand
        let score = 0
        for (const interval of intervals) {
          const beats = Math.max(1, Math.round(interval / period))
          score += Math.max(0, 1 - Math.abs(interval - beats * period) / .055) / beats
        }
        if (score > best) { best = score; pick = cand }
      }
      return pick
    }
    const mid = Math.floor(times.length / 2)
    const bpm1 = bestBpm(times.slice(0, mid))
    const bpm2 = bestBpm(times.slice(mid))
    splitDrift = Math.abs(bpm1 - bpm2) / pulse.bpm > .08
  }
  return { hasPickup, pickupBeats, tempoDrift: medianErr > .2 || splitDrift }
}

function mergeVocalGlides(notes, { maxGlideDuration = .095, maxGap = .03, maxStep = 2 } = {}) {
  const list = structuredClone(notes)
  let mergedCount = 0
  // Pass 1 (right-to-left): absorb short leading scoops into the following sustained note.
  for (let i = list.length - 2; i >= 0; i--) {
    const curr = list[i], next = list[i + 1]
    const currDur = curr.end - curr.start, nextDur = next.end - next.start
    const step = Math.abs(next.pitch - curr.pitch)
    if (currDur <= maxGlideDuration && next.start - curr.end <= maxGap &&
        step >= 1 && step <= maxStep && nextDur >= Math.max(.14, currDur * 2.2)) {
      next.start = curr.start
      next.edited = true
      list.splice(i, 1)
      mergedCount++
    }
  }
  // Pass 2 (left-to-right): absorb short trailing fall-offs into the preceding sustained note.
  for (let i = 1; i < list.length; i++) {
    const prev = list[i - 1], curr = list[i]
    const prevDur = prev.end - prev.start, currDur = curr.end - curr.start
    const step = Math.abs(curr.pitch - prev.pitch)
    if (currDur <= maxGlideDuration && curr.start - prev.end <= maxGap &&
        step >= 1 && step <= maxStep && prevDur >= Math.max(.14, currDur * 2.2)) {
      prev.end = curr.end
      prev.edited = true
      list.splice(i, 1)
      i--
      mergedCount++
    }
  }
  return { notes: list, mergedCount }
}
