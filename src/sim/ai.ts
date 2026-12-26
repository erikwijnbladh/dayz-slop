import type { World } from './world.ts'
import type { Mob, Player, Message, Car } from './state.ts'
import { eyePosition } from './state.ts'
import type { Point } from './math.ts'
import { bearing, clamp, deltaAngle, distance, dist2, offset, TAU } from './math.ts'
import { blockedByTruck } from './vehicles.ts'
import { move } from './movement.ts'
import { places } from './terrain.ts'

export function creature(
  w: World,
  id: number,
  p: Point,
  rng: () => number,
  kind: Mob['kind'] = 'infected',
): Mob {
  const pos = w.at(p)
  return {
    ...pos,
    id,
    kind,
    yaw: rng() * TAU,
    hp: kind === 'deer' ? 55 : 92,
    mode: 'idle',
    timer: rng() * 3,
    speed: 0,
    skin: Math.floor(rng() * 6),
    hit: 0,
    target: '',
    goal: { x: pos.x, z: pos.z },
    memory: 0,
    nextScan: rng() * 0.4,
    path: [],
    pathTimer: 0,
    home: { x: p.x, z: p.z },
  }
}
export function populate(w: World, rng: () => number, open: boolean[], hard: boolean) {
  const mobs: Mob[] = []
  function add(center: Point, radius: number, kind: Mob['kind'] = 'infected') {
    const p = w.freeSpot(center, rng, radius, open)
    mobs.push(creature(w, mobs.length, p, rng, kind))
  }
  for (const place of places) {
    for (let i = 0; i < place.danger * (hard ? 6 : 4) + 2; i++) add(place, place.radius * 0.84)
  }
  for (const p of [
    { x: 2, z: 487 },
    { x: -6, z: 458 },
    { x: -3, z: 408 },
    { x: 56, z: 369 },
    { x: 114, z: 301 },
    { x: -95, z: 201 },
  ]) {
    mobs.push(creature(w, mobs.length, p, rng))
  }
  for (const p of [
    { x: 50, z: 501 },
    { x: 90, z: 390 },
    { x: -123, z: 388 },
    { x: -221, z: 208 },
    { x: -260, z: -58 },
    { x: 218, z: 165 },
    { x: -70, z: 184 },
    { x: -418, z: 62 },
    { x: 105, z: -374 },
    { x: -223, z: -436 },
  ]) {
    for (let i = 0; i < 3; i++) add(p, 22, 'deer')
  }
  return mobs
}
export function sound(mobs: Mob[], origin: Point, radius: number, now: number) {
  for (const m of mobs) {
    if (m.hp <= 0 || dist2(m, origin) > radius * radius) continue
    if (m.kind === 'deer') {
      m.mode = 'flee'
      m.goal = offset(m, bearing(origin, m), 0, 58)
      m.timer = 8
      m.path = []
    } else if (!m.target && m.mode !== 'strike') {
      m.mode = 'listen'
      m.goal = { x: origin.x, z: origin.z }
      m.memory = now + Math.max(7, radius / 3.5)
      m.path = []
      m.pathTimer = 0
    }
  }
}
// Local breadth-first search runs only if pursuit stalls. Reuse typed arrays and explore
// cardinal neighbours to keep the infected from cutting through the corner of a building.
const radius = 24,
  side = 2 * radius + 1
const counts = side * side
const queue = new Int16Array(counts),
  parents = new Int16Array(counts)
