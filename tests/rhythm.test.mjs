import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = ['instruments', 'poly', 'engine'].map(name =>
  readFileSync(new URL('../web/score/' + name + '.js', import.meta.url), 'utf8')
).join('\n')
const { detect, estimateBeat, performanceEvents, xml, midi, encodeWav, analyzeInput, analyzeTempoStability, mergeVocalGlides } = runInNewContext(
  source + '\n;({detect, estimateBeat, performanceEvents, xml, midi, encodeWav, analyzeInput, analyzeTempoStability, mergeVocalGlides})',
  { structuredClone }
)

const rate = 44100
function pulses(bpm, lengths) {
  const samples = new Float32Array(Math.ceil(rate * (.4 + lengths.length * 60 / bpm)))
  lengths.forEach((length, i) => {
    const start = Math.round(rate * (.15 + i * 60 / bpm))
    for (let j = 0; j < length * rate; j++) samples[start + j] = .3 * Math.sin(2 * Math.PI * 440 * j / rate)
  })
  return samples
}

test('pulse, offset and distinct sounding lengths with silence between repeated notes', () => {
  for (const bpm of [72, 92, 120, 150]) {
    const lengths = [.12, .23, .31, .14, .19, .26, .11, .32]
    const audio = pulses(bpm, lengths)
    const notes = detect(audio, rate)
    assert.equal(notes.length, lengths.length)
    const pulse = estimateBeat(audio, rate, notes)
    assert.equal(pulse.bpm, bpm)
    assert(Math.abs(pulse.offset - .15) < .01)
    notes.forEach((note, i) => assert(Math.abs(note.end - note.start - lengths[i]) < .025))
  }
  assert.equal(estimateBeat(pulses(90, [.7]), rate, []), null)
})

test('one beat stays 480 ticks at 90 BPM in both exports', () => {
  const notes = [{ pitch: 69, start: 0, end: 60 / 90 }]
  assert.equal(performanceEvents(notes, 90).events[1][0], 480)
  assert.match(xml(notes, 90), /<duration>480<\/duration>/)
  assert(Buffer.from(midi(notes, 90)).includes(Buffer.from([0x83, 0x60, 128, 69, 0])))
})

const { estimateMeter, quantizeNotes } = runInNewContext(source + '\n;({estimateMeter, quantizeNotes})', {structuredClone})

test('accented triple and quadruple meter, pickup and ambiguous accents', () => {
  for (const beats of [3, 4]) {
    const audio = pulses(100, Array(12).fill(.18))
    const pulse = estimateBeat(audio, rate, [])
    assert.equal(estimateMeter(audio, rate, pulse.bpm, pulse.offset), null)
    for (let i = 0; i < audio.length; i++) {
      const position = Math.floor((i / rate - .15) / .6)
      if (position % beats === 1) audio[i] *= 2
    }
    const pattern = estimateMeter(audio, rate, pulse.bpm, pulse.offset)
    assert.equal(pattern.beats, beats)
    assert(Math.abs(pattern.downbeat - .75) < .01)
  }
})

test('quantization preserves the source and rejects collisions, exports meter and ties', () => {
  const notes = [{pitch: 69, start: .145, end: 1.82}]
  const adjusted = quantizeNotes(notes, .25, .1, 2, false)
  assert.equal(adjusted[0].start, .1)
  assert.equal(adjusted[0].end, 1.85)
  assert.equal(notes[0].start, .145)
  assert.equal(quantizeNotes([{start:0,end:.05},{start:.06,end:.1}], .25, 0, 1, false), null)
  const score = xml(adjusted, 120, 3, .1)
  assert.match(score, /<beats>3<\/beats>/)
  assert.match(score, /<tie type="start"\/>/)
  assert.match(score, /<tie type="stop"\/>/)
  assert(Buffer.from(midi(adjusted,120,3)).includes(Buffer.from([255,88,4,3,2,24,8])))
})

