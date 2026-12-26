import type { View, Player, Car } from './state.ts'
import { eyePosition } from './state.ts'
import { bearing, clamp, deltaAngle, distance, offset } from './math.ts'
import type { Vec, Point } from './math.ts'
import { relay } from './world.ts'
import type { World } from './world.ts'
import { itemKeys, isGun } from './items.ts'
export interface Interaction {
  key: string
  label: string
  action: string
  pos: Vec
  distance: number
}
// Require a clear cast over real water. The same check drives the prompt and
// the authoritative interaction for the server and solo world.
export function castPoint(w: World, p: Player, open: boolean[], cars: Car[]) {
  if (!p.bag.rod || p.car >= 0 || p.swimming || p.jump || p.stance === 'prone' || p.indoors || p.y > 3.7)
    return
  const point = offset(p, p.yaw, 0, 13)
  if (w.ground(point.x, point.z) > -0.46) return
  const float = { ...point, y: 0.1 }
  if (!w.clear(eyePosition(p), float, open, cars)) return
  return float
}
export function findTarget(w: World, v: View, requested?: string): Interaction | null {
  const p = v.player
  if (p.car >= 0)
    return { key: 'exit', label: 'Utility truck', action: 'Exit vehicle', pos: p, distance: 0 }
  if (p.cast)
    return {
      key: 'fish',
      label: v.time >= p.cast.bite ? 'Fish on the line' : 'Watch the float',
      action: v.time >= p.cast.bite ? 'Reel in' : 'Cancel cast',
      pos: { x: p.cast.x, y: 0, z: p.cast.z },
      distance: distance(p, p.cast),
    }
  const eye = eyePosition(p)
  let score = Infinity,
    best: Interaction | null = null
  function test(
    key: string,
    point: Point,
    h: number,
    r: number,
    label: string,
    action: string,
    bias = 0,
    allow = 0.87,
    arc = 1.32,
    baseY?: number,
  ) {
    if (requested && key !== requested) return
    const d = distance(p, point)
    if (d > r) return
    const pos = baseY === undefined ? w.at(point, h) : { x: point.x, z: point.z, y: baseY + h }
    if (Math.abs(pos.y - eye.y) > 3.6) return
    const angle = Math.abs(deltaAngle(p.yaw, bearing(p, pos)))
    if (!requested && d > 1.25 && angle > (d < 2.35 ? 2.16 : arc)) return
    const priority = d * 0.44 + Math.min(d, 2) * angle + bias + (action === 'Empty' ? 4 : 0)
    if (priority > score) return
    const length = Math.hypot(pos.y - eye.y, d)
    const ray = { x: (pos.x - eye.x) / length, y: (pos.y - eye.y) / length, z: (pos.z - eye.z) / length }
    if (length > 0.1 && w.ray(eye, ray, length, v.open, false) < length - allow) return
    score = priority
    best = { key, label, action, pos, distance: d }
  }
  if (!p.swimming && (p.bag.bandage || p.bag.medkit)) {
    for (const peer of v.others) {
      const key = 'aid:' + peer.id
      if (
        (requested && requested !== key) ||
        !peer.bleeding ||
        peer.hp <= 0 ||
        peer.car >= 0 ||
        peer.swimming
      )
        continue
      const d = distance(p, peer)
      if (d > 2.45) continue
      const angle = Math.abs(deltaAngle(p.yaw, bearing(p, peer)))
      if (d > 0.6 && angle > 1.15) continue
      const pos = eyePosition(peer)
      pos.y -= 0.2
      const priority = d * 0.44 + Math.min(d, 2) * angle - 0.58
      if (priority > score || Math.hypot(d, pos.y - eye.y) > 2.8 || !w.clear(eye, pos, v.open, v.cars))
        continue
      score = priority
      best = {
        key,
        label: peer.name,
        action: p.bag.bandage ? 'Bandage' : 'Use medkit on',
        pos,
        distance: d,
      }
    }
  }
  for (const cache of v.caches) {
    if (cache.lands && cache.lands > v.time) continue
    const c = cache.model === 'static' ? w.crates[cache.id] : null
    if (c?.model === 'wreck') {
      const point = offset(
        c,
        c.angle,
        clamp((p.x - c.x) * Math.cos(c.angle) + (p.z - c.z) * Math.sin(c.angle), -0.85, 0.85),
        -clamp((c.x - p.x) * Math.sin(c.angle) - (c.z - p.z) * Math.cos(c.angle), -1.6, 1.6),
      )
      test(
        'cache:' + cache.id,
        point,
        1.1,
        3.8,
        cache.label,
        itemKeys(cache.bag).length ? 'Search' : 'Empty',
        0,
        0.58,
        1.86,
      )
    } else {
      const h = c?.model === 'locker' ? 1.42 : 0.59
      test(
        'cache:' + cache.id,
        cache,
        h,
        3,
        cache.label,
        cache.model === 'stash' ? 'Open' : itemKeys(cache.bag).length ? 'Search' : 'Empty',
        cache.model === 'stash' ? -0.2 : 0,
        0.76,
        1.32,
        c ? undefined : cache.y,
      )
    }
  }
  for (let i = 0; i < w.doors.length; i++) {
    test(
      'door:' + i,
      w.doors[i],
      1.42,
      2.52,
      'Door',
      v.open[i] ? 'Close' : 'Open',
      v.open[i] ? 1.45 : 0.08,
      0.25,
    )
  }
  for (let i = 0; i < w.wells.length; i++)
    test('well:' + i, w.wells[i], 1.14, 2.5, 'Water pump', p.bag.empty ? 'Drink & refill' : 'Drink')
  for (const car of v.cars)
    test(
      'truck:' + car.id,
      car,
      1.25,
      3.75,
      'Utility truck',
      car.driver
        ? car.passenger
          ? 'Occupied'
          : Math.abs(car.speed) > 3
            ? 'Moving'
            : 'Ride along'
        : car.fuel < 1
          ? 'Needs fuel'
          : 'Drive',
      0,
      0.2,
    )
  for (const f of v.fires)
    test(
      'fire:' + f.id,
      f,
      0.55,
      2.7,
      'Campfire',
      p.bag.raw ? 'Cook venison' : p.bag.catch ? 'Grill mackerel' : 'Warm hands',
    )
  test(
    'relay',
    relay,
    1.45,
    3.3,
    'Skarn Relay',
    v.signal.online
      ? 'Broadcasting'
      : v.signal.end
        ? 'Transmitting'
        : v.signal.cell && v.signal.coil
          ? 'Send distress call'
          : 'Install components',
    0,
    1.1,
  )
  if (p.gun === 'axe') {
    w.trunks.query(p.x - 2.6, p.z - 2.6, p.x + 2.6, p.z + 2.6, (t) => {
      test('tree', t, 1, 2.5, 'Spruce', 'Chop wood', 1.25)
    })
  }
  if (requested === 'fish' || !best) {
    const pos = castPoint(w, p, v.open, v.cars)
    if (pos)
      return { key: 'fish', label: 'Fishing rod', action: 'Cast line', pos, distance: distance(p, pos) }
  }
  return best
}
export function objective(view: View) {
  const { signal, player } = view
  if (signal.online) {
    const drop = view.caches.find((c) => c.model === 'airdrop')
    if (drop?.lands && drop.lands > view.time)
      return 'Supply drop · ' + Math.ceil(drop.lands - view.time) + 's'
    return drop ? 'Relief supplies at Skarn Relay' : 'Radio online · Free roam'
  }
  if (signal.end) return 'Defend the relay · ' + Math.ceil(signal.end - view.time) + 's'
  if (!signal.cell && !player.bag.cell) return 'Find the battery at Havn Pier'
  if (!signal.coil && !player.bag.coil) return 'Find the coil at Fort Kald'
  if (signal.cell && signal.coil) return 'Send a distress call at Skarn'
  return 'Restore power at Skarn Relay'
}
export function contextualHint(view: View) {
  const p = view.player
  if (p.bleed) return 'Bleeding · Use a bandage'
  if (p.sick) return 'Infected · Find antibiotics'
  if (p.heat < 26) return 'Freezing · Seek shelter or a fire'
  if (p.thirst < 19) return 'Dehydrated · Find a water pump'
  if (p.hunger < 19) return 'Starving · Eat food'
  if (p.swimming) return 'Cold water · Get to shore'
  if (!p.cast && p.car < 0 && isGun(p.gun) && !p.loaded[p.gun] && !p.reloading)
    return 'Empty magazine · R to reload'
  return ''
}
