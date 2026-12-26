import { isArmband, CHAT_RANGE } from './state.ts'
import type { Command, Control, Message, View, Armband } from './state.ts'
import { isWeapon, items } from './items.ts'
import { clamp, dist2 } from './math.ts'
import type { Point } from './math.ts'

export const PROTOCOL = 1
export type ClientPacket =
  | { kind: 'join'; name: string; band?: Armband; token?: string; version: number; voice?: boolean }
  | { kind: 'voice'; enabled: boolean }
  | { kind: 'control'; control: Control; seq: number }
  | { kind: 'action'; command: Command }
export type ServerPacket =
  | { kind: 'welcome'; token: string; version: number; voice?: boolean }
  | { kind: 'frame'; view: View; events: Message[]; ack: number }
  | { kind: 'error'; text: string }

function number(v: unknown, limit = 1) {
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, -limit, limit) : 0
}
// The host chooses the audience before serializing each peer's snapshot.
export function receivesEvent(e: Message, receiver: Point & { id: string }) {
  if (e.target) return e.target === receiver.id
  if (e.kind === 'chat')
    return !e.nearby || e.actor === receiver.id || dist2(e, receiver) <= CHAT_RANGE ** 2
  return e.kind === 'radio' || dist2(e, receiver) < 240 ** 2
}
export function parsePacket(raw: string): ClientPacket | null {
  let packet: ClientPacket
  try {
    packet = JSON.parse(raw)
  } catch {
    return null
  }
  if (!packet || typeof packet !== 'object') return null
  switch (packet.kind) {
    case 'join': {
      const name =
        typeof packet.name === 'string'
          ? packet.name
              .replace(/[^\p{L}\p{N} _.-]/gu, '')
              .trim()
              .slice(0, 20)
          : ''
      return {
        kind: 'join',
        name: name || 'Survivor',
        band: isArmband(packet.band) ? packet.band : undefined,
        token: typeof packet.token === 'string' ? packet.token.slice(0, 64) : '',
        version: packet.version,
        voice: packet.voice === true,
      }
    }
    case 'voice':
      return typeof packet.enabled === 'boolean' ? packet : null
    case 'control': {
      const c = packet.control
      if (!c || typeof c !== 'object' || !Number.isSafeInteger(packet.seq)) return null
      return {
        kind: 'control',
        seq: packet.seq,
        control: {
          forward: number(c.forward),
          side: number(c.side),
          pitch: number(c.pitch, 1.52),
          yaw: number(c.yaw, Math.PI * 2),
          stance: c.stance === 'crouch' || c.stance === 'prone' ? c.stance : 'stand',
          aim: !!c.aim,
          third: c.third === true,
          fire: !!c.fire,
          sprint: !!c.sprint,
        },
      }
    }
    case 'action': {
      const c = packet.command
      if (!c || typeof c !== 'object') return null
      switch (c.type) {
        case 'buildRod':
        case 'wave':
        case 'exitCar':
        case 'fire':
        case 'reload':
        case 'jump':
        case 'respawn':
        case 'bandage':
        case 'light':
        case 'startFire':
        case 'buildStash':
          return packet
        case 'store':
          return Number.isSafeInteger(c.id) && typeof c.item === 'string' && Object.hasOwn(items, c.item)
            ? packet
            : null
        case 'dismantle':
          return Number.isSafeInteger(c.id) ? packet : null
        case 'chat':
          return typeof c.message === 'string' &&
            c.message.length <= 150 &&
            (c.nearby === undefined || typeof c.nearby === 'boolean')
            ? packet
            : null
        case 'interact':
          return typeof c.target === 'string' && c.target.length <= 40 ? packet : null
        case 'drop':
        case 'use':
          return typeof c.item === 'string' && Object.hasOwn(items, c.item) ? packet : null
        case 'equip':
          return isWeapon(c.weapon) ? packet : null
        case 'take':
          return Number.isSafeInteger(c.id) &&
            (c.item === undefined || (typeof c.item === 'string' && Object.hasOwn(items, c.item)))
            ? packet
            : null
      }
    }
  }
  return null
}
