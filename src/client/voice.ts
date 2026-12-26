import type { View } from '../sim/state.ts'
import { CHAT_RANGE, eyePosition } from '../sim/state.ts'
import type { World } from '../sim/world.ts'
import { VOICE_BYTES, VOICE_SAMPLES, VOICE_HZ, SPEAKER_BYTES } from '../sim/voice.ts'
import type { FieldAudio } from './audio.ts'
import { prefs } from './preferences.ts'
import { spatial } from './listening.ts'

interface Listener {
  view: View
  world: World
  socket: WebSocket
}

const decoder = new TextDecoder()
export function supportsVoice() {
  return (
    window.isSecureContext &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof window.AudioWorkletNode === 'function'
  )
}

// Capture only while the button is down. In particular a late permission
// response after key-up, closing a menu, or disconnect must not open the mic.
export class Voice {
  private host: Listener
  private audio: FieldAudio
  private module?: Promise<void>
  private stream?: MediaStream
  private input?: MediaStreamAudioSourceNode
  private recorder?: AudioWorkletNode
  private generation = 0
  private pressed = false
  private enabled = false
  private closed = false
  private sources = new Set<AudioBufferSourceNode>()
  private until = new Map<string, number>()
  private notify: (message: string) => void
  private status: HTMLElement
  private timer?: number
  private speaker = ''
  constructor(
    host: Listener,
    audio: FieldAudio,
    notify: (message: string) => void,
    status: HTMLElement,
  ) {
    this.host = host
    this.audio = audio
    this.status = status
    this.notify = notify
  }
  get active() {
    return this.enabled && !this.closed
  }
  enable(on: boolean) {
    this.enabled = on && supportsVoice()
    if (!this.enabled) this.silence()
  }
  async start() {
    const c = this.audio.ctx
    if (!this.active || this.pressed || !c || this.host.view.player.hp <= 0) return
    if (prefs.muted) {
      this.notify('Unmute audio to talk')
      return
    }
    this.pressed = true
    const generation = ++this.generation
    this.status.textContent = 'Opening microphone…'
    this.status.className = 'waiting'
    try {
      void c.resume().catch(() => {})
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          noiseSuppression: true,
          echoCancellation: true,
          autoGainControl: true,
        },
        video: false,
      })
      if (this.generation !== generation) {
        for (const t of stream.getTracks()) t.stop()
        return
      }
      this.stream = stream
      stream.getAudioTracks()[0].onended = () => this.stop()
      this.module ??= c.audioWorklet.addModule('/voice-worklet.js').catch((e) => {
        this.module = undefined
        throw e
      })
      await this.module
      if (this.generation !== generation) return
      this.input = c.createMediaStreamSource(stream)
      const recorder = new AudioWorkletNode(c, 'greyhaven-mic', {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        channelCount: 1,
        channelCountMode: 'explicit',
        processorOptions: { samples: VOICE_SAMPLES, rate: VOICE_HZ },
      })
      this.recorder = recorder
      recorder.onprocessorerror = () => {
        if (this.generation !== generation) return
        this.stop()
        this.notify('Voice unavailable. Press Enter for text chat.')
      }
      recorder.port.onmessage = ({ data }) => {
        if (this.generation !== generation || !this.active || prefs.muted) return
        const s = this.host.socket
        if (s.readyState === WebSocket.OPEN && s.bufferedAmount < 32000 && this.host.view.player.hp > 0)
          s.send(data)
      }
      this.input.connect(recorder)
      this.status.className = 'talking'
      this.status.textContent = 'Mic live · ' + CHAT_RANGE + ' m'
    } catch {
      if (this.generation !== generation) return
      this.stop()
      this.notify('Microphone unavailable. Text chat still works.')
    }
  }
  stop() {
    if (!this.pressed) return
    ++this.generation
    this.pressed = false
    this.input?.disconnect()
    this.input = undefined
    if (this.recorder) {
      this.recorder.port.onmessage = null
      this.recorder.port.close()
      this.recorder.disconnect()
      this.recorder = undefined
    }
    for (const track of this.stream?.getTracks() ?? []) {
      track.onended = null
      track.stop()
    }
    this.stream = undefined
    this.status.textContent = ''
  }
  receive(packet: ArrayBuffer) {
    const { ctx: c, master } = this.audio
    if (
      !this.active ||
      prefs.muted ||
      !c ||
      c.state !== 'running' ||
      !master ||
      packet.byteLength !== SPEAKER_BYTES + VOICE_BYTES
    )
      return
    const v = this.host.view
    if (!v || v.player.hp <= 0) return
    const id = decoder.decode(new Uint8Array(packet, 0, SPEAKER_BYTES)).replace(/\0+$/, '')
    const peer = v.others.find((p) => p.id === id)
    if (!peer || peer.hp <= 0) return
    const { gain, pan } = spatial(v, this.host.world, eyePosition(peer), CHAT_RANGE)
    if (gain < 0.001) return
    const now = c.currentTime
    let at = this.until.get(id) ?? 0
    if (at - now > 0.24) return
    if (at < now) at = now + 0.06
    const mono = new Int16Array(packet, SPEAKER_BYTES)
    const b = c.createBuffer(1, VOICE_SAMPLES, VOICE_HZ)
    const pcm = b.getChannelData(0)
    for (let i = 0; i < pcm.length; i++) pcm[i] = mono[i] / 32768
    const s = c.createBufferSource(),
      level = c.createGain(),
      stereo = c.createStereoPanner()
    s.buffer = b
    level.gain.value = Math.sqrt(gain)
    stereo.pan.value = pan * 0.8
    s.connect(level).connect(stereo).connect(master)
    this.sources.add(s)
    s.onended = () => this.sources.delete(s)
    s.start(at)
    this.until.set(id, at + b.duration)
    if (!this.pressed) {
      if (this.speaker !== id || !this.status.textContent) {
        this.speaker = id
        this.status.textContent = 'Speaking · ' + peer.name
        this.status.className = 'listening'
      }
      window.clearTimeout(this.timer)
      this.timer = window.setTimeout(() => {
        if (!this.pressed) this.status.textContent = ''
      }, 540)
    }
  }
  silence() {
    this.stop()
    window.clearTimeout(this.timer)
    this.status.textContent = ''
    for (const s of this.sources) s.stop()
    this.sources.clear()
    this.until.clear()
  }
  close() {
    this.closed = true
    this.silence()
  }
}
