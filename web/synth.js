import { INSTRUMENTS, DEFAULT_INSTRUMENTS, weights } from './state.js'

const MOOD_MUSIC = {
  dreamy: {
    chords: [
      [38, 57, 60, 64, 65, 69],
      [34, 53, 57, 60, 62, 65],
      [41, 57, 60, 64, 67, 72],
      [36, 55, 58, 62, 65, 69],
      [43, 58, 62, 65, 69, 74],
      [38, 57, 60, 64, 69, 72],
      [39, 55, 58, 62, 65, 70],
      [36, 55, 60, 62, 65, 67],
    ],
    scale: [62, 64, 65, 69, 72, 74, 76, 79],
    kick: [1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0],
    hat: [0, 1, 0, 1, 0, 1, 0, 1],
    openHat: [0, 0, 0, 0, 0, 0, 0, 0],
  },
  cinematic: {
    chords: [
      [45, 52, 57, 60, 64, 69],
      [41, 53, 57, 60, 64, 69],
      [48, 55, 60, 64, 67, 72],
      [43, 55, 59, 62, 67, 71],
      [45, 52, 57, 60, 64, 71],
      [38, 50, 57, 60, 65, 69],
      [41, 53, 57, 60, 65, 72],
      [40, 52, 56, 59, 64, 68],
    ],
    scale: [69, 71, 72, 74, 76, 77, 81, 83],
    kick: [1, 0, 0, 1, 0, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0],
    hat: [1, 0, 1, 0, 1, 0, 1, 0],
    openHat: [0, 0, 0, 0, 0, 0, 1, 0],
  },
  lofi: {
    chords: [
      [48, 55, 59, 62, 64, 67],
      [45, 52, 55, 59, 60, 64],
      [38, 50, 53, 57, 60, 64],
      [43, 53, 57, 59, 62, 65],
      [48, 55, 59, 64, 67, 71],
      [44, 51, 55, 58, 60, 63],
      [41, 53, 57, 60, 64, 69],
      [43, 53, 55, 59, 62, 67],
    ],
    scale: [60, 62, 64, 67, 69, 71, 74, 76],
    kick: [1, 0, 0, 1, 0, 1, 0, 0],
    snare: [0, 0, 1, 0, 0, 0, 1, 0],
    hat: [1, 1, 1, 1, 1, 1, 1, 1],
    openHat: [0, 0, 0, 0, 0, 0, 0, 1],
  },
  cyber: {
    chords: [
      [33, 45, 52, 55, 57, 60],
      [29, 41, 48, 53, 57, 60],
      [36, 48, 55, 60, 64, 67],
      [31, 43, 50, 55, 59, 62],
      [33, 45, 52, 57, 60, 64],
      [29, 41, 48, 52, 57, 60],
      [38, 50, 57, 62, 65, 69],
      [40, 52, 56, 59, 64, 68],
    ],
    scale: [57, 60, 62, 64, 67, 69, 72, 76],
    kick: [1, 0, 1, 0, 1, 0, 1, 0],
    snare: [0, 0, 1, 0, 0, 0, 1, 0],
    hat: [1, 1, 1, 1, 1, 1, 1, 1],
    openHat: [0, 1, 0, 1, 0, 1, 0, 1],
  },
  guofeng: {
    chords: [
      [38, 50, 57, 62, 64, 69],
      [43, 55, 57, 62, 67, 71],
      [45, 52, 57, 60, 64, 69],
      [38, 50, 55, 57, 62, 69],
      [41, 53, 57, 60, 65, 69],
      [43, 55, 57, 62, 64, 67],
      [45, 52, 57, 62, 64, 69],
      [38, 50, 57, 62, 67, 69],
    ],
    scale: [62, 64, 67, 69, 72, 74, 76, 79], // D minor pentatonic
    kick: [1, 0, 0, 0, 0, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0],
    hat: [0, 0, 1, 0, 0, 0, 1, 0],
    openHat: [0, 0, 0, 0, 0, 0, 0, 0],
  },
  healing: {
    chords: [
      [41, 53, 57, 60, 64, 67],
      [43, 55, 59, 62, 67, 71],
      [40, 52, 55, 59, 62, 67],
      [45, 52, 57, 60, 64, 67],
      [38, 50, 53, 57, 60, 64],
      [43, 55, 57, 59, 62, 67],
      [48, 55, 59, 62, 64, 71],
      [41, 53, 57, 60, 64, 69],
    ],
    scale: [65, 67, 69, 71, 72, 74, 76, 79], // F Lydian feel
    kick: [1, 0, 0, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 0, 0, 0, 0],
    hat: [0, 0, 1, 0, 0, 0, 1, 0],
    openHat: [0, 0, 0, 0, 0, 0, 0, 0],
  },
  house: {
    chords: [
      [36, 51, 55, 58, 62, 67],
      [41, 53, 56, 60, 63, 67],
      [39, 51, 55, 58, 62, 65],
      [46, 53, 58, 62, 65, 69],
      [36, 51, 55, 58, 63, 67],
      [41, 53, 56, 60, 65, 67],
      [43, 55, 58, 62, 65, 67],
      [46, 53, 56, 60, 62, 65],
    ],
    scale: [60, 63, 65, 67, 70, 72, 75, 77],
    kick: [1, 0, 1, 0, 1, 0, 1, 0],
    snare: [0, 0, 1, 0, 0, 0, 1, 0],
    hat: [0, 1, 0, 1, 0, 1, 0, 1],
    openHat: [0, 1, 0, 1, 0, 1, 0, 1],
  },
  dark: {
    chords: [
      [40, 47, 52, 55, 59, 64],
      [41, 48, 53, 57, 60, 64],
      [40, 47, 52, 55, 58, 64],
      [35, 47, 50, 54, 57, 62],
      [40, 47, 52, 56, 59, 64],
      [36, 48, 52, 55, 59, 64],
      [38, 50, 53, 57, 60, 64],
      [35, 47, 51, 54, 59, 63],
    ],
    scale: [52, 53, 56, 57, 59, 60, 64, 65], // E Phrygian dominant / harmonic minor
    kick: [1, 0, 0, 0, 0, 1, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0],
    hat: [0, 0, 1, 0, 0, 0, 0, 1],
    openHat: [0, 0, 0, 0, 0, 0, 0, 0],
  },
}

