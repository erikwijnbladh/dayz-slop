import * as T from 'three'
import { clamp, dist2, random, TAU } from '../sim/math.ts'
import type { Vec } from '../sim/math.ts'
import type { Impact } from '../sim/world.ts'
import { isGun } from '../sim/items.ts'
import type { Message, View } from '../sim/state.ts'

// All contacts share one fixed-size instance buffer. The most recent burst wins
// when several rifles fire at once, with no scene nodes created per fragment.
const size = 320
const shades: Record<Impact, number[]> = {
  stone: [0x827d72, 0x64625b, 0xb4afa0, 0x958f86],
  wood: [0x96765a, 0xc0a37a, 0x977453, 0x69513d],
  soil: [0x7d694d, 0x635042, 0x524335, 0x998466],
  metal: [0xffe6a8, 0xffbb60, 0xe68830, 0xfff2d6],
  water: [0x96aeb3, 0xb9cacc, 0x849ca3, 0xe5edec],
}
function fragment() {
  return {
    at: new T.Vector3(),
    velocity: new T.Vector3(),
    color: new T.Color(),
    radius: 0,
    ratio: 1,
    gravity: 1,
    age: 0,
    life: 0,
    luminous: false,
  }
}
export class Effects {
  private pieces = Array.from({ length: size }, fragment)
  private batch = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshBasicMaterial(), size)
  private current = 0
  private count = 0
  private rand = random(4752)
  private shape = new T.Object3D()
  private color = new T.Color()
  private progress = 0
  private swimmer = ''
  constructor(scene: T.Scene) {
    this.batch.frustumCulled = false
    this.batch.visible = false
    this.batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.batch.setColorAt(0, this.color)
    this.batch.instanceColor!.setUsage(T.DynamicDrawUsage)
    scene.add(this.batch)
  }
  clear() {
    this.current = this.count = this.progress = 0
    this.swimmer = ''
    this.batch.visible = false
    for (const f of this.pieces) f.life = 0
  }
  private newPiece(
    point: Vec,
    color: number,
    radius: number,
    stretch: number,
    life: number,
    bright = false,
  ) {
    const p = this.pieces[this.current]
    this.current = (this.current + 1) % size
    if (!p.life) this.count++
    p.at.copy(point)
    p.color.set(color)
    p.radius = radius
    p.ratio = stretch
    p.gravity = 11
    p.luminous = bright
    p.age = 0
    p.life = life
    return p
  }
  private contact(at: Vec, surface: Impact, power: number, source?: Vec) {
    const rnd = this.rand
    const metal = surface === 'metal',
      water = surface === 'water',
      wood = surface === 'wood'
    const dir = source ? new T.Vector3().subVectors(source, at).normalize() : new T.Vector3()
    const n = Math.ceil((water ? 30 : metal ? 20 : 17) * power)
    for (let i = 0; i < n; i++) {
      const spark = metal || (surface === 'stone' && i < 3 && power === 1)
      const speed = (0.8 + rnd() * (spark ? 5 : water ? 2.12 : 1.75)) * Math.sqrt(power)
      const a = rnd() * TAU
      const palette = shades[spark ? 'metal' : surface]
      const f = this.newPiece(
        at,
        palette[Math.floor(rnd() * palette.length)],
        ((spark ? 0.008 : 0.015) + rnd() * (water ? 0.016 : 0.012)) * Math.sqrt(power),
        spark ? 4 + rnd() * 3 : wood ? 2.54 : water ? 1.95 : 1.22,
        spark ? 0.11 + rnd() * 0.154 : 0.26 + 0.24 * rnd(),
        spark,
      )
      f.at.addScaledVector(dir, 0.019)
      f.at.y += 0.04
      f.velocity.set(Math.sin(a), 0.3 + rnd() * (water ? 1.56 : 1.03), Math.cos(a))
      if (water) {
        f.velocity.x *= 0.46
        f.velocity.z *= 0.46
      }
      f.velocity.addScaledVector(dir, spark ? 0.96 : 0.44).multiplyScalar(speed)
      if (!spark && i % 4 === 0) {
        f.radius *= 1.87
        f.velocity.multiplyScalar(0.47)
        f.gravity = 2.2
      }
    }
  }
  event(e: Message, v: View, third: boolean) {
    if (!e.point) return
    if (e.kind === 'impact' && dist2(v.player, e) < 155 ** 2) {
      this.contact(e.point, e.surface ?? 'soil', e.weapon && isGun(e.weapon) ? 1 : 0.44, e.origin)
    }
    if (
      e.kind !== 'shot' ||
      !e.origin ||
      (!third && v.player.id === e.actor) ||
      dist2(v.player, e) > 174 ** 2
    )
      return
    const dir = new T.Vector3().subVectors(e.point, e.origin).normalize()
    const at = new T.Vector3().copy(e.origin).addScaledVector(dir, e.weapon === 'pistol' ? 0.65 : 1.24)
    at.y -= 0.28
    at.x -= dir.z * 0.118
    at.z += dir.x * 0.118
    for (let j = 0; j < 7; j++) {
      const flare = this.newPiece(
        at,
        j % 2 ? 0xffcd6c : 0xfff6d5,
        0.025 + this.rand() * 0.029,
        j === 0 ? 3.86 : 1.86,
        0.064,
        true,
      )
      flare.gravity = 0
      flare.velocity
        .set(this.rand() - 0.5, this.rand() - 0.5, this.rand() - 0.5)
        .addScaledVector(dir, 1.35)
    }
  }
  update(view: View, dt: number, day: number) {
    const p = view.player
    if (p.swimming && p.hp > 0 && p.moving > 0.3) {
      if (this.swimmer !== p.id || p.walked < this.progress - 1.6) {
        this.progress = p.walked
        this.swimmer = p.id
      }
      if (p.walked >= this.progress) {
        const s = Math.floor(p.walked / 0.66) % 2 ? 1 : -1
        this.contact(
          {
            x: p.x + 0.45 * Math.sin(p.yaw) + s * 0.27 * Math.cos(p.yaw),
            y: 0.01,
            z: p.z - 0.45 * Math.cos(p.yaw) + s * 0.27 * Math.sin(p.yaw),
          },
          'water',
          0.24,
        )
        this.progress = p.walked + 0.66
      }
    } else this.swimmer = ''
    if (!this.count) {
      this.batch.visible = false
      return
    }
    const o = this.shape,
      b = this.batch
    b.count = 0
    for (const f of this.pieces) {
      if (!f.life) continue
      // Render at least one frame on devices slower than the flash duration.
      const step = f.age ? dt : Math.min(dt, 0.024)
      f.age += step
      if (f.age >= f.life) {
        f.life = 0
        this.count--
        continue
      }
      f.velocity.y -= step * f.gravity
      f.at.addScaledVector(f.velocity, step)
      const k = clamp(1 - f.age / f.life)
      const r = f.radius * Math.sqrt(k)
      o.scale.set(r, r, r * f.ratio)
      o.position.copy(f.at)
      o.lookAt(f.at.x + f.velocity.x, f.at.y + f.velocity.y, f.at.z + f.velocity.z)
      o.updateMatrix()
      this.color.copy(f.color).multiplyScalar(f.luminous ? 0.35 + 1.24 * k : 0.19 + 0.81 * day)
      b.setColorAt(b.count, this.color)
      b.setMatrixAt(b.count++, o.matrix)
    }
    b.visible = b.count > 0
    b.instanceColor!.needsUpdate = true
    b.instanceMatrix.needsUpdate = true
  }
}
