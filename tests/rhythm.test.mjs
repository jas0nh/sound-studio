import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = ['instruments', 'poly', 'engine'].map(name =>
  readFileSync(new URL('../web/score/' + name + '.js', import.meta.url), 'utf8')
).join('\n')
const { detect, estimateBeat, performanceEvents, xml, midi } = runInNewContext(
  source + '\n;({detect, estimateBeat, performanceEvents, xml, midi})'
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
