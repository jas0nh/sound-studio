// YIN uses an 80 ms frame for bass, 40 ms for other voices, and a 10 ms hop.
function detect(samples, rate, bass = false) {
  const stride=Math.max(1,Math.floor(rate/10000)), sr=rate/stride
  const x=new Float32Array(Math.floor(samples.length/stride))
  for(let i=0;i<x.length;i++)
    for(let j=0;j<stride;j++) x[i]+=samples[i*stride+j]/stride
  const size=Math.floor(sr*(bass ? .04 : .02)), hop=Math.round(sr*.01), d=new Float32Array(size)
  const notes=[]
  let run
  function flush(){
    if(run && run.count>=3) {
      run.confidence/=run.count
      notes.push(run)
    }
    run=null
  }
  for(let i=0;i+size*2<=x.length;i+=hop){
    let energy=0,sum=0,lag=0
    for(let k=0;k<size;k++) energy+=x[i+k]**2
    if(energy/size<.000025){flush();continue}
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
    if(f<(bass?28:65)||f>1200){flush();continue}
    const pitch=Math.round(69+12*Math.log2(f/440)), start=(i+size/2)/sr
    if(run?.pitch!==pitch){flush();run={start,pitch,count:0,confidence:0}}
    run.count++
    run.end=start+hop/sr
    run.confidence+=1-b
  }
  flush()
  // Bridge a brief pitch dropout only if the signal stays audible.
  const joined = []
  for (const note of notes) {
    const prev = joined.at(-1)
    if (prev?.pitch === note.pitch && note.start - prev.end <= .055 &&
        audible(x, sr, prev.end, note.start)) {
      prev.confidence = (prev.confidence * prev.count + note.confidence * note.count) / (prev.count + note.count)
      prev.count += note.count
      prev.end = note.end
    } else joined.push(note)
  }
  const stable = joined.filter(n => n.count >= 5)
  // Recover attacks and releases omitted by the pitch window, respecting rests.
  for (const [i, note] of stable.entries()) {
    const left = i ? stable[i - 1].end : 0
    const right = stable[i + 1]?.start ?? samples.length / rate
    const attack = Math.max(left, note.start - (bass ? .04 : .02))
    const release = Math.min(right, note.end + (bass ? .06 : .03))
    while (note.start - .005 >= attack && audible(x, sr, note.start - .005, note.start)) note.start -= .005
    while (note.end + .005 <= release && audible(x, sr, note.end, note.end + .005)) note.end += .005
  }
  return stable
}

function audible(samples, rate, start, end) {
  const step = Math.round(rate * .005)
  const last = Math.min(samples.length, Math.round(end * rate))
  for (let i = Math.round(start * rate); i < last; i += step) {
    let energy = 0
    const limit = Math.min(i + step, last)
    for (let j = i; j < limit; j++) energy += samples[j] ** 2
    if (energy < (limit - i) * .000009) return false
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
