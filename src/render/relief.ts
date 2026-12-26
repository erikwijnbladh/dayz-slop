import * as T from 'three'
import { Model, labelPlane, paintSurface } from './geometry.ts'
import type { Materials, XYZ } from './geometry.ts'
import { signage } from './structures.ts'
import { clamp, dist2, TAU } from '../sim/math.ts'
import type { View } from '../sim/state.ts'

function crate(m: Materials) {
  const box = new Model(m)
  box.box(0, 0.1, 0, 1.64, 0.18, 1.47, 0x93724d, 'wood')
  box.box(0, 0.68, 0, 1.5, 1.06, 1.34, 0xb14a1c, 'jacket')
  box.box(0, 1.24, 0, 1.53, 0.1, 1.39, 0xd18d35, 'metal')
  for (const s of [-1, 1]) {
    for (const i of [-1, 1]) {
      box.box(s * 0.52, 0.7, i * 0.687, 0.086, 1.29, 0.041, 0x332f23)
      box.box(s * 0.52, 0.56, i * 0.715, 0.14, 0.12, 0.038, 0x917044)
      box.box(s * 0.77, 0.7, i * 0.43, 0.045, 1.29, 0.085, 0x34362b)
    }
    box.box(s * 0.52, 1.32, 0, 0.086, 0.055, 1.37, 0x302d22)
    box.box(0, 1.32, s * 0.43, 1.55, 0.055, 0.092, 0x302d22)
    box.box(0.77 * s, 0.69, 0, 0.041, 0.43, 0.126, 0xe5dcbe)
    box.box(0.77 * s, 0.69, 0, 0.041, 0.124, 0.43, 0xe5dcbe)
  }
  const node = box.finish(false)
  const decal = signage('RELIEF', 'COAST GUARD', '#363e37')
  for (const s of [-1, 1])
    node.add(labelPlane(decal, 0.87, 0.367, 0, 0.79, s * 0.689, s === 1 ? 0 : Math.PI))
  return node
}
function chute(m: Materials) {
  const line = new Model(m)
  const fabric = new T.BufferGeometry()
  const coords: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const panels = 20,
    pieces = 4,
    rings = 9
  for (let j = 0; j <= panels * pieces; j++) {
    const angle = (j * TAU) / (panels * pieces)
    const panel = Math.floor(j / pieces)
    const seam = Math.sin(((j % pieces) * Math.PI) / pieces)
    const radius = 4.37 + 0.145 * seam
    const edge = 7.21 + 0.09 * seam
    const point = (r: number, h: number): XYZ => [Math.cos(angle) * r, h, Math.sin(angle) * r]
    if (j % pieces === 0 && j < panels * pieces) {
      const foot: XYZ = [Math.sign(Math.cos(angle)) * 0.52, 1.31, Math.sign(Math.sin(angle)) * 0.43]
      line.pipe(foot, point(radius, edge), 0.016, 0x5d5037, 'plain', 0.009, 4)
    }
    for (let i = 0; i <= rings; i++) {
      const a = 0.063 + ((Math.PI / 2 - 0.063) * i) / rings
      const color = new T.Color((panel + 1) % 5 < 2 ? 0xe2d6ad : 0xc9511e)
      coords.push(...point(Math.sin(a) * radius, edge + 3.45 * Math.cos(a)))
      color.multiplyScalar((0.57 + 0.42 * seam) * (0.96 + 0.19 * Math.cos(angle)))
      colors.push(color.r, color.g, color.b)
      const idx = j * (rings + 1) + i
      if (j && i) indices.push(idx - 1, idx, idx - rings - 1, idx - rings - 1, idx - rings - 2, idx - 1)
    }
  }
  fabric.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  fabric.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  fabric.setIndex(indices)
  fabric.computeVertexNormals()
  const node = line.finish(false)
  node.add(new T.Mesh(fabric, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })))
  return node
}
export class Relief {
  rig = new T.Group()
  parachute: T.Group
  smoke = new T.Group()
  constructor(scene: T.Scene, m: Materials) {
    this.parachute = chute(m)
    this.rig.add(crate(m), this.parachute)
    const map = paintSurface(96, 96, (c) => {
      const g = c.createRadialGradient(48, 48, 1, 48, 48, 47)
      g.addColorStop(0, '#fff')
      g.addColorStop(0.4, '#ffffffa1')
      g.addColorStop(1, '#ffffff00')
      c.fillStyle = g
      c.fillRect(0, 0, 96, 96)
    })
    for (let i = 0; i < 20; i++)
      this.smoke.add(
        new T.Sprite(
          new T.SpriteMaterial({
            map,
            color: i % 3 === 0 ? 0xc13617 : 0xe74619,
            depthWrite: false,
            transparent: true,
          }),
        ),
      )
    scene.add(this.rig, this.smoke)
  }
  update(view: View) {
    const c = view.caches.find((o) => o.model === 'airdrop')
    this.rig.visible = false
    this.smoke.visible = false
    if (!c || !c.lands || dist2(c, view.player) > 290 ** 2) return
    const t = c.lands - view.time
    const sway = clamp(t / 2)
    this.rig.visible = true
    this.rig.position.set(
      c.x + Math.max(0, t) * 0.67 + Math.sin(t * 1.1) * sway * 0.56,
      c.y + Math.max(0, t) * 4.37,
      c.z + sway * Math.sin(t * 0.64) * 0.89,
    )
    this.rig.rotation.z = sway * 0.069 * Math.sin(t * 1.3 + 0.38)
    this.rig.rotation.y = sway * t * 0.19
    this.parachute.visible = t > -0.8
    if (this.parachute.visible) {
      this.parachute.scale.y = clamp((t + 0.8) * 1.25)
      this.parachute.rotation.z = -clamp(-t) * 1.26
    }
    if (t > 0 || t < -180) return
    this.smoke.visible = true
    this.smoke.position.set(c.x + 0.79, c.y + 0.19, c.z + 0.45)
    for (let i = 0; i < this.smoke.children.length; i++) {
      const puff = this.smoke.children[i] as T.Sprite
      const phase = (i / this.smoke.children.length - t * 0.14) % 1
      puff.position.set(
        phase * (3.74 + Math.sin(i - t) * 0.53),
        phase * 9.5,
        phase * (Math.cos(i + t * 0.42) * 0.89 + 0.44),
      )
      puff.scale.setScalar(0.54 + phase * 4.32)
      puff.material.opacity =
        Math.pow(1 - phase, 1.26) * 0.82 * clamp((-t - 7 * phase) * 3) * clamp((180 + t) * 0.25)
    }
  }
}
