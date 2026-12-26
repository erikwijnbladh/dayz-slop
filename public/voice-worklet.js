// AudioWorklet runs outside the game loop, including on slower renderers.
// Average into 16 kHz mono frames, preserving fractional samples at 44.1 kHz.
class VoiceCapture extends AudioWorkletProcessor {
  constructor({ processorOptions: { samples, rate } }) {
    super()
    this.frames = samples
    this.ratio = sampleRate / rate
    this.block = new Int16Array(samples)
    this.index = 0
    this.sum = 0
    this.weight = 0
  }
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const sample of channel) {
      let left = 1
      while (left > 0) {
        const part = Math.min(this.ratio - this.weight, left)
        this.sum += sample * part
        left -= part
        this.weight += part
        if (this.weight >= this.ratio) {
          this.block[this.index++] = Math.round(Math.max(-1, Math.min(1, this.sum / this.ratio)) * 32767)
          this.sum = this.weight = 0
          if (this.index === this.frames) {
            this.port.postMessage(this.block.buffer, [this.block.buffer])
            this.block = new Int16Array(this.frames)
            this.index = 0
          }
        }
      }
    }
    return true
  }
}
registerProcessor('greyhaven-mic', VoiceCapture)
