import type { World, Contact } from './world.ts'
import type { Vec } from './math.ts'
import { bearing, deltaAngle, dir, dist2, distance, offset, rayBox } from './math.ts'
import type { Car, Mob, Player } from './state.ts'
import { eyePosition } from './state.ts'

type Target = Mob | Player

// Both renderer and simulation use this camera. Retraction tests include
// the right-shoulder component, so the lens stays on the near side of a wall.
export function chaseCamera(
  world: World,
  origin: Vec,
  yaw: number,
  pitch: number,
  open: boolean[],
  cars: Car[],
  driving: boolean,
) {
  const back = driving ? 6.7 : 3.1,
    side = driving ? 0 : 0.49
  const behind = dir(yaw + Math.PI, -pitch + 0.103)
  const length = Math.hypot(back, side)
  const ray = {
    x: (behind.x * back + Math.cos(yaw) * side) / length,
    y: (behind.y * back) / length,
    z: (behind.z * back + Math.sin(yaw) * side) / length,
  }
  const reach = Math.max(0, world.ray(origin, ray, length, open, true, driving ? [] : cars) - 0.22)
  if (!driving && reach < 0.83) return null
  const x = origin.x + ray.x * reach,
    z = origin.z + ray.z * reach
  return { x, z, y: Math.max(0.2, world.ground(x, z) + 0.23, origin.y + ray.y * reach) }
}
function height(e: Target) {
  if ('stance' in e) return e.stance === 'prone' ? 0.59 : e.stance === 'crouch' ? 1.32 : 1.82
  return e.kind === 'deer' ? 1.46 : 1.78
}
function volume(e: Target, o: Vec, d: Vec, best: number) {
  const box = (r: number, y0: number, y1: number, forward = 0) => {
    const at = forward ? offset(e, e.yaw, 0, forward) : e
    return rayBox(
      o,
      d,
      { x0: at.x - r, x1: at.x + r, y0: e.y + y0, y1: e.y + y1, z0: at.z - r, z1: at.z + r },
      best,
    )
  }
  const h = height(e)
  if ('kind' in e && e.kind === 'deer') {
    const head = box(0.171, 1.14, 1.47, 0.78)
    const body = Math.min(
      box(0.28, 0.61, 1.19, -0.31),
      box(0.28, 0.58, 1.2, 0.26),
      box(0.17, 0.86, 1.36, 0.54),
      box(0.18, 0, 0.71, 0.39),
      box(0.18, 0, 0.71, -0.39),
    )
    return { head, body }
  }
  if ('stance' in e && e.stance === 'prone') {
    return {
      head: box(0.166, 0.094, 0.54, 0.73),
      body: Math.min(
        box(0.269, 0.02, 0.55, 0.3),
        box(0.249, 0.02, 0.46, -0.13),
        box(0.217, 0.02, 0.4, -0.54),
      ),
    }
  }
  return { head: box(0.177, h - 0.35, h + 0.04), body: box(0.29, 0.02, h - 0.31) }
}
export function traceAttack(
  world: World,
  p: Player,
  targets: Target[],
  open: boolean[],
  cars: Car[],
  range: number,
  gunShot: boolean,
  third: boolean,
  spread: number,
  rng: () => number,
) {
  const origin = eyePosition(p)
  const trace = (start: Vec, d: Vec, reach: number) => {
    const contact: Contact = {}
    let best = world.ray(start, d, reach, open, true, cars, contact)
    let hit: Target | undefined
    let head = false
    for (const v of targets) {
      if (v.hp <= 0 || v === p || dist2(v, start) > (best + 1.4) ** 2) continue
      if (!gunShot) {
        const distanceTo = distance(v, p)
        if (
          distanceTo > best ||
          Math.abs(deltaAngle(p.yaw, bearing(p, v))) > 0.86 ||
          Math.abs(p.y - v.y) > 1.56
        )
          continue
        if (!world.clear(start, { x: v.x, y: v.y + height(v) * 0.68, z: v.z }, open, cars)) continue
        best = distanceTo
        hit = v
        continue
      }
      const scores = volume(v, start, d, best)
      const reach = Math.min(scores.head, scores.body)
      if (reach < best) {
        best = reach
        hit = v
        head = scores.head <= scores.body
      }
    }
    const point = { x: start.x + d.x * best, y: start.y + d.y * best, z: start.z + d.z * best }
    return { hit, point, head, best, surface: hit ? undefined : contact.surface }
  }
  let yaw = p.yaw,
    pitch = p.pitch
  if (gunShot && third && !p.aim) {
    const lens = chaseCamera(world, origin, yaw, pitch, open, cars, false)
    if (lens) {
      // Converge on the first surface under the reticle, then trace from
      // the shooter's eyes. Looking around cover never lets a shot bypass it.
      const sight = dir(yaw, pitch)
      const { point } = trace(lens, sight, range + 3.1)
      const ahead =
        (point.x - p.x) * sight.x + (point.z - p.z) * sight.z + (point.y - origin.y) * sight.y
      if (ahead > 0.28) {
        yaw = bearing(p, point)
        pitch = Math.atan2(point.y - origin.y, distance(p, point))
      }
    }
  }
  const heading = dir(yaw + (rng() - 0.5) * spread, pitch + (rng() - 0.5) * spread)
  return trace(origin, heading, range)
}