test('jitter across half-semitone boundary and ±25c vibrato each yield one stable note', () => {
  for (const [center, depth] of [[60.5, 0.08], [60.0, 0.25]]) {
    const dur = 0.6, audio = new Float32Array(Math.round(rate * dur))
    let phase = 0
    for (let i = 0; i < audio.length; i++) {
      const t = i / rate
      const midi = center + depth * Math.sin(2 * Math.PI * 5.5 * t)
      const freq = 440 * 2 ** ((midi - 69) / 12)
      phase += 2 * Math.PI * freq / rate
      audio[i] = 0.3 * Math.sin(phase)
    }
    const notes = detect(audio, rate)
    assert.equal(notes.length, 1)
    assert(center === 60.5 ? notes[0].pitch === 60 || notes[0].pitch === 61 : notes[0].pitch === 60)
    assert(notes[0].end - notes[0].start >= 0.45)
  }
})

test('brief 20 ms octave glitch inside sustained note is erased', () => {
  const audio = new Float32Array(Math.round(rate * 0.5))
  for (let i = 0; i < audio.length; i++) {
    const t = i / rate
    const freq = t >= 0.24 && t < 0.26 ? 220 : 440
    audio[i] = 0.3 * Math.sin(2 * Math.PI * freq * t)
  }
  const notes = detect(audio, rate)
  assert.equal(notes.length, 1)
  assert.equal(notes[0].pitch, 69)
})

test('repeated same-pitch notes split on amplitude valley and re-attack', () => {
  const audio = new Float32Array(Math.round(rate * 0.72))
  for (let i = 0; i < audio.length; i++) {
    const t = i / rate
    let env = 0.9
    if (t >= 0.22 && t < 0.32) env = 0.9 - 0.7 * (t - 0.22) / 0.1
    else if (t >= 0.32 && t < 0.38) env = 0.2
    else if (t >= 0.38 && t < 0.42) env = 0.2 + 0.7 * (t - 0.38) / 0.04
    audio[i] = 0.3 * env * Math.sin(2 * Math.PI * 261.6256 * t)
  }
  const notes = detect(audio, rate)
  assert.equal(notes.length, 2)
  assert.deepEqual([...notes.map(n => n.pitch)], [60, 60])
})

test('quiet note mixed with 25 Hz rumble is recovered after high-pass filter', () => {
  const audio = new Float32Array(Math.round(rate * 0.6))
  for (let i = 0; i < audio.length; i++) {
    const t = i / rate
    audio[i] = 0.008 * Math.sin(2 * Math.PI * 440 * t) + 0.08 * Math.sin(2 * Math.PI * 25 * t)
  }
  const notes = detect(audio, rate)
  assert.equal(notes.length, 1)
  assert.equal(notes[0].pitch, 69)
})

test('breathy noisy tone with YIN dip between 0.22 and 0.34 is recovered', () => {
  const audio = new Float32Array(Math.round(rate * 0.5))
  let seed = 123456789
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  for (let i = 0; i < audio.length; i++) {
    const t = i / rate
    audio[i] = 0.25 * Math.sin(2 * Math.PI * 440 * t) + 0.13 * rand()
  }
  const notes = detect(audio, rate)
  assert(notes.length >= 1)
  assert(notes.every(n => n.pitch === 69))
  const covered = notes.reduce((s, n) => s + (n.end - n.start), 0)
  assert(covered >= 0.35)
})

test('encodeWav produces valid mono 16-bit PCM RIFF header and clamped samples', () => {
  const src = new Float32Array([-2, -0.5, 0, 0.5, 2])
  const wav = encodeWav(src, 44100)
  assert.equal(wav.length, 44 + src.length * 2)
  const buf = Buffer.from(wav)
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF')
  assert.equal(buf.toString('ascii', 8, 12), 'WAVE')
  assert.equal(buf.readUInt32LE(24), 44100)
  assert.equal(buf.readUInt16LE(22), 1)
  assert.equal(buf.readUInt16LE(34), 16)
  assert.equal(buf.readInt16LE(44), -32768)
  assert.equal(buf.readInt16LE(48), 0)
  assert.equal(buf.readInt16LE(52), 32767)
})

