import type { Car } from './state.ts'
import type { Vec, Point } from './math.ts'
import { dist2, rayBox } from './math.ts'

const halfWidth = 0.93
const halfLength = 2.24
// Rotate a world-space displacement into a truck's local axes.
// The engine faces local -z.
function local(x: number, z: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  return { x: x * c + z * s, z: z * c - x * s }
}
export function inTruck(c: Car, p: Point, margin = 0) {
  if (dist2(c, p) > (2.5 + margin * 1.41) ** 2) return false
  const rel = local(p.x - c.x, p.z - c.z, c.yaw)
  return Math.abs(rel.x) < halfWidth + margin && Math.abs(rel.z) < halfLength + margin
}
export function blockedByTruck(cars: readonly Car[], p: Point, r: number, previous?: Point) {
  for (const car of cars) {
    if (!inTruck(car, p, r)) continue
    // A parked truck can cover a returning survivor's saved position. Let
    // them walk out without creating a permanent trap.
    if (previous && inTruck(car, previous, r) && dist2(previous, car) <= dist2(p, car)) continue
    return true
  }
  return false
}
// Test both sets of local axes, so a moving truck cannot clip a parked one
// when their headings differ.
export function trucksOverlap(a: Car, b: Car) {
  if (dist2(a, b) > 25) return false
  const cos = Math.abs(Math.cos(a.yaw - b.yaw)),
    sin = Math.abs(Math.sin(a.yaw - b.yaw))
  const width = halfWidth * (1 + cos) + halfLength * sin
  const length = halfLength * (1 + cos) + halfWidth * sin
  const check = (c: Car, d: Car) => {
    const rel = local(d.x - c.x, d.z - c.z, c.yaw)
    return Math.abs(rel.x) < width && Math.abs(rel.z) < length
  }
  return check(a, b) && check(b, a)
}
// Opaque metal blocks shots and sight. The upper glass in the cab
// deliberately leaves its occupants visible and vulnerable.
const panels = [
  { x0: -0.93, x1: 0.93, z0: -2.26, z1: 2.17, y0: 0.22, y1: 0.94 },
  { x0: -0.88, x1: 0.88, z0: -0.93, z1: 0.44, y0: 1.715, y1: 1.81 },
  { x0: -0.9, x1: 0.9, z0: 0.83, z1: 2.16, y0: 0.9, y1: 1.45 },
  { x0: -0.87, x1: 0.87, z0: 0.38, z1: 0.5, y0: 0.9, y1: 1.73 },
]
export function truckRay(cars: readonly Car[], o: Vec, d: Vec, max: number) {
  let best = max
  for (const c of cars) {
    if (dist2(o, c) > (best + 2.6) ** 2) continue
    const origin = { ...local(o.x - c.x, o.z - c.z, c.yaw), y: o.y - c.y }
    const dir = { ...local(d.x, d.z, c.yaw), y: d.y }
    for (const box of panels) best = Math.min(best, rayBox(origin, dir, box, best))
  }
  return best
}
