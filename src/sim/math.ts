export interface Point {
  x: number
  z: number
}
export interface Vec extends Point {
  y: number
}
export const TAU = Math.PI * 2
export const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2
export const distance = (a: Point, b: Point) => Math.sqrt(dist2(a, b))
export const bearing = (a: Point, b: Point) => Math.atan2(b.x - a.x, a.z - b.z)
export const deltaAngle = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
export const ease = (t: number) => t * t * (3 - 2 * t)
export const smooth = (a: number, b: number, n: number) => ease(clamp((n - a) / (b - a)))
export function random(seed: number) {
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  next.state = () => seed
  return next
}
function hash(x: number, z: number) {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
export function noise(x: number, z: number) {
  const u = Math.floor(x),
    v = Math.floor(z),
    dx = ease(x - u),
    dz = ease(z - v)
  return mix(mix(hash(u, v), hash(u + 1, v), dx), mix(hash(u, v + 1), hash(u + 1, v + 1), dx), dz)
}
export function offset(p: Point, angle: number, right: number, forward: number): Point {
  return {
    x: p.x + Math.cos(angle) * right + Math.sin(angle) * forward,
    z: p.z + Math.sin(angle) * right - Math.cos(angle) * forward,
  }
}
export function dir(yaw: number, pitch: number): Vec {
  const m = Math.cos(pitch)
  return { x: Math.sin(yaw) * m, y: Math.sin(pitch), z: -Math.cos(yaw) * m }
}
export function segmentDistanceSquared(x: number, z: number, a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1))
  return (a.x + t * dx - x) ** 2 + (a.z + t * dz - z) ** 2
}

// An axis-aligned box and a broad phase shared between the renderer, local and network simulations.
export interface Box {
  x0: number
  z0: number
  x1: number
  z1: number
  y0: number
  y1: number
  door?: number
  surface?: 'wood' | 'stone' | 'metal'
}
export function rayBox(o: Vec, d: Vec, b: Box, reach: number) {
  const ix = 1 / (d.x || 1e-10),
    iy = 1 / (d.y || 1e-10),
    iz = 1 / (d.z || 1e-10)
  const tx0 = (b.x0 - o.x) * ix,
    tx1 = (b.x1 - o.x) * ix
  const tz0 = (b.z0 - o.z) * iz,
    tz1 = (b.z1 - o.z) * iz
  const ty0 = (b.y0 - o.y) * iy,
    ty1 = (b.y1 - o.y) * iy
  const near = Math.max(0, Math.min(tx0, tx1), Math.min(ty0, ty1), Math.min(tz0, tz1))
  const far = Math.min(reach, Math.max(tx0, tx1), Math.max(ty0, ty1), Math.max(tz0, tz1))
  return near <= far ? near : Infinity
}
export class Grid<T> {
  cells = new Map<number, T[]>()
  size: number
  constructor(size = 16) {
    this.size = size
  }
  add(v: T, x0: number, z0: number, x1 = x0, z1 = z0) {
    const s = this.size
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++)
      for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) {
        const key = i + 4096 * j
        let arr = this.cells.get(key)
        if (!arr) {
          arr = []
          this.cells.set(key, arr)
        }
        arr.push(v)
      }
  }
  query(x0: number, z0: number, x1: number, z1: number, fn: (v: T) => void) {
    const s = this.size
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++)
      for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) {
        const arr = this.cells.get(i + 4096 * j)
        if (arr) for (let k = 0; k < arr.length; k++) fn(arr[k])
      }
  }
}
