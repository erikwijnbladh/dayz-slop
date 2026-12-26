import type { Impact } from './world.ts'
import type { Bag, Gun, Item, Weapon } from './items.ts'
import type { Vec, Point } from './math.ts'
import { clamp, smooth, TAU } from './math.ts'

export const STEP_TIME = 1 / 30
export const SAVE_VERSION = 1
export const MAX_PLAYERS = 12
export const CHAT_RANGE = 40
export const RELAY_SECONDS = 45
export const RELAY_RADIUS = 45
export const FLIGHT_SECONDS = 22
export const STASH_LIMIT = 35
export const HOOK_WINDOW = 3.7
export const armbands = {
  Olive: '#76855a',
  Rust: '#e47830',
  Blue: '#549cde',
  White: '#e4dfc6',
  Red: '#c5342c',
  Yellow: '#e6bf39',
  Violet: '#9e77c9',
} as const
export type Armband = keyof typeof armbands
export const isArmband = (value: unknown): value is Armband =>
  typeof value === 'string' && Object.hasOwn(armbands, value)
export type Stance = 'stand' | 'crouch' | 'prone'
export interface Control {
  forward: number
  side: number
  yaw: number
  pitch: number
  sprint: boolean
  aim: boolean
  third?: boolean
  stance: Stance
  fire: boolean
}
export function idle(yaw = 0, pitch = -0.105): Control {
  return { forward: 0, side: 0, yaw, pitch, sprint: false, aim: false, stance: 'stand', fire: false }
}
export type Command =
  | { type: 'equip'; weapon: Weapon }
  | {
      type:
        | 'reload'
        | 'jump'
        | 'light'
        | 'respawn'
        | 'fire'
        | 'startFire'
        | 'wave'
        | 'buildRod'
        | 'buildStash'
        | 'bandage'
        | 'exitCar'
    }
  | { type: 'drop' | 'use'; item: Item; all?: boolean }
  | { type: 'take'; id: number; item?: Item; one?: boolean }
  | { type: 'store'; id: number; item: Item; all?: boolean }
  | { type: 'dismantle'; id: number }
  | { type: 'interact'; target: string }
  | { type: 'chat'; message: string; nearby?: boolean }

