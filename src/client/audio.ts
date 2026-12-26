import type { Message, View } from '../sim/state.ts'
import { climate } from '../sim/state.ts'
import { bearing, deltaAngle, distance } from '../sim/math.ts'
import { prefs } from './preferences.ts'
import { asset } from './assets.ts'

const names = [
  'coast',
  'rain',
  'attack',
  'snarl',
  'rifle',
  'bolt',
  'step0',
  'step1',
  'step2',
  'step3',
  'step4',
  'step5',
] as const
type Name = (typeof names)[number]
export class FieldAudio {
  ctx?: AudioContext
  master?: GainNode
  wind?: GainNode
  rain?: GainNode
  loopGains: GainNode[] = []
  samples = new Map<Name, AudioBuffer>()
  private noise?: AudioBuffer
  nextStep = 0
  nextSample = 0
  engine?: OscillatorNode
  motor?: GainNode
  loaded?: Promise<void>
  begin() {
    if (!('AudioContext' in window)) return
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext())
      this.master = ctx.createGain()
      this.master.gain.value = prefs.muted ? 0 : prefs.volume
      const filter = ctx.createDynamicsCompressor()
      this.master.connect(filter)
      filter.connect(ctx.destination)
      this.loaded = Promise.all(
        names.map(async (name) => {
          try {
            const data = await fetch(asset('/sound/' + name + '.mp3'))
            const buffer = await ctx.decodeAudioData(await data.arrayBuffer())
            this.samples.set(name, buffer)
            if (name === 'coast' || name === 'rain') {
              const source = ctx.createBufferSource()
              const bus = ctx.createGain()
              bus.gain.value = 0
              source.buffer = buffer
              source.loop = true
              source.connect(bus)
              bus.connect(this.master!)
              source.start()
              if (name === 'coast') this.wind = bus
              else this.rain = bus
              this.refresh()
            }
          } catch {
            /* A client with audio disabled can still run the simulation. */
          }
        }),
      ).then(() => {})
      this.engine = ctx.createOscillator()
      this.motor = ctx.createGain()
      this.motor.gain.value = 0
      this.engine.type = 'triangle'
      this.engine.frequency.value = 38
      this.engine.connect(this.motor)
      this.motor.connect(this.master)
      this.engine.start()
    }
    void this.ctx.resume().catch(() => {})
  }
  refresh(v?: View, paused = false) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.master?.gain.setTargetAtTime(prefs.muted ? 0 : prefs.volume * (paused ? 0.48 : 1), t, 0.08)
    const weather = climate(v?.time ?? 0)
    const gain = prefs.ambience * (v?.player.indoors ? 0.23 : 1)
    this.wind?.gain.setTargetAtTime(gain * 0.69, t, 0.45)
    this.rain?.gain.setTargetAtTime(weather.rain * gain * 0.73, t, 0.44)
    const car = v?.cars[v.player.car]
    this.motor?.gain.setTargetAtTime(car?.fuel ? 0.065 + Math.abs(car.speed) * 0.001 : 0, t, 0.17)
    if (car) this.engine?.frequency.setTargetAtTime(36 + Math.abs(car.speed) * 2.21, t, 0.17)
  }
  private play(name: Name, gain: number, rate = 1, pan = 0, delay = 0) {
    const c = this.ctx,
      b = this.samples.get(name)
    if (!c || !b || !this.master || prefs.muted) return
    const s = c.createBufferSource(),
      g = c.createGain(),
      p = c.createStereoPanner()
    s.buffer = b
    s.playbackRate.value = rate
    g.gain.value = gain
    p.pan.value = pan
    s.connect(g)
    g.connect(p)
    p.connect(this.master)
    s.start(c.currentTime + delay)
  }
  click(volume = 0.16, pitch = 1) {
    const c = this.ctx
    if (!c || !this.master || prefs.muted) return
    const osc = c.createOscillator(),
      gain = c.createGain(),
      t = c.currentTime
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(810 * pitch, t)
    osc.frequency.exponentialRampToValueAtTime(114 * pitch, t + 0.076)
    gain.gain.setValueAtTime(volume, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065)
    osc.connect(gain)
    gain.connect(this.master)
    osc.start(t)
    osc.stop(t + 0.079)
  }
  // A short, filtered noise burst adds texture to the contact without a
  // separate download per surface. Pan and falloff match the impact itself.
  private noiseBurst(volume: number, pan: number, cutoff: number, duration: number, delay = 0) {
    const c = this.ctx
    if (!c || !this.master || prefs.muted) return
    if (!this.noise) {
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate)
      const pcm = this.noise.getChannelData(0)
      for (let i = 0; i < pcm.length; i++) pcm[i] = Math.random() * 2 - 1
    }
    const t = c.currentTime + delay,
      s = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      amp = c.createGain(),
      stereo = c.createStereoPanner()
    s.buffer = this.noise
    filter.type = 'bandpass'
    filter.Q.value = 0.63
    filter.frequency.setValueAtTime(cutoff, t)
    filter.frequency.exponentialRampToValueAtTime(cutoff * 0.26, t + duration)
    amp.gain.setValueAtTime(0.0001, t)
    amp.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), t + 0.009)
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    stereo.pan.value = pan
    s.connect(filter).connect(amp).connect(stereo).connect(this.master)
    s.start(t, Math.random() * 0.4, duration)
  }
  private splash(volume: number, pan: number) {
    this.noiseBurst(volume * 0.46, pan, 1280, 0.43)
    this.noiseBurst(volume * 0.28, pan, 5340, 0.32, 0.067)
    this.noiseBurst(volume * 0.18, pan, 2980, 0.34, 0.143)
  }
  step(v: View) {
    const p = v.player
    if (p.moving > 0.3 && p.car === -1 && p.walked >= this.nextStep && p.hp > 0) {
      if (p.swimming) {
        this.nextStep = p.walked + 0.66
        this.splash(0.39, (this.nextSample++ % 2 ? 1 : -1) * 0.33)
        return
      }
      this.nextStep = p.walked + (p.stance === 'prone' ? 0.79 : p.moving > 5 ? 1.79 : 1.55)
      const n = this.nextSample++ % 6
      this.play(
        ('step' + n) as Name,
        (p.stance === 'stand' ? 0.38 : 0.16) * (p.indoors ? 0.7 : 1),
        0.87 + Math.random() * 0.16,
        (n % 2 ? 1 : -1) * 0.17,
      )
    }
    if (p.walked < this.nextStep - 2.1) this.nextStep = p.walked
  }
  event(e: Message, v: View) {
    const p = v.player,
      local = e.actor === p.id || e.target === p.id
    const d = local ? 0 : distance(e, p)
    const pan = local ? 0 : Math.sin(deltaAngle(p.yaw, bearing(p, e))) * 0.83
    const volume = 1 / (1 + (d / (e.kind === 'shot' ? 39 : 12)) ** 2)
    if (volume < 0.012) return
    switch (e.kind) {
      case 'impact':
        if (e.surface === 'water') this.splash(volume, pan)
        else if (e.surface === 'metal') {
          this.noiseBurst(volume * 0.63, pan, 5900, 0.177)
          this.play('bolt', volume * 0.32, 1.76, pan)
        } else if (e.surface === 'wood') {
          this.noiseBurst(volume * 0.79, pan, 947, 0.185)
          this.play('step3', volume * 0.36, 1.77, pan)
        } else this.noiseBurst(volume * 0.52, pan, e.surface === 'soil' ? 1350 : 3230, 0.24)
        break
      case 'shot':
        this.play(
          'rifle',
          0.84 * volume,
          e.weapon === 'pistol' ? 1.45 : e.weapon === 'carbine' ? 1.19 : 0.99,
          pan,
        )
        if (e.weapon === 'rifle') this.play('bolt', 0.46 * volume, 0.96, pan, 0.41)
        break
      case 'attack':
      case 'snarl':
        this.play(e.kind, volume * (e.kind === 'attack' ? 0.58 : 0.72), 0.78 + Math.random() * 0.37, pan)
        break
      case 'reload':
      case 'door':
        this.play('bolt', 0.52 * volume, e.kind === 'door' ? 0.48 : 0.73, pan)
        break
      case 'swing':
        this.play('step1', 0.31 * volume, 1.56, pan)
        break
      case 'hurt':
        this.play('step3', 0.93, 0.53, pan)
        break
      case 'light':
      case 'dry':
        this.click(0.27, 0.64)
        break
      case 'pickup':
      case 'heal':
        this.play('step4', 0.28, 1.24)
        this.click(0.18, 1.3)
        break
      case 'radio':
      case 'chat':
        this.click(0.28, 1.71)
        break
      case 'drink':
        this.play('step1', 0.34, 0.66)
        break
      case 'kill':
      case 'hit':
        this.play('step4', 0.65, 0.64)
        break
    }
  }
}
