import type { Point, Vec } from '../sim/math.ts'
import { bearing, distance, deltaAngle, dist2, smooth } from '../sim/math.ts'
import type { Car, View } from '../sim/state.ts'
import { eyePosition } from '../sim/state.ts'
import type { World } from '../sim/world.ts'

// Use the same walls, trees and doors as sight checks. A closed door muffles
// a nearby footstep, while opening it lets the full sound through.
export function spatial(v: View, w: World, source: Vec, range: number) {
  const p = v.player
  const d = distance(p, source)
  if (d >= range) return { gain: 0, pan: 0 }
  const visible = w.clear(eyePosition(p), source, v.open)
  const pan = Math.sin(deltaAngle(p.yaw, bearing(p, source))) * 0.88 * Math.min(d, 1)
  const gain = (1 - smooth(0, range, d)) / (1 + (d / (range * 0.35)) ** 2)
  return { gain: gain * (visible ? 1 : 0.29) * (p.car < 0 ? 1 : 0.57), pan }
}

export function engineSound(v: View, w: World, car: Car) {
  if (!car.driver || car.fuel <= 0) return
  const speed = Math.abs(car.speed)
  const { gain, pan } =
    v.player.car === car.id
      ? { gain: 0.82, pan: 0 }
      : spatial(v, w, { ...car, y: car.y + 1.05 }, 65 + Math.min(speed, 20) * 2)
  if (gain < 0.003) return
  return { pan, volume: gain * (0.069 + speed * 0.0016), frequency: 36 + speed * 2.21 }
}

interface Track extends Point {
  left: number
  time: number
}
export interface Footfall {
  pan: number
  volume: number
  rate: number
  splash: boolean
}
// Count actual motion between network samples. Standing still, receiving the
// same frame twice, or teleporting on respawn must not play another footstep.
export class Tracks {
  private positions = new Map<number | string, Track>()
  private last = -Infinity
  clear() {
    this.positions.clear()
    this.last = -Infinity
  }
  update(v: View, w: World, emit: (step: Footfall) => void) {
    if (v.time === this.last) return
    if (v.time < this.last || v.time - this.last > 0.75) this.clear()
    this.last = v.time
    if (!v.others.length && !v.animals.length && !this.positions.size) return
    const walk = (
      id: number | string,
      at: Vec,
      stride: number,
      reach: number,
      volume: number,
      rate: number,
      splash = false,
    ) => {
      if (dist2(v.player, at) >= reach * reach) return
      const t = this.positions.get(id)
      if (!t) {
        this.positions.set(id, { x: at.x, z: at.z, time: v.time, left: stride * 0.32 })
        return
      }
      const moved = distance(t, at)
      // Allow long video frames but do not bridge a teleport or a newly
      // audible target after it spent several seconds out of range.
      const dt = v.time - t.time
      t.left = dt > 0.6 || moved > 10 * dt + 0.3 ? stride * 0.32 : t.left - moved
      t.x = at.x
      t.z = at.z
      t.time = v.time
      if (t.left > 0) return
      t.left = Math.max(stride * 0.5, t.left + stride)
      const { gain, pan } = spatial(v, w, { x: at.x, y: at.y + (splash ? 1.34 : 0.5), z: at.z }, reach)
      if (gain * volume > 0.006) emit({ pan, volume: gain * volume, rate, splash })
    }
    for (const p of v.others) {
      if (p.hp <= 0 || p.car >= 0 || p.moving < 0.25) continue
      if (p.swimming) walk(p.id, p, 0.66, 26, 0.5, 1, true)
      else if (p.stance === 'prone') walk(p.id, p, 0.79, 4, 0.11, 0.74)
      else if (p.stance === 'crouch') walk(p.id, p, 1.2, 8, 0.21, 0.86)
      else if (p.moving > 5) walk(p.id, p, 1.79, 32, 0.56, 1.07)
      else walk(p.id, p, 1.55, 19, 0.44, 0.97)
    }
    for (const m of v.animals) {
      if (m.hp <= 0 || m.speed < 0.25 || dist2(m, v.player) > 24 ** 2) continue
      if (m.kind === 'deer') walk(m.id, m, m.speed > 2 ? 1.8 : 0.62, 21, 0.33, 1.37)
      else if (m.speed > 2) walk(m.id, m, 1.26, 24, 0.41, 0.71)
      else walk(m.id, m, 0.72, 12, 0.24, 0.66)
    }
    for (const [id, track] of this.positions) {
      if (v.time - track.time > 0.6) this.positions.delete(id)
    }
  }
}