function route(w: World, m: Mob, end: Point, open: boolean[], cars: Car[]) {
  const spacing = 0.81,
    center = radius * side + radius
  let head = 0,
    tail = 0,
    best = center,
    min = dist2(m, end)
  const point = (idx: number) => ({
    x: m.x + ((idx % side) - radius) * spacing,
    z: m.z + (Math.floor(idx / side) - radius) * spacing,
  })
  parents.fill(-1)
  parents[center] = center
  queue[tail++] = center
  while (head < tail) {
    const from = queue[head++]
    if (min < 0.76 || head > 1500) break
    for (const delta of [side, -side, 1, -1]) {
      const next = from + delta
      if (
        next <= side ||
        next >= counts - side ||
        next % side === 0 ||
        next % side === side - 1 ||
        parents[next] !== -1
      )
        continue
      const p = point(next),
        y = w.ground(p.x, p.z)
      parents[next] = from
      if (y < 0.08 || blockedByTruck(cars, p, 0.3) || w.blocked(p.x, p.z, y, 0.298, 1.71, open)) continue
      queue[tail++] = next
      const d = dist2(p, end)
      if (d < min) {
        min = d
        best = next
      }
    }
  }
  const route: Point[] = []
  for (let i = best; i !== center; i = parents[i]) route.push(point(i))
  return route.reverse()
}
export interface Brain {
  world: World
  time: number
  open: boolean[]
  players: Player[]
  cars: Car[]
  light: number
  rng: () => number
  emit: (msg: Message) => void
  hurt: (p: Player, m: Mob) => void
}
export function updateMob(m: Mob, b: Brain, dt: number) {
  const { world: w, time, open, players, rng } = b
  m.timer -= dt
  m.hit = Math.max(0, m.hit - dt)
  if (m.hp <= 0) {
    if (m.timer < 0 && players.every((p) => dist2(p, m.home) > 95 ** 2)) {
      const reset = creature(w, m.id, w.freeSpot(m.home, rng, 16, open), rng, m.kind)
      Object.assign(m, reset, { home: m.home })
    }
    return
  }
  if (m.mode === 'strike') {
    if (m.timer <= 0) {
      const target = players.find((p) => p.id === m.target)
      if (
        target &&
        distance(target, m) < 2.06 &&
        target.car < 0 &&
        w.clear({ ...m, y: m.y + 1.26 }, eyePosition(target), open, b.cars)
      )
        b.hurt(target, m)
      m.mode = 'pursue'
      m.timer = 1.05
    }
    return
  }
  if (time > m.nextScan) {
    m.nextScan = time + 0.2 + rng() * 0.12
    let close = Infinity,
      target: Player | undefined
    for (const p of players) {
      if (p.hp <= 0 || p.safe > 0) continue
      const d = distance(m, p)
      if (d > 90 || d > close) continue
      const hunting = m.target === p.id
      const hearing =
        p.car >= 0 ? 55 : p.moving > 5 ? 21 : p.moving > 2.3 ? 7 : p.moving > 1.3 ? 2.5 : 1.75
      const range =
        (p.stance === 'stand' ? 31 : p.stance === 'crouch' ? 15 : 8) *
        (p.light ? 1.32 : 0.55 + 0.45 * b.light)
      const sight =
        (hunting && d < 68) || (d < range && Math.abs(deltaAngle(m.yaw, bearing(m, p))) < 1.22)
      if (m.kind === 'deer') {
        if (d < Math.max(hearing * 1.6, range * 0.8)) {
          m.mode = 'flee'
          m.timer = 6
          m.goal = offset(m, bearing(p, m) + (rng() - 0.5) * 0.8, 0, 45)
        }
        continue
      }
      if ((d < hearing || sight) && w.clear({ ...m, y: m.y + 1.53 }, eyePosition(p), open, b.cars)) {
        target = p
        close = d
      } else if (!m.target && d < hearing) {
        m.mode = 'listen'
        m.memory = time + 6
        m.goal = { x: p.x, z: p.z }
      }
    }
    if (target) {
      if (!m.target) {
        m.timer = 0
        b.emit({ kind: 'snarl', x: m.x, z: m.z })
      }
      m.mode = 'pursue'
      m.target = target.id
      m.memory = time + 8
      m.goal = { x: target.x, z: target.z }
      if (close < 1.49 && target.car < 0 && m.timer <= 0) {
        m.mode = 'strike'
        m.timer = 0.43
        m.speed = 0
        m.yaw = bearing(m, target)
        m.path = []
        b.emit({ kind: 'attack', x: m.x, z: m.z })
        return
      }
    } else if (time > m.memory && (m.mode === 'pursue' || m.mode === 'listen')) {
      m.target = ''
      m.mode = 'idle'
      m.timer = rng() * 3
      m.path = []
    }
  }
  if (m.mode === 'idle' && m.timer <= 0) {
    m.goal = offset(m.home, rng() * TAU, 0, 3 + rng() * 17)
    m.mode = 'wander'
    m.timer = 6 + rng() * 10
  }
  if ((m.mode === 'wander' || m.mode === 'flee') && (distance(m, m.goal) < 0.83 || m.timer <= 0)) {
    m.mode = 'idle'
    m.timer = 1 + rng() * 4
  }
  if (m.mode === 'listen' && distance(m, m.goal) < 1.35) {
    m.mode = 'idle'
    m.timer = 1.4
    m.path = []
  }
  if (m.mode === 'idle') {
    m.speed = 0
    return
  }
  if (m.mode === 'pursue' && distance(m, m.goal) < 1.02) {
    m.speed = 0
    return
  }
  const run = m.mode === 'pursue' || m.mode === 'listen'
  if (m.path.length && distance(m, m.path[0]) < 0.24) m.path.shift()
  const goal = m.path[0] ?? m.goal
  const heading = bearing(m, goal)
  m.yaw += deltaAngle(m.yaw, heading) * clamp(dt * (run ? 10 : 4))
  const speed =
    m.mode === 'flee'
      ? 8.55
      : m.mode === 'pursue'
        ? 3.74 + m.skin * 0.14
        : m.mode === 'listen'
          ? 3
          : 0.82
  const amount = Math.min(speed * dt, distance(m, goal))
  const dx = Math.sin(heading) * amount,
    dz = -Math.cos(heading) * amount
  const prev = { x: m.x, z: m.z }
  move(w, m, open, dx, dz, 0.285, 1.72, false, 0, b.cars)
  m.speed = distance(m, prev) / dt
  const advance = (m.x - prev.x) * Math.sin(heading) - (m.z - prev.z) * Math.cos(heading)
  if (advance < amount * 0.74 && time > m.pathTimer) {
    m.pathTimer = time + 0.94 + rng() * 0.4
    if (run) m.path = route(w, m, m.goal, open, b.cars)
    else if (m.mode === 'flee') m.goal = offset(m, m.yaw + (rng() > 0.5 ? 1 : -1) * 1.3, 0, 19)
    else {
      m.mode = 'idle'
      m.timer = rng() * 3
    }
  }
}
// Resolve shoulder-to-shoulder contact after navigation. Only active creatures
// around survivors are considered. Every push still respects solid geometry.
export function separate(mobs: Mob[], b: Brain) {
  const displace = (m: Mob, x: number, z: number) => {
    move(b.world, m, b.open, x, z, 0.282, 1.72, false, 0, b.cars)
  }
  for (let i = 0; i < mobs.length; i++) {
    const m = mobs[i]
    if (m.hp <= 0) continue
    for (const p of b.players) {
      const d = dist2(m, p)
      if (p.car >= 0 || d >= 0.59 ** 2 || p.hp <= 0) continue
      const length = Math.sqrt(d)
      const push = (0.59 - length) / Math.max(0.001, length)
      displace(m, length ? (m.x - p.x) * push : 0.59, (m.z - p.z) * push)
    }
    for (let j = 0; j < i; j++) {
      const n = mobs[j]
      if (n.hp <= 0 || Math.abs(m.x - n.x) > 0.86 || Math.abs(m.z - n.z) > 0.86) continue
      const size = m.kind === 'deer' || n.kind === 'deer' ? 0.85 : 0.605
      const d = dist2(m, n)
      if (d > size * size) continue
      const length = Math.sqrt(d)
      const push = ((size - length) * 0.5) / Math.max(0.001, length)
      const x = length ? (m.x - n.x) * push : 0.3,
        z = (m.z - n.z) * push
      displace(m, x, z)
      displace(n, -x, -z)
    }
  }
}
