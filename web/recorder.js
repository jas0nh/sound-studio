// Stereo PCM capture at the output bus, independent of the main-thread frame rate.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.samples = new Int16Array(8192)
    this.index = 0
    this.port.onmessage = ({ data }) => {
      this.active = data === 'start'
      if (!this.active) {
        this.flush()
        this.port.postMessage(null)
      }
    }
  }
  flush() {
    if (!this.index) return
    const frame = this.samples.slice(0, this.index)
    this.port.postMessage(frame, [frame.buffer])
    this.index = 0
  }
  process([channels]) {
    if (!this.active || !channels.length) return true
    const [left, right = left] = channels
    for (let i = 0; i < left.length; i++) {
      this.samples[this.index++] = Math.max(-1, Math.min(1, left[i])) * 32767
      this.samples[this.index++] = Math.max(-1, Math.min(1, right[i])) * 32767
      if (this.index === this.samples.length) this.flush()
    }
    return true
  }
}
registerProcessor('capture', Capture)
