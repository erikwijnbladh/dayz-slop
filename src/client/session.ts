import type { World } from '../sim/world.ts'
import { Game } from '../sim/game.ts'
import { STEP_TIME } from '../sim/state.ts'
import type { Control, Command, View, Message } from '../sim/state.ts'
import { PROTOCOL } from '../sim/protocol.ts'
import type { ClientPacket, ServerPacket } from '../sim/protocol.ts'
import { joinKey, prefs, read, saveKey, write } from './preferences.ts'
import { distance, mix } from '../sim/math.ts'
import { movePlayer } from '../sim/movement.ts'
import type { SoloSave } from './preferences.ts'
import type { Navigation } from './navigation.ts'
import { isNavigation } from './navigation.ts'
import type { FieldAudio } from './audio.ts'
import { Voice } from './voice.ts'

interface Session {
  online: boolean
  view: View
  step: (control: Control, dt: number) => void
  action: (command: Command, control: Control) => void
  save: () => boolean
  close: () => void
  events: Message[]
}
export class Solo implements Session {
  online = false
  voice?: never
  game: Game
  view: View
  acc = 0
  id = 'solo'
  events: Message[]
  navigation: Navigation
  constructor(world: World, hard: boolean, save?: SoloSave, coast = false) {
    this.navigation = isNavigation(save?.navigation) ? save.navigation : { notes: [] }
    this.game = new Game(world, hard, save)
    const player = this.game.join(this.id, prefs.name, undefined, coast)
    if (player.hp <= 0) this.game.command(this.id, { type: 'respawn' })
    this.view = this.game.view(this.id)
    this.events = this.game.events
  }
  save() {
    return write(saveKey, { ...this.game.save(), navigation: this.navigation })
  }
  close() {
    this.save()
  }
  step(control: Control, dt: number) {
    this.acc += dt
    this.game.inputs.set(this.id, control)
    while (this.acc >= STEP_TIME) {
      this.game.tick()
      this.acc -= STEP_TIME
    }
    this.view = this.game.view(this.id)
    if (this.view.player.car < 0) {
      this.view.player.yaw = control.yaw
      this.view.player.pitch = control.pitch
    }
  }
  action(command: Command, control: Control) {
    this.game.inputs.set(this.id, control)
    this.game.command(this.id, command)
    this.view = this.game.view(this.id)
    if (
      command.type === 'respawn' ||
      command.type === 'take' ||
      command.type === 'store' ||
      command.type === 'buildStash' ||
      command.type === 'buildRod' ||
      command.type === 'interact' ||
      command.type === 'dismantle' ||
      command.type === 'drop' ||
      command.type === 'use'
    )
      this.save()
  }
}

export class Online implements Session {
  online = true
  voice: Voice
  private supportsVoice = false
  world: World
  socket!: WebSocket
  view!: View
  events: Message[] = []
  clientTime = 0
  lastSent = -2
  seq = 0
  disconnected = false
  pending: { seq: number; dt: number; control: Control }[] = []
  latest?: View
  navigation: Navigation = { notes: [] }
  private chartKey = ''
  constructor(world: World, audio: FieldAudio, notify: (message: string) => void, status: HTMLElement) {
    this.world = world
    this.voice = new Voice(this, audio, notify, status)
  }
  setVoice(enabled: boolean) {
    this.voice.enable(this.supportsVoice && enabled)
    if (this.supportsVoice) this.send({ kind: 'voice', enabled: this.voice.active })
  }
  connect(onLoss: (reason: string) => void, useVoice: boolean) {
    const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const s = (this.socket = new WebSocket(scheme + '//' + location.host + '/live'))
    s.binaryType = 'arraybuffer'
    return new Promise<void>((resolve, reject) => {
      let error = 'Cannot reach the shared server. You can still play solo.'
      const timer = window.setTimeout(() => {
        if (!this.view) {
          s.close()
          reject(Error(error))
        }
      }, 11000)
      s.addEventListener('open', () =>
        this.send({
          kind: 'join',
          version: PROTOCOL,
          name: prefs.name,
          band: prefs.band,
          token: read<string>(joinKey),
          voice: useVoice,
        }),
      )
      s.addEventListener('message', (e) => {
        if (e.data instanceof ArrayBuffer) {
          this.voice.receive(e.data)
          return
        }
        const msg: ServerPacket = JSON.parse(e.data)
        if (msg.kind === 'error') {
          error = msg.text
          return
        }
        if (msg.kind === 'welcome') {
          write(joinKey, msg.token)
          this.supportsVoice = !!msg.voice
          this.voice.enable(this.supportsVoice && useVoice)
          return
        }
        const frame = msg.view
        this.events.push(...msg.events)
        if (!this.view) {
          clearTimeout(timer)
          this.view = frame
          this.chartKey = 'greyhaven.chart.' + frame.player.id
          const saved = read(this.chartKey)
          if (isNavigation(saved)) this.navigation = saved
          resolve()
        } else {
          this.pending = this.pending.filter((h) => h.seq > msg.ack)
          const next = frame.player
          const was = this.view.player
          if (next.hp > 0 && was.hp > 0 && next.car === -1) {
            for (const h of this.pending)
              movePlayer(this.world, next, h.control, h.dt, frame.open, frame.cars)
            if (distance(was, next) < 1.07 && was.hp > 0 && was.car < 0) {
              const blend = was.moving ? 0.24 : 0.56
              next.x = mix(was.x, next.x, blend)
              next.z = mix(was.z, next.z, blend)
              next.y = mix(was.y, next.y, blend)
            }
          }
          this.latest = frame
        }
      })
      s.addEventListener('close', () => {
        clearTimeout(timer)
        this.voice.close()
        if (!this.view) reject(Error(error))
        else if (!this.disconnected) onLoss('Connection lost. Rejoin to resume your survivor.')
      })
    })
  }
  private send(packet: ClientPacket) {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(packet))
  }
  step(control: Control, dt: number) {
    if (this.latest) {
      const wasDead = this.view.player.hp <= 0
      this.view = this.latest
      this.latest = undefined
      if (wasDead || this.view.player.hp <= 0) {
        this.pending = []
        return
      }
    }
    // Do not send the old life’s look direction from the death screen.
    // The host chooses the heading for each new coastal landing.
    if (this.view.player.hp <= 0) return
    this.clientTime += dt
    if (this.clientTime - this.lastSent >= 1 / 32) {
      this.lastSent = this.clientTime
      this.send({ kind: 'control', control, seq: ++this.seq })
    }
    const p = this.view.player
    if (p.hp > 0 && p.car === -1) {
      this.pending.push({ seq: this.seq, dt, control })
      if (this.pending.length > 64) this.pending.shift()
      movePlayer(this.world, p, control, dt, this.view.open, this.view.cars)
    }
  }
  action(command: Command, control: Control) {
    this.send({ kind: 'control', control, seq: ++this.seq })
    this.send({ kind: 'action', command })
  }
  save() {
    return !!this.chartKey && write(this.chartKey, this.navigation)
  }
  close() {
    this.disconnected = true
    this.voice.close()
    this.socket.close()
  }
}
export type ActiveSession = Solo | Online
