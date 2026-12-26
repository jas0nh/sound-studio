import { buildMrtPrompts, equalValue } from './state.js'
import { createAmbienceEngine } from './ambience.js'
import { synth } from './synth.js'

function wav(chunks, rate) {
  const size = chunks.reduce((n, p) => n + p.byteLength, 0)
  const header = new DataView(new ArrayBuffer(44))
  function tag(i, t) {
    for (let j = 0; j < t.length; j++) header.setUint8(i + j, t.charCodeAt(j))
  }
  tag(0, 'RIFF')
  tag(8, 'WAVEfmt ')
  tag(36, 'data')
  for (const [offset, v] of [
    [4, size + 36],
    [16, 16],
    [24, rate],
    [28, rate * 4],
    [40, size],
  ])
    header.setUint32(offset, v, true)
  for (const [offset, v] of [
    [20, 1],
    [22, 2],
    [32, 4],
    [34, 16],
  ])
    header.setUint16(offset, v, true)
  return new Blob([header, ...chunks], { type: 'audio/wav' })
}
export class Studio {
  constructor(onStatus, onExport) {
    this.onStatus = onStatus
    this.onExport = onExport
    this.playing = false
    this.recording = false
    this.engine = 'synth'
    this.soundBank = 'fluid'
    this.soundBankState = 'idle'
  }
  setSoundBank(mode) {
    this.soundBank = mode === 'lite' ? 'lite' : 'fluid'
    if (this.soundBank === 'lite') this.soundBankState = 'lite'
  }
  init() {
    if (this.c) return this.c
    const c = (this.c = new AudioContext({ sampleRate: 48000 }))
    const filter = (type, hz) => {
      const node = c.createBiquadFilter()
      node.type = type
      node.frequency.value = hz
      return node
    }
    this.bass = filter('lowshelf', 200)
    this.mid = filter('peaking', 1150)
    this.treble = filter('highshelf', 4600)
    this.bass.connect(this.mid).connect(this.treble)
    const reverb = c.createConvolver(),
      impulse = c.createBuffer(2, c.sampleRate * 3, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch)
      for (let i = 800; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
    }
    reverb.buffer = impulse
    this.dry = c.createGain()
    this.wet = c.createGain()
    this.master = c.createGain()
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -12
    comp.ratio.value = 5
    comp.attack.value = 0.003
    comp.knee.value = 8
    comp.release.value = 0.18
    this.treble.connect(this.dry).connect(comp)
    this.treble.connect(reverb).connect(this.wet).connect(comp)
    this.analyser = c.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.68
    comp.connect(this.master).connect(this.analyser).connect(c.destination)
    this.update(this.state)
    this.started = c.currentTime
    return c
  }
  get elapsed() {
    return this.c ? this.c.currentTime - this.started : 0
  }
  update(state) {
    const prev = this.state
    const promptMoved =
      !prev ||
      prev.x !== state.x ||
      prev.y !== state.y ||
      prev.mood !== state.mood ||
      prev.ambienceLevel !== state.ambienceLevel ||
      !equalValue(prev.instruments, state.instruments) ||
      !equalValue(prev.ambience, state.ambience) ||
      !equalValue(prev.prompts, state.prompts)
    const configMoved =
      !prev || prev.temperature !== state.temperature || prev.guidance !== state.guidance
    this.state = structuredClone(state)
    if (!this.c) return
    const set = (node, v) => node.gain.setTargetAtTime(v, this.c.currentTime, 0.023)
    for (const k of ['bass', 'mid', 'treble']) set(this[k], state[k])
    set(this.master, state.volume / 100)
    set(this.wet, state.space * 0.013)
    set(this.dry, 1 - state.space * 0.0065)
    if (promptMoved && this.ready && !this.styleTimer) {
      this.styleTimer = setTimeout(() => {
        this.styleTimer = null
        this.prompts()
      }, 160)
    }
    if (configMoved && this.ready) this.sendConfig()
    this.ambienceEngine?.update(this.state, this.engine === 'mrt' ? 0.55 : 1)
  }
  prompts() {
    this.send({ clientContent: { weightedPrompts: buildMrtPrompts(this.state) } })
  }
  sendConfig() {
    this.send({
      musicGenerationConfig: {
        temperature: (this.state?.temperature ?? 10) / 10,
        guidance: this.state?.guidance ?? 4,
        topK: 40,
      },
    })
  }
  send(payload) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(payload))
  }
  connect() {
    const ws = (this.ws = new WebSocket(
      'ws://127.0.0.1:8048/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateMusic',
    ))
    this.onStatus('buffer')
    this.waitForStream()
    ws.onopen = () => this.send({ setup: { model: 'models/' + this.mrtModel } })
    ws.onmessage = ({ data }) => {
      if (this.ws !== ws) return
      const msg = JSON.parse(data)
      if (msg.setupComplete) {
        this.ready = true
        this.prompts()
        this.sendConfig()
        if (this.playing) this.send({ playbackControl: 'PLAY' })
      }
      for (const chunk of msg.serverContent?.audioChunks || []) {
        this.enqueue(chunk.data)
        if (this.playing) this.waitForStream()
        if (!this.receiving) {
          this.receiving = true
          this.onStatus('stream')
        }
      }
    }
    ws.onclose = ({ code }) => {
      if (this.ws !== ws) return
      this.reset()
      this.onStatus(code === 1013 ? 'busy' : 'offline')
    }
  }
  waitForStream() {
    clearTimeout(this.watchdog)
    this.watchdog = setTimeout(() => {
      this.reset()
      this.onStatus('offline')
    }, 12000)
  }
  enqueue(data) {
    const c = this.c,
      raw = atob(data),
      pcm = new Int16Array(Uint8Array.from(raw, (a) => a.charCodeAt(0)).buffer)
    const buffer = c.createBuffer(2, pcm.length / 2, 48000)
    for (let n = 0; n < 2; n++) {
      const out = buffer.getChannelData(n)
      for (let i = 0; i < out.length; i++) out[i] = pcm[i * 2 + n] / 32768
    }
    const node = c.createBufferSource()
    node.buffer = buffer
    node.connect(this.input)
    if (!this.next || this.next < c.currentTime + 0.005) this.next = c.currentTime + 0.18
    node.start(this.next)
    this.next += buffer.duration
  }
  async play() {
    clearTimeout(this.releaseTimer)
    if (this.engine === 'mrt' && !this.input) await this.ensureMrt(this.mrtModel)
    const c = this.init()
    await c.resume()
    this.playing = true
    if (!this.input) {
      this.started = c.currentTime
      this.input = c.createGain()
      this.input.connect(this.bass)
      this.ambienceEngine = createAmbienceEngine(c, this.input)
      this.ambienceEngine.update(this.state, this.engine === 'mrt' ? 0.55 : 1)
      if (this.engine === 'mrt') this.connect()
      if (this.engine === 'synth') {
        this.stopSource = synth(c, this.input, () => this.state, {
          getSoundBank: () => this.soundBank,
          onBankStatus: (status) => {
            this.soundBankState = status
          },
        })
      }
      if (this.engine === 'file') {
        const source = c.createBufferSource()
        source.buffer = this.file
        source.loop = true
        source.connect(this.input)
        source.start()
        this.stopSource = () => source.stop()
      }
    } else if (this.ws) {
      if (this.ready) this.send({ playbackControl: 'PLAY' })
      this.waitForStream()
    }
  }
  pause() {
    if (this.recording) this.stopRecord()
    this.playing = false
    clearTimeout(this.watchdog)
    if (this.ready) this.send({ playbackControl: 'PAUSE' })
    clearTimeout(this.releaseTimer)
    if (this.ws) this.releaseTimer = setTimeout(() => this.reset(), 60000)
    return this.c?.suspend()
  }
  reset() {
    this.pause()
    clearTimeout(this.releaseTimer)
    clearTimeout(this.styleTimer)
    this.styleTimer = null
    this.ready = false
    this.receiving = false
    this.ws?.close()
    this.ws = null
    this.stopSource?.()
    this.stopSource = null
    this.ambienceEngine?.stop()
    this.ambienceEngine = null
    this.input?.disconnect()
    this.input = null
    this.next = 0
    this.started = this.c?.currentTime || 0
  }
  async record() {
    const c = this.init()
    if (!this.rec) {
      await c.audioWorklet.addModule('./recorder.js')
      this.rec = new AudioWorkletNode(c, 'capture', { numberOfOutputs: 0 })
      this.master.connect(this.rec)
      this.rec.port.onmessage = ({ data }) => {
        if (data) {
          this.chunks.push(data)
          if (this.chunks.length >= 7000 && this.recording) this.stopRecord()
        } else {
          this.onExport(wav(this.chunks, c.sampleRate))
          this.chunks = []
          this.saving = false
        }
      }
    }
    if (!this.playing) await this.play()
    this.chunks = []
    this.recording = true
    this.recordAt = c.currentTime
    this.rec.port.postMessage('start')
  }
  stopRecord() {
    this.recording = false
    this.saving = true
    this.rec.port.postMessage('stop')
  }
}
