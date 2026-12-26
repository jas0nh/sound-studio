const PAD_ROOTS = {
  dreamy: [50, 57, 64],
  cinematic: [45, 52, 59],
  lofi: [48, 55, 62],
  cyber: [45, 52, 55],
  guofeng: [50, 57, 62],
  healing: [53, 60, 64],
  house: [48, 55, 60],
  dark: [40, 47, 51],
}

const midiHz = (m) => 440 * 2 ** ((m - 69) / 12)

function createNoiseBuffer(ctx, seconds = 4, kind = 'white') {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch)
    if (kind === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1
        b0 = 0.99886 * b0 + white * 0.0555179
        b1 = 0.99332 * b1 + white * 0.0750759
        b2 = 0.96900 * b2 + white * 0.1538520
        b3 = 0.86650 * b3 + white * 0.3104856
        b4 = 0.55000 * b4 + white * 0.5329522
        b5 = -0.7616 * b5 - white * 0.0168980
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08
        b6 = white * 0.115926
      }
    } else if (kind === 'vinyl') {
      let last = 0
      for (let i = 0; i < len; i++) {
        const base = (Math.random() * 2 - 1) * 0.06
        last = last * 0.85 + base * 0.15
        const crackle = Math.random() < 0.0011 ? (Math.random() * 2 - 1) * (0.28 + Math.random() * 0.45) : 0
        out[i] = last + crackle
      }
    } else {
      for (let i = 0; i < len; i++) out[i] = (Math.random() * 2 - 1) * 0.32
    }
  }
  return buf
}

export function createAmbienceEngine(ctx, destination) {
  const master = ctx.createGain()
  master.gain.value = 1
  master.connect(destination)
  const layers = new Map()
  let lastMood = 'dreamy'
  let stopped = false

  function buildLayer(id) {
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(master)
    const nodes = []
    const oscs = []
    let dropTimer = null

    if (id === 'rain') {
      const src = ctx.createBufferSource()
      src.buffer = createNoiseBuffer(ctx, 4, 'pink')
      src.loop = true
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 1400
      bp.Q.value = 0.7
      const shelf = ctx.createBiquadFilter()
      shelf.type = 'highshelf'
      shelf.frequency.value = 3200
      shelf.gain.value = 3.5
      src.connect(bp).connect(shelf).connect(gain)
      src.start()
      nodes.push(src, bp, shelf)
      oscs.push(src)
      dropTimer = setInterval(() => {
        if (stopped || gain.gain.value < 0.01) return
        const o = ctx.createOscillator()
        const g = ctx.createGain()
        const t = ctx.currentTime
        const f = 1800 + Math.random() * 2600
        o.frequency.setValueAtTime(f, t)
        o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.035)
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(0.045, t + 0.004)
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04)
        o.connect(g).connect(gain)
        o.start(t)
        o.stop(t + 0.045)
      }, 240)
    } else if (id === 'vinyl') {
      const src = ctx.createBufferSource()
      src.buffer = createNoiseBuffer(ctx, 4, 'vinyl')
      src.loop = true
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 2600
      bp.Q.value = 0.65
      src.connect(bp).connect(gain)
      src.start()
      nodes.push(src, bp)
      oscs.push(src)
    } else if (id === 'wind') {
      const src = ctx.createBufferSource()
      src.buffer = createNoiseBuffer(ctx, 4, 'pink')
      src.loop = true
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 500
      lp.Q.value = 2.1
      const lfo = ctx.createOscillator()
      const lfoGain = ctx.createGain()
      lfo.frequency.value = 0.13
      lfoGain.gain.value = 280
      lfo.connect(lfoGain).connect(lp.frequency)
      src.connect(lp).connect(gain)
      src.start()
      lfo.start()
      nodes.push(src, lp, lfo, lfoGain)
      oscs.push(src, lfo)
    } else if (id === 'night') {
      const src = ctx.createBufferSource()
      src.buffer = createNoiseBuffer(ctx, 4, 'pink')
      src.loop = true
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 3200
      bp.Q.value = 1.4
      src.connect(bp).connect(gain)
      src.start()
      const shimmer = ctx.createOscillator()
      shimmer.type = 'sine'
      shimmer.frequency.value = 4100
      const shGain = ctx.createGain()
      shGain.gain.value = 0.008
      const lfo = ctx.createOscillator()
      const lfoGain = ctx.createGain()
      lfo.frequency.value = 0.25
      lfoGain.gain.value = 0.006
      lfo.connect(lfoGain).connect(shGain.gain)
      shimmer.connect(shGain).connect(gain)
      shimmer.start()
      lfo.start()
      nodes.push(src, bp, shimmer, shGain, lfo, lfoGain)
      oscs.push(src, shimmer, lfo)
    } else if (id === 'warm_pad') {
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 520
      lp.Q.value = 0.9
      lp.connect(gain)
      const roots = PAD_ROOTS[lastMood] || PAD_ROOTS.dreamy
      const droneOscs = roots.map((m, idx) => {
        const osc = ctx.createOscillator()
        osc.type = idx === 1 ? 'triangle' : 'sine'
        osc.frequency.value = midiHz(m)
        osc.detune.value = (idx - 1) * 6
        const g = ctx.createGain()
        g.gain.value = idx === 0 ? 0.11 : 0.075
        osc.connect(g).connect(lp)
        osc.start()
        nodes.push(osc, g)
        oscs.push(osc)
        return osc
      })
      nodes.push(lp)
      return { gain, nodes, oscs, droneOscs, dropTimer }
    }

    return { gain, nodes, oscs, dropTimer }
  }

  function update(state, scale = 1) {
    if (stopped) return
    const active = new Set(state.ambience || [])
    const mood = state.mood || 'dreamy'
    const normLevel = Math.max(0, Math.min(1, (state.ambienceLevel ?? 35) / 100)) * scale
    const baseGains = { rain: 0.42, vinyl: 0.36, wind: 0.38, night: 0.22, warm_pad: 0.34 }

    if (mood !== lastMood) {
      lastMood = mood
      const padLayer = layers.get('warm_pad')
      if (padLayer?.droneOscs) {
        const roots = PAD_ROOTS[mood] || PAD_ROOTS.dreamy
        padLayer.droneOscs.forEach((osc, i) => {
          osc.frequency.setTargetAtTime(midiHz(roots[i]), ctx.currentTime, 0.35)
        })
      }
    }

    for (const id of active) {
      if (!layers.has(id) && Object.hasOwn(baseGains, id)) {
        layers.set(id, buildLayer(id))
      }
    }
    for (const [id, layer] of layers) {
      const target = active.has(id) ? baseGains[id] * normLevel : 0
      layer.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.15)
    }
  }

  function stop() {
    if (stopped) return
    stopped = true
    for (const layer of layers.values()) {
      if (layer.dropTimer) clearInterval(layer.dropTimer)
      for (const osc of layer.oscs) {
        try { osc.stop() } catch {}
      }
      for (const node of layer.nodes) {
        try { node.disconnect() } catch {}
      }
      try { layer.gain.disconnect() } catch {}
    }
    layers.clear()
    try { master.disconnect() } catch {}
  }

  return { update, stop }
}