const WAVE_HARMONICS = {
  piano: [1, 0.42, 0.23, 0.1, 0.06],
  epiano: [1, 0.16, 0.05, 0.02],
  guitar: [1, 0.12, 0.56, 0.3, 0.12, 0.16],
  eguitar: [1, 0.25, 0.42, 0.22, 0.15, 0.08],
  strings: [1, 0.58, 0.38, 0.32, 0.22, 0.16, 0.12],
  cello: [1, 0.72, 0.52, 0.34, 0.2, 0.12],
  flute: [1, 0.08, 0.03],
  pad: [1, 0.36, 0.24, 0.12, 0.08],
  bass: [1, 0.24, 0.06],
}

const sfCache = new WeakMap()

export function loadStudioSoundFont(ctx, target) {
  if (sfCache.has(ctx)) {
    return sfCache.get(ctx).then((entry) => {
      if (entry) {
        try { entry.gain.disconnect() } catch {}
        entry.gain.connect(target)
      }
      return entry
    })
  }
  const promise = (async () => {
    try {
      const { WorkletSynthesizer } = await import('./score/vendor/spessa.js')
      await ctx.audioWorklet.addModule('./score/vendor/spessasynth_processor.min.js')
      const response = await fetch('./score/soundfont/FluidR3_GM.sf2')
      if (!response.ok) return null
      const data = await response.arrayBuffer()
      if (data.byteLength < 100_000_000) return null
      const sf = new WorkletSynthesizer(ctx)
      await sf.soundBankManager.addSoundBank(data, 'fluid-r3')
      await sf.isReady
      for (const spec of Object.values(INSTRUMENTS)) {
        if (spec.ch !== 9) sf.programChange(spec.ch, spec.pc)
      }
      const gain = ctx.createGain()
      gain.gain.value = 0.65
      sf.connect(gain).connect(target)
      return { synth: sf, gain }
    } catch {
      return null
    }
  })()
  sfCache.set(ctx, promise)
  return promise
}

const midiHz = (m) => 440 * 2 ** ((m - 69) / 12)

