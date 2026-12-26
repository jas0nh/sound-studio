import { weights } from './state.js'

// Four continuous voices share an eighth-note clock. XY changes affect the next event.
export function synth(c, output, settings) {
  const noise = c.createBuffer(1, c.sampleRate / 3, c.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  let time = c.currentTime + 0.04,
    index = 0
  const chords = [
    [38, 57, 60, 64, 65, 69],
    [34, 53, 57, 60, 62, 65],
    [41, 57, 60, 64, 67, 72],
    [36, 55, 58, 62, 65, 69],
    [43, 58, 62, 65, 69, 74],
    [38, 57, 60, 64, 69, 72],
    [39, 55, 58, 62, 65, 70],
    [36, 55, 60, 62, 65, 67],
  ]
  function note(midi, amp, attack, duration, type = 'sine', pan = 0, t = time) {
    const osc = c.createOscillator(),
      env = c.createGain(),
      stereo = c.createStereoPanner()
    osc.type = type
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12)
    stereo.pan.value = pan
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(amp, t + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(env).connect(stereo).connect(output)
    osc.start(t)
    osc.stop(t + duration + 0.01)
  }
  function drum(amp, hat) {
    const env = c.createGain()
    env.gain.setValueAtTime(amp, time)
    env.gain.exponentialRampToValueAtTime(0.0001, time + (hat ? 0.09 : 0.35))
    env.connect(output)
    if (hat) {
      const n = c.createBufferSource(),
        filter = c.createBiquadFilter()
      n.buffer = noise
      filter.type = 'highpass'
      filter.frequency.value = 6600
      n.connect(filter).connect(env)
      n.start(time)
    } else {
      const kick = c.createOscillator()
      kick.frequency.setValueAtTime(135, time)
      kick.frequency.exponentialRampToValueAtTime(43, time + 0.085)
      kick.connect(env)
      kick.start(time)
      kick.stop(time + 0.42)
    }
  }
  function schedule() {
    time = Math.max(c.currentTime + 0.012, time)
    while (time < c.currentTime + 0.2) {
      const s = settings(),
        step = 30 / s.bpm
      const [air, electro, jazz, groove] = weights(s)
      const chord = chords[Math.floor(index / 8) % chords.length],
        i = index % 8
      if (i === 0 || i === 5) {
        note(chord[0] + (i === 5 ? 7 : 0), 0.14 + 0.13 * groove, 0.026, step * (i === 5 ? 3 : 6))
        chord.slice(1, 5).forEach((pitch, j) => {
          note(
            pitch,
            0.055 + 0.078 * air + 0.045 * jazz,
            0.015 + air * 0.34,
            step * (i === 0 ? 11 : 6),
            'sine',
            (j - 1.5) * 0.32,
            time + j * 0.018,
          )
          note(pitch + 12, 0.045 * jazz + 0.004, 0.006, 0.6, 'triangle', 0.25)
        })
      }
      if (i % 2 === 0 || electro > 0.48 || groove > 0.55) {
        const pitch = chord[[2, 3, 5, 4, 3, 2, 4, 1][i]] + 12
        note(pitch, 0.038 + 0.035 * air + 0.064 * electro, 0.009, 1.5, 'sine', 0.52 * Math.sin(index))
        note(pitch - 12, electro * 0.086 + 0.012, 0.009, 0.36, 'triangle', -0.36)
      }
      if (!i || i === 4 || (i === 3 && groove > 0.3) || (electro > 0.3 && i % 2 === 0))
        drum(0.064 + 0.31 * groove + 0.24 * electro, false)
      if (i % 2 || groove > 0.6) drum(0.008 + 0.038 * electro + 0.085 * groove, true)
      time += step
      index++
    }
  }
  schedule()
  const timer = setInterval(schedule, 35)
  return () => clearInterval(timer)
}