test('analyzeInput distinguishes mono scale, mono triad chord, and clipping', () => {
  // Clean mono scale
  const mono = new Float32Array(Math.round(rate * 1.6))
  for (let i = 0; i < mono.length; i++) {
    const t = i / rate
    const step = Math.floor(t / 0.2)
    mono[i] = 0.25 * Math.sin(2 * Math.PI * 261.6256 * 2 ** (step / 12) * t)
  }
  const monoDiag = analyzeInput(mono, rate, detect(mono, rate), false)
  assert.equal(monoDiag.clipping, false)
  assert.equal(monoDiag.suggestPoly, false)
  // C major triad in mono mode
  const triad = new Float32Array(Math.round(rate * 1.2))
  for (let i = 0; i < triad.length; i++) {
    const t = i / rate
    for (const p of [60, 64, 67]) triad[i] += 0.2 * Math.sin(2 * Math.PI * 440 * 2 ** ((p - 69) / 12) * t)
  }
  const triadDiag = analyzeInput(triad, rate, detect(triad, rate), false)
  assert(triadDiag.chordRatio >= 0.4, 'expected chordRatio >= 0.4, got ' + triadDiag.chordRatio)
  assert.equal(triadDiag.suggestPoly, true)
  // Clipped signal
  const clipped = new Float32Array(Math.round(rate * 0.5))
  for (let i = 0; i < clipped.length; i++) clipped[i] = Math.max(-1, Math.min(1, 2.5 * Math.sin(2 * Math.PI * 440 * i / rate)))
  const clipDiag = analyzeInput(clipped, rate, detect(clipped, rate), false)
  assert.equal(clipDiag.clipping, true)
})

test('analyzeTempoStability detects steady tempo, accelerating drift, and pickup', () => {
  const steady = pulses(100, Array(10).fill(0.16))
  const steadyNotes = detect(steady, rate)
  const steadyPulse = estimateBeat(steady, rate, steadyNotes)
  assert.equal(analyzeTempoStability(steady, rate, steadyNotes, steadyPulse, steadyPulse.offset).tempoDrift, false)
  // Accelerating 80 -> 130 BPM pulses
  const accel = new Float32Array(Math.ceil(rate * 7))
  let t = 0.15
  for (let k = 0; k < 12; k++) {
    const bpm = 80 + (50 * k) / 11
    const start = Math.round(t * rate)
    for (let j = 0; j < 0.14 * rate && start + j < accel.length; j++) {
      accel[start + j] = 0.3 * Math.sin(2 * Math.PI * 440 * j / rate)
    }
    t += 60 / bpm
  }
  const accelNotes = detect(accel, rate)
  const accelPulse = estimateBeat(accel, rate, accelNotes)
  assert.equal(analyzeTempoStability(accel, rate, accelNotes, accelPulse, accelPulse?.offset ?? 0).tempoDrift, true)
  // Pickup note before downbeat
  const withPickup = [{ pitch: 67, start: 0.1, end: 0.3 }, { pitch: 60, start: 0.65, end: 1.1 }]
  const pickupInfo = analyzeTempoStability(steady, rate, withPickup, { bpm: 100, offset: 0.6 }, 0.6)
  assert.equal(pickupInfo.hasPickup, true)
  assert(pickupInfo.pickupBeats > 0)
})

test('mergeVocalGlides absorbs scoops and fall-offs while keeping equal-length chromatic runs', () => {
  const scoop = [
    { pitch: 60, start: 0.10, end: 0.16, confidence: 0.8 },
    { pitch: 61, start: 0.16, end: 0.22, confidence: 0.85 },
    { pitch: 62, start: 0.22, end: 0.62, confidence: 0.98 },
  ]
  const sRes = mergeVocalGlides(scoop)
  assert.equal(sRes.mergedCount, 2)
  assert.equal(sRes.notes.length, 1)
  assert.equal(sRes.notes[0].pitch, 62)
  assert.equal(sRes.notes[0].start, 0.10)
  assert.equal(scoop.length, 3)

  const falloff = [
    { pitch: 62, start: 0.10, end: 0.50, confidence: 0.98 },
    { pitch: 61, start: 0.50, end: 0.56, confidence: 0.8 },
  ]
  const fRes = mergeVocalGlides(falloff)
  assert.equal(fRes.mergedCount, 1)
  assert.equal(fRes.notes.length, 1)
  assert.equal(fRes.notes[0].end, 0.56)

  const chromatic = [
    { pitch: 60, start: 0.00, end: 0.08, confidence: 0.95 },
    { pitch: 61, start: 0.08, end: 0.16, confidence: 0.95 },
    { pitch: 62, start: 0.16, end: 0.24, confidence: 0.95 },
    { pitch: 63, start: 0.24, end: 0.32, confidence: 0.95 },
  ]
  const cRes = mergeVocalGlides(chromatic)
  assert.equal(cRes.mergedCount, 0)
  assert.equal(cRes.notes.length, 4)
})