export function synth(c, output, settings, options = {}) {
  const noise = c.createBuffer(1, Math.floor(c.sampleRate / 2), c.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

  const waveCache = new Map()
  const sfTimers = new Set()
  let sfEntry = null
  let stopped = false
  let time = c.currentTime + 0.04
  let index = 0

  if ((options.getSoundBank?.() ?? 'fluid') !== 'lite') {
    options.onBankStatus?.('loading')
    loadStudioSoundFont(c, output).then((entry) => {
      if (stopped) {
        entry?.synth?.stopAll?.(true)
        return
      }
      sfEntry = entry
      options.onBankStatus?.(entry ? 'ready' : 'lite')
    })
  } else {
    options.onBankStatus?.('lite')
  }

  function useFluid() {
    return Boolean(sfEntry) && (options.getSoundBank?.() ?? 'fluid') !== 'lite'
  }

  function getWave(inst) {
    if (!waveCache.has(inst)) {
      const h = WAVE_HARMONICS[inst] || WAVE_HARMONICS.piano
      waveCache.set(inst, c.createPeriodicWave(new Float32Array(h.length + 1), new Float32Array([0, ...h])))
    }
    return waveCache.get(inst)
  }

  function playSf(ch, pitch, velocity, startAt, duration) {
    if (!sfEntry) return
    const delayOn = Math.max(0, (startAt - c.currentTime) * 1000)
    const delayOff = Math.max(delayOn + 25, delayOn + duration * 1000)
    const onTimer = setTimeout(() => {
      sfTimers.delete(onTimer)
      if (!stopped && c.state === 'running' && useFluid()) sfEntry.synth.noteOn(ch, pitch, Math.max(1, Math.min(127, Math.round(velocity))))
    }, delayOn)
    const offTimer = setTimeout(() => {
      sfTimers.delete(offTimer)
      if (!stopped && sfEntry) sfEntry.synth.noteOff(ch, pitch)
    }, delayOff)
    sfTimers.add(onTimer)
    sfTimers.add(offTimer)
  }

  function voice(inst, midi, amp, attack, duration, pan = 0, t = time) {
    const spec = INSTRUMENTS[inst] || INSTRUMENTS.piano
    if (useFluid()) {
      playSf(spec.ch, midi, Math.min(115, amp * 340), t, duration)
      return
    }
    const osc = c.createOscillator()
    const env = c.createGain()
    const stereo = c.createStereoPanner()
    const lp = c.createBiquadFilter()
    osc.setPeriodicWave(getWave(inst))
    osc.frequency.value = midiHz(midi)
    lp.type = 'lowpass'
    lp.frequency.value = inst === 'cello' ? 1100 : inst === 'pad' || inst === 'strings' ? 1800 : inst === 'bass' ? 680 : 3800
    stereo.pan.value = pan
    const safeAttack = Math.min(attack, duration * 0.4)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(amp, t + safeAttack)
    env.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(safeAttack + 0.02, duration))
    osc.connect(lp).connect(env).connect(stereo).connect(output)
    osc.start(t)
    osc.stop(t + duration + 0.02)
  }

  function drum(kind, amp, t = time) {
    if (useFluid()) {
      const key = kind === 'kick' ? 36 : kind === 'snare' ? 38 : kind === 'openHat' ? 46 : 42
      playSf(9, key, Math.min(118, amp * 360), t, kind === 'openHat' ? 0.35 : 0.16)
      return
    }
    const env = c.createGain()
    env.connect(output)
    if (kind === 'kick') {
      env.gain.setValueAtTime(amp, t)
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.34)
      const kick = c.createOscillator()
      kick.frequency.setValueAtTime(140, t)
      kick.frequency.exponentialRampToValueAtTime(42, t + 0.09)
      kick.connect(env)
      kick.start(t)
      kick.stop(t + 0.38)
    } else if (kind === 'snare') {
      env.gain.setValueAtTime(amp * 0.72, t)
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.17)
      const n = c.createBufferSource()
      const f = c.createBiquadFilter()
      n.buffer = noise
      f.type = 'bandpass'
      f.frequency.value = 1850
      f.Q.value = 0.7
      n.connect(f).connect(env)
      n.start(t)
      n.stop(t + 0.18)
      const body = c.createOscillator()
      const bg = c.createGain()
      body.frequency.setValueAtTime(210, t)
      body.frequency.exponentialRampToValueAtTime(110, t + 0.07)
      bg.gain.setValueAtTime(amp * 0.45, t)
      bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
      body.connect(bg).connect(output)
      body.start(t)
      body.stop(t + 0.1)
    } else {
      const open = kind === 'openHat'
      env.gain.setValueAtTime(amp * (open ? 0.52 : 0.38), t)
      env.gain.exponentialRampToValueAtTime(0.0001, t + (open ? 0.28 : 0.08))
      const n = c.createBufferSource()
      const f = c.createBiquadFilter()
      n.buffer = noise
      f.type = 'highpass'
      f.frequency.value = open ? 5800 : 7200
      n.connect(f).connect(env)
      n.start(t)
      n.stop(t + (open ? 0.3 : 0.09))
    }
  }

  function schedule() {
    if (stopped) return
    time = Math.max(c.currentTime + 0.012, time)
    while (time < c.currentTime + 0.2) {
      const s = settings()
      const step = 30 / s.bpm
      const [air, electro, jazz, groove] = weights(s)
      const active = new Set(s.instruments || DEFAULT_INSTRUMENTS)
      const palette = MOOD_MUSIC[s.mood] || MOOD_MUSIC.dreamy
      const bar = Math.floor(index / 8)
      const chord = palette.chords[bar % palette.chords.length]
      const i = index % 8
      const creativity = Math.max(0.1, Math.min(1, ((s.temperature ?? 10) - 5) / 15))

      if (active.has('bass') && (i === 0 || i === 5 || (groove > 0.45 && i === 3))) {
        const root = chord[0] + (i === 5 ? 7 : 0)
        voice('bass', root, 0.16 + 0.11 * groove, 0.018, step * (i === 5 ? 2.5 : 4.2), 0)
      }

      if (active.has('pad') && i === 0) {
        chord.slice(1, 5).forEach((pitch, j) => {
          voice('pad', pitch, 0.055 + 0.05 * air, 0.28, step * 7.8, (j - 1.5) * 0.35)
        })
      }

      if (active.has('strings') && (i === 0 || (s.mood === 'cinematic' && i === 4))) {
        chord.slice(1, 4).forEach((pitch, j) => {
          voice('strings', pitch + 12 * (j === 2 ? 0 : 0), 0.068 + 0.04 * air, 0.22, step * 4.6, (j - 1) * 0.42)
        })
      }

      if (active.has('cello') && (i === 0 || i === 4)) {
        const pitch = i === 0 ? chord[1] - 12 : chord[2] - 12
        voice('cello', Math.max(36, pitch), 0.145, 0.14, step * 3.8, -0.25)
      }

      if (active.has('piano') && (i === 0 || i === 3 || i === 5)) {
        chord.slice(1, 5).forEach((pitch, j) => {
          voice('piano', pitch, 0.065 + 0.04 * jazz, 0.008, step * 4.5, (j - 1.5) * 0.26, time + j * 0.018)
        })
      }

      if (active.has('epiano') && (i === 0 || i === 2 || i === 5 || (i === 7 && jazz > 0.35))) {
        chord.slice(1, 5).forEach((pitch, j) => {
          voice('epiano', pitch, 0.058 + 0.05 * jazz, 0.012, step * 3.4, (j - 1.5) * 0.3, time + j * 0.012)
        })
      }

      if (active.has('guitar') && (i % 2 === 0 || s.mood === 'guofeng' || s.mood === 'healing')) {
        const pick = chord[1 + ((i + bar) % (chord.length - 1))]
        voice('guitar', pick, 0.088 + 0.03 * air, 0.004, step * 2.2, 0.36 * Math.sin(index))
      }

      if (active.has('eguitar') && (i % 2 === 0 || electro > 0.45)) {
        const lick = chord[1 + ((i * 2 + bar) % (chord.length - 1))] + 12
        voice('eguitar', lick, 0.052 + 0.05 * electro, 0.01, step * 1.9, -0.42)
      }

      if (active.has('flute')) {
        const playStep = i === 0 || i === 3 || i === 6 || (Math.random() < creativity * 0.35 && i % 2 === 1)
        if (playStep) {
          const deg = (bar * 3 + i + (Math.random() < creativity * 0.6 ? Math.floor(Math.random() * 3) : 0)) % palette.scale.length
          voice('flute', palette.scale[deg], 0.095, 0.065, step * 2.4, 0.18)
        }
      }

      if (active.has('drums')) {
        const kickHit = palette.kick[i] || (electro > 0.45 && i % 2 === 0)
        const snareHit = palette.snare[i]
        const hatHit = palette.hat[i] || groove > 0.6
        const openHit = palette.openHat[i]
        if (kickHit) drum('kick', 0.16 + 0.18 * groove + 0.14 * electro)
        if (snareHit) drum('snare', 0.12 + 0.1 * groove)
        if (openHit) drum('openHat', 0.08 + 0.06 * groove)
        else if (hatHit) drum('hat', 0.04 + 0.05 * electro + 0.06 * groove)
      }

      time += step
      index++
    }
  }

  schedule()
  const timer = setInterval(schedule, 35)
  return () => {
    stopped = true
    clearInterval(timer)
    for (const id of sfTimers) clearTimeout(id)
    sfTimers.clear()
    sfEntry?.synth?.stopAll?.(true)
  }
}