export interface Cast extends Point {
  bite: number
}
export interface Survivor extends Vec {
  id: string
  name: string
  band?: Armband
  swimming: boolean
  waving?: number
  leftJab?: boolean
  cast?: Cast
  yaw: number
  pitch: number
  stance: Stance
  hp: number
  gun: Weapon
  light: boolean
  moving: number
  car: number
  aim: boolean
  reloading: number
  attack: number
}
export interface Player extends Survivor {
  bag: Bag
  loaded: Record<Gun, number>
  blood: number
  bleed: number
  sick: boolean
  thirst: number
  hunger: number
  heat: number
  stamina: number
  wet: number
  exhausted: boolean
  jump: number
  vy: number
  safe: number
  age: number
  kills: number
  pvp: number
  walked: number
  looted: number
  death: string
  lastHit: number
  lastUse: number
  indoors: boolean
}
export function freshSurvivor(
  id: string,
  name: string,
  pos: Vec,
  hardcore = false,
  band: Armband = 'Olive',
): Player {
  return {
    id,
    name,
    band,
    ...pos,
    yaw: 0,
    pitch: -0.105,
    stance: 'stand',
    hp: 100,
    blood: 100,
    bleed: 0,
    sick: false,
    thirst: 73,
    hunger: 68,
    heat: 87,
    stamina: 100,
    wet: 0,
    exhausted: false,
    gun: hardcore ? 'hands' : 'rifle',
    bag: hardcore ? { bandage: 1 } : { rifle: 1, knife: 1, bandage: 1, water: 1, bar: 1 },
    loaded: { rifle: hardcore ? 0 : 3, pistol: 0, carbine: 0 },
    light: false,
    moving: 0,
    car: -1,
    aim: false,
    reloading: 0,
    attack: 0,
    jump: 0,
    vy: 0,
    safe: 4,
    age: 0,
    kills: 0,
    pvp: 0,
    walked: 0,
    looted: 0,
    death: '',
    lastHit: -10,
    lastUse: 0,
    indoors: false,
    swimming: false,
  }
}
export interface Peer extends Survivor {
  vest: boolean
  pack: boolean
  bleeding: boolean
}
export function publicPlayer({
  id,
  name,
  band,
  waving,
  leftJab,
  cast,
  swimming,
  bleed,
  bag,
  x,
  y,
  z,
  yaw,
  pitch,
  stance,
  hp,
  gun,
  light,
  moving,
  car,
  aim,
  reloading,
  attack,
}: Player): Peer {
  return {
    id,
    name,
    band,
    waving,
    leftJab,
    cast,
    swimming,
    vest: !!bag.armor,
    pack: !!bag.pack,
    bleeding: bleed > 0,
    x,
    y,
    z,
    yaw,
    pitch,
    stance,
    hp,
    gun,
    light,
    moving,
    car,
    aim,
    reloading,
    attack,
  }
}
export type Mode = 'idle' | 'wander' | 'pursue' | 'strike' | 'listen' | 'dead' | 'flee'
export interface Animal extends Vec {
  id: number
  kind: 'infected' | 'deer'
  yaw: number
  hp: number
  mode: Mode
  timer: number
  speed: number
  skin: number
  hit: number
}
export interface Mob extends Animal {
  reinforcement?: boolean
  target: string
  goal: Point
  memory: number
  nextScan: number
  path: Point[]
  pathTimer: number
  home: Point
}
export interface Cache extends Vec {
  id: number
  bag: Bag
  label: string
  expires: number
  model: 'corpse' | 'parcel' | 'stag' | 'airdrop' | 'static' | 'stash'
  lands?: number
}
export interface Car extends Vec {
  id: number
  driver: string
  passenger?: string
  yaw: number
  speed: number
  fuel: number
}
export interface Fire extends Vec {
  id: number
  expires: number
}
export interface Signal {
  cell: boolean
  coil: boolean
  end: number
  online: boolean
}
export interface Message extends Point {
  kind:
    | 'shot'
    | 'dry'
    | 'impact'
    | 'hit'
    | 'kill'
    | 'hurt'
    | 'snarl'
    | 'attack'
    | 'swing'
    | 'pickup'
    | 'reload'
    | 'drink'
    | 'heal'
    | 'notice'
    | 'door'
    | 'light'
    | 'chat'
    | 'engine'
    | 'radio'
  text?: string
  nearby?: boolean
  actor?: string
  target?: string
  weapon?: Weapon
  point?: Vec
  surface?: Impact
  origin?: Vec
  head?: boolean
  sent?: number
}
export interface View {
  player: Player
  others: Peer[]
  animals: Animal[]
  time: number
  open: boolean[]
  caches: Cache[]
  cars: Car[]
  fires: Fire[]
  signal: Signal
  hardcore: boolean
  onlineCount: number
}
export interface SavedWorld {
  version: number
  time: number
  open: boolean[]
  caches: Cache[]
  cars: Car[]
  fires: Fire[]
  signal: Signal
  players: Player[]
  mobs: Mob[]
  nextId: number
  seed: number
  hardcore: boolean
}
export const eyes = (p: Survivor) =>
  p.car !== -1 ? 1.64 : p.stance === 'prone' ? 0.52 : p.stance === 'crouch' ? 1.16 : 1.64
export const eyePosition = (p: Survivor): Vec => ({ x: p.x, y: p.y + eyes(p), z: p.z })
export const hhmm = (n: number) => String(Math.floor(n)).padStart(2, '0')
export function climate(time: number) {
  // One day lasts 48 real minutes, with a bright civil twilight for navigation.
  const hour = (7.1 + time / 120) % 24
  const sun = Math.sin(((hour - 6.15) * TAU) / 24)
  const light = smooth(-0.23, 0.38, sun)
  const drizzle = (time + 100) % 670
  const rain = clamp(
    smooth(0, 95, drizzle) * smooth(320, 209, drizzle) * (0.63 + 0.31 * Math.cos(time * 0.032 + 1)),
  )
  const air = Math.round(5 + 5 * sun - 3 * rain)
  return {
    day: Math.floor((7.1 + time / 120) / 24) + 1,
    hour,
    clock: hhmm(hour) + ':' + hhmm(Math.floor(hour * 60 + 1e-8) % 60),
    light,
    air,
    rain,
    weather:
      rain > 0.61 ? 'Rain' : rain > 0.12 ? 'Light rain' : light < 0.3 ? 'Clear night' : 'Overcast',
  }
}
export const elapsed = (s: number) => hhmm(s / 3600) + ':' + hhmm((s / 60) % 60) + ':' + hhmm(s % 60)
