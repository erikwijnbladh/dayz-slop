import * as v from 'valibot'
import { SAVE_VERSION, isArmband } from '../sim/state.ts'
import type { Armband, SavedWorld } from '../sim/state.ts'
import type { World } from '../sim/world.ts'
import { guns, items, slots } from '../sim/items.ts'
import type { Item } from '../sim/items.ts'
import { addBeachBags } from '../sim/coast.ts'
import { EXTENT } from '../sim/terrain.ts'
import { PIN_LENGTH, PIN_LIMIT } from './navigation.ts'
import type { Navigation } from './navigation.ts'

// Backups contain the single solo world, never the multiplayer reconnect
// token or browser preferences. Check size before reading a selected file.
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024

const range = (min: number, max: number) =>
  v.pipe(v.number(), v.finite(), v.minValue(min), v.maxValue(max))
const whole = (min = 0, max = 2 ** 32 - 1) =>
  v.pipe(v.number(), v.safeInteger(), v.minValue(min), v.maxValue(max))
const flag = v.boolean()
const percent = range(0, 100)
const clock = range(0, 1e9)
const point = { x: range(-EXTENT, EXTENT), z: range(-EXTENT, EXTENT) }
const location = { ...point, y: range(-200, 300) }
// A fleeing deer may pick a goal beyond the shore.
const waypoint = v.object({ x: range(-900, 900), z: range(-900, 900) })
const bag = v.record(v.picklist(Object.keys(items) as Item[]), whole(1, 100000))
const text = v.pipe(v.string(), v.maxLength(128))
const survivor = v.strictObject({
  ...location,
  id: v.literal('solo'),
  name: text,
  band: v.optional(v.custom<Armband>(isArmband)),
  waving: v.optional(range(0, 4)),
  leftJab: v.optional(flag),
  cast: v.optional(v.strictObject({ ...point, bite: clock })),
  yaw: range(-100, 100),
  pitch: range(-2, 2),
  stance: v.picklist(['stand', 'crouch', 'prone']),
  gun: v.picklist(slots),
  light: flag,
  moving: range(0, 40),
  car: whole(-1, 5),
  aim: flag,
  reloading: range(0, 10),
  attack: range(0, 10),
  bag,
  loaded: v.strictObject({
    rifle: whole(0, guns.rifle.capacity),
    pistol: whole(0, guns.pistol.capacity),
    carbine: whole(0, guns.carbine.capacity),
  }),
  hp: percent,
  blood: percent,
  bleed: whole(0, 3),
  sick: flag,
  thirst: percent,
  hunger: percent,
  heat: percent,
  stamina: percent,
  wet: percent,
  exhausted: flag,
  jump: range(0, 6),
  vy: range(-20, 20),
  safe: clock,
  age: clock,
  kills: whole(),
  pvp: whole(),
  walked: clock,
  looted: whole(),
  death: text,
  lastHit: range(-100, 1e9),
  lastUse: clock,
  indoors: flag,
  swimming: flag,
})
const actor = v.strictObject({
  ...location,
  id: whole(),
  kind: v.picklist(['infected', 'deer']),
  mode: v.picklist(['idle', 'wander', 'pursue', 'strike', 'listen', 'dead', 'flee']),
  yaw: range(-1e9, 1e9),
  hp: percent,
  timer: range(-1e9, 1e9),
  speed: range(0, 60),
  skin: whole(0, 5),
  hit: percent,
  reinforcement: v.optional(flag),
  target: v.picklist(['', 'solo']),
  goal: waypoint,
  memory: clock,
  nextScan: clock,
  path: v.pipe(v.array(waypoint), v.maxLength(1500)),
  pathTimer: clock,
  home: waypoint,
})
const container = v.strictObject({
  ...location,
  id: whole(),
  bag,
  label: text,
  expires: clock,
  model: v.picklist(['corpse', 'parcel', 'stag', 'airdrop', 'static', 'stash']),
  lands: v.optional(clock),
})
const truck = v.strictObject({
  ...location,
  id: whole(0, 5),
  driver: v.picklist(['', 'solo']),
  passenger: v.optional(v.literal('')),
  yaw: range(-100, 100),
  speed: range(-8, 24),
  fuel: percent,
})
const schema = v.strictObject({
  version: v.literal(SAVE_VERSION),
  time: clock,
  hardcore: flag,
  seed: whole(),
  nextId: whole(10000),
  open: v.pipe(v.array(flag), v.maxLength(1024)),
  players: v.strictTuple([survivor]),
  navigation: v.optional(
    v.strictObject({
      waypoint: v.optional(v.strictObject(point)),
      notes: v.pipe(
        v.array(
          v.strictObject({
            ...point,
            label: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(PIN_LENGTH)),
          }),
        ),
        v.maxLength(PIN_LIMIT),
      ),
    }),
  ),
  signal: v.strictObject({ cell: flag, coil: flag, online: flag, end: clock }),
  cars: v.pipe(v.array(truck), v.length(6)),
  caches: v.pipe(v.array(container), v.maxLength(5000)),
  fires: v.pipe(v.array(v.strictObject({ ...location, id: whole(), expires: clock })), v.maxLength(500)),
  mobs: v.pipe(v.array(actor), v.minLength(1), v.maxLength(256)),
})

// Rebuild from the schema so that a file cannot introduce extra game objects.
// Check cross-references before letting a player replace their current save.
export function readBackup(source: string, w: World): (SavedWorld & { navigation?: Navigation }) | null {
  if (source.length > MAX_BACKUP_BYTES) return null
  let value: unknown
  try {
    value = JSON.parse(source)
  } catch {
    return null
  }
  const parsed = v.safeParse(schema, value, { abortEarly: true })
  if (!parsed.success) return null
  const data = parsed.output
  addBeachBags(data, w)
  const [p] = data.players
  if (data.open.length !== w.doors.length || data.caches.length < w.crates.length) return null
  if (data.cars.some((c, i) => c.id !== i || (c.driver === p.id) !== (i === p.car))) return null
  if (p.hp > 0 && p.gun !== 'hands' && !p.bag[p.gun]) return null

  const ids = new Set<number>()
  const allocated = (id: number) => {
    if (ids.has(id) || id < 10000 || id >= data.nextId) return false
    ids.add(id)
    return true
  }
  for (const [i, c] of data.caches.entries()) {
    const fixed = w.crates[i]
    if (fixed) {
      if (c.id !== fixed.id || c.model !== 'static' || c.x !== fixed.x || c.z !== fixed.z) return null
      c.label = fixed.label
    } else if (c.model === 'static' || !allocated(c.id)) return null
    if ((c.model === 'airdrop') !== (c.lands !== undefined)) return null
  }
  if (data.fires.some((f) => !allocated(f.id))) return null
  const creatures = new Set<number>()
  for (const m of data.mobs) {
    if (creatures.has(m.id) || (m.reinforcement ? !allocated(m.id) : m.id >= 10000)) return null
    creatures.add(m.id)
  }
  return data
}
