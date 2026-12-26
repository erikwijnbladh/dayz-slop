import * as T from 'three'
import { flatten, HALF, labelPlane, Model, PI } from './geometry.ts'
import type { Materials, XYZ } from './geometry.ts'
import { building, carModel, container, doorModel, signage } from './structures.ts'
import { mast, relay } from '../sim/world.ts'
import { Relief } from './relief.ts'
import { harbour, fishingBoat } from './harbour.ts'
import type { World } from '../sim/world.ts'
import { dist2, mix, offset, random } from '../sim/math.ts'
import type { Point } from '../sim/math.ts'
import type { View, Cache, Fire } from '../sim/state.ts'

function tower(m: Materials, height: number) {
  const a = new Model(m)
  const base = height * 0.072
  const p = (n: number, y: number): XYZ => {
    const f = 1 - (0.86 * y) / height
    return [Math.sin(n * HALF + PI * 0.25) * base * f, y, Math.cos(n * HALF + PI * 0.25) * base * f]
  }
  for (let i = 0; i < 14; i++) {
    const lo = (i * height) / 14,
      hi = ((i + 1) * height) / 14,
      col = i % 4 < 2 ? 0xa63727 : 0xd9d3bb
    for (let n = 0; n < 4; n++) {
      a.pipe(p(n, lo), p(n, hi), 0.118, col, 'plain', 0.1, 5)
      a.pipe(p(n, lo), p(n + 1, lo), 0.086, col, 'plain', 0.086, 4)
      a.pipe(p(n, lo), p(n + 1, hi), 0.059, col, 'plain', 0.059, 4)
      a.pipe(p(n, hi), p(n + 1, lo), 0.059, col, 'plain', 0.059, 4)
    }
  }
  for (let k = 0; k < 4; k++) {
    const y = height * (0.73 + 0.06 * k)
    a.box(-0.25, y, 1.12, 2.38, 0.1, 0.11, 0x787777)
    a.pipe([-0.55, y, 1.12], [-0.55, y + 1.23, 1.12], 0.059, 0x7d7a71)
    a.cylinder(1.09, y, 1, 0.76, 0.53, 0.42, 0xcac9b9, 'plain', [HALF, 0, 0])
  }
  a.pipe([0, height, 0], [0, height + 4, 0], 0.064, 0x383938)
  return a.finish()
}
function siteProps(m: Materials, w: World, add: (o: T.Group, p: Point) => void) {
  const silos = [
    [-21, 417, 2.9],
    [193, 266, 3],
    [203, 266, 3],
    [270, -10, 3],
    [278, -10, 3],
    [-304, 229, 2.7],
    [-310, 229, 2.7],
  ]
  for (const [x, z, r] of silos) {
    const a = new Model(m)
    a.cylinder(0, 6, 0, r, r, 13.3, 0xe6e5d6, 'plaster', undefined, 20)
    a.cylinder(0, 13.7, 0, 0.54, r + 0.18, 2.1, 0x8e755f, 'metal', undefined, 20)
    for (let i = 1; i <= 6; i++)
      a.cylinder(0, i * 2, 0, r + 0.04, r + 0.04, 0.14, 0x746e64, 'plain', undefined, 20)
    for (const s of [-1, 1]) a.box(0.36 * s, 6, r + 0.12, 0.073, 14, 0.084, 0x878270)
    for (let i = 0; i < 31; i++) a.box(0, i * 0.41, r + 0.12, 0.75, 0.054, 0.084, 0x696052)
    const group = a.finish()
    group.position.set(x, w.ground(x, z), z)
    add(group, { x, z })
  }
  const station = new Model(m)
  station.box(0, 1.1, 0, 2.05, 2.2, 0.9, 0x434d4a)
  station.box(0, 1.35, 0.47, 1.79, 1.36, 0.1, 0x282e2e)
  station.box(0, 1.55, 0.55, 1.2, 0.42, 0.09, 0xb0ab7c)
  for (let j = 0; j < 6; j++)
    station.cylinder(
      -0.7 + j * 0.28,
      1,
      0.56,
      0.091,
      0.092,
      0.15,
      j % 3 ? 0x858780 : 0xd75227,
      'plain',
      [HALF, 0, 0],
    )
  station.box(0, 2.22, 0, 2.28, 0.13, 1.14, 0xd18c35)
  const console = station.finish()
  console.add(
    labelPlane(signage('SKARN  104.7', 'VHF TRANSMITTER', '#443f2f'), 1.64, 0.52, 0, 0.39, 0.511),
  )
  console.position.set(relay.x, w.ground(relay.x, relay.z), relay.z)
  add(console, relay)
  const light = new Model(m)
  for (let i = 0; i < 6; i++)
    light.cylinder(
      0,
      i * 3 + 1.5,
      0,
      3.54 - i * 0.24,
      3.78 - i * 0.24,
      3,
      i % 2 ? 0xab3425 : 0xdbd6c6,
      'plain',
      undefined,
      20,
    )
  light.cylinder(0, 18, 0, 3.34, 3.15, 0.42, 0x242824)
  light.cylinder(0, 19.5, 0, 1.83, 1.83, 2.8, 0xe2c588, 'lamp')
  light.cylinder(0, 21.5, 0, 0.24, 2.72, 1.62, 0x612b24)
  const lightHouse = light.finish()
  lightHouse.position.set(509, w.ground(509, 19), 19)
  add(lightHouse, { x: 509, z: 19 })
}
interface Block {
  group: T.Group
  anchor: Point
  distance: number
}
export class Town {
  scene: T.Scene
  world: World
  blocks: Block[] = []
  doors: ReturnType<typeof doorModel>[] = []
  towers: T.Mesh[] = []
  cars: T.Group[] = []
  dynamic = new Map<number, T.Object3D>()
  private models = new Map<number, string>()
  bag: T.Group
  flame: T.Group
  stash: T.Group
  boat: T.Group
  relief: Relief
  indicators: T.Mesh<T.BoxGeometry, T.MeshBasicMaterial>[] = []
  constructor(scene: T.Scene, m: Materials, w: World) {
    this.scene = scene
    this.world = w
    this.relief = new Relief(scene, m)
    for (let k = 0; k < 3; k++) {
      const light = new T.Mesh(new T.BoxGeometry(0.27, 0.094, 0.035), new T.MeshBasicMaterial())
      light.position.set(relay.x - 0.35 + k * 0.35, w.ground(relay.x, relay.z) + 1.55, relay.z + 0.612)
      scene.add(light)
      this.indicators.push(light)
    }
    const pieces = new Map<string, { center: Point; objects: T.Group[] }>()
    const add = (o: T.Group, p: Point) => {
      const x = Math.floor(p.x / 48) * 48 + 24,
        z = Math.floor(p.z / 48) * 48 + 24,
        k = x + '/' + z
      if (!pieces.has(k)) pieces.set(k, { center: { x, z }, objects: [] })
      pieces.get(k)!.objects.push(o)
    }
    const addDynamic = (group: T.Group, anchor: Point, distance = 165) => {
      scene.add(group)
      this.blocks.push({ group, anchor, distance })
    }
    for (const b of w.houses) {
      add(building(m, b), b)
      const door = doorModel(m, b)
      door.root.traverse((o) => (o.castShadow = false))
      this.doors.push(door)
      addDynamic(door.root, b, 100)
    }
    const cacheModels = new Map<string, T.Group>()
    for (const c of w.crates) {
      const code = c.model + (['cell', 'coil'].includes(c.kind) ? 'special' : '')
      let model = cacheModels.get(code)
      if (!model) {
        model = container(m, c)
        cacheModels.set(code, model)
      }
      const group =
        c.model === 'wreck' && c.kind !== 'starter' ? carModel(m, false, c.id) : model.clone()
      group.position.set(c.x, c.model === 'wreck' ? c.y - 0.14 : c.y - 0.06, c.z)
      group.rotation.y = -c.angle
      if (c.model === 'wreck') {
        group.rotation.x = (w.ground(c.x, c.z - 1.6) - w.ground(c.x, c.z + 1.6)) * 0.3
        group.rotation.z = 0.034 * Math.sin(c.id * 2)
      }
      add(group, c)
    }
    this.bag = container(m, { model: 'bag', kind: 'home' })
    const box = new Model(m)
    box.box(0, 0.222, 0, 1.08, 0.46, 0.74, 0x927c51, 'wood')
    box.box(0, 0.491, 0, 1.15, 0.115, 0.808, 0x697046, 'jacket')
    for (const s of [-1, 1]) {
      box.box(s * 0.35, 0.27, 0, 0.063, 0.563, 0.81, 0x34392c)
      box.box(0.566 * s, 0.351, 0.023, 0.04, 0.127, 0.21, 0x33352e)
      box.box(0, 0.296, s * 0.376, 0.137, 0.134, 0.036, 0x847554, 'metal')
      box.box(0, 0.491, s * 0.409, 0.25, 0.043, 0.033, 0xdbc485)
      for (let j = 0; j < 3; j++) box.box(0, 0.115 + j * 0.119, s * 0.373, 1.086, 0.011, 0.012, 0x403b2c)
    }
    this.stash = box.finish(false)
    const camp = new Model(m)
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * PI * 2
      camp.ellipse(
        Math.cos(a) * 0.54,
        0.1,
        Math.sin(a) * 0.54,
        0.225,
        0.21,
        0.19,
        0x5d5a50,
        'plain',
        undefined,
        true,
      )
      camp.pipe([Math.cos(a) * 0.48, 0.1, Math.sin(a) * 0.48], [0, 0.54, 0], 0.063, 0x533527, 'wood')
      camp.cylinder(
        Math.sin(a) * 0.16,
        0.33,
        Math.cos(a) * 0.16,
        0.02,
        0.168,
        0.42 + i * 0.067,
        i % 2 ? 0xff8024 : 0xfbb137,
        'lamp',
        [0.18, a, 0],
        6,
      )
    }
    this.flame = camp.finish(false)
    this.flame.add(new T.PointLight(0xff9d42, 9, 10))
    for (const well of w.wells) {
      const a = new Model(m)
      a.cylinder(0, 0.1, 0, 0.52, 0.62, 0.22, 0x979384, 'concrete')
      a.cylinder(0, 0.71, 0, 0.095, 0.16, 1.2, 0x3e6061)
      a.cylinder(0, 1.31, 0, 0.145, 0.145, 0.32, 0x3c5851)
      a.pipe([0, 1.42, 0], [0.45, 1.05, 0], 0.049, 0x53432f)
      a.pipe([0, 1.1, 0], [0, 1.1, 0.38], 0.054, 0x6d8078)
      a.pipe([0, 1.1, 0.38], [0, 0.97, 0.38], 0.054, 0x6d8078)
      const group = a.finish()
      group.position.set(well.x, well.y, well.z)
      add(group, well)
    }
    for (const fence of w.fences) {
      const a = new Model(m),
        n = Math.ceil(fence.size / 2.5),
        height = fence.wire ? 2.45 : 1.04
      const color = fence.wire ? 0x70716a : 0xc2b39e
      for (let i = 0; i <= n; i++)
        a.box(
          (i * fence.size) / n - fence.size / 2,
          height * 0.43,
          0,
          0.135,
          height * 1.35,
          0.135,
          color,
          fence.wire ? 'plain' : 'wood',
        )
      if (fence.wire) {
        for (let i = 0; i < 16; i++) a.box(0, 0.12 + i * 0.15, 0, fence.size, 0.017, 0.024, color)
        for (let i = 0; i < fence.size; i += 0.3)
          a.box(i - fence.size * 0.5, 1.2, 0, 0.018, 2.32, 0.014, color)
      } else {
        const rng = random(12)
        for (const y of [0.28, 0.84]) a.box(0, y, -0.086, fence.size, 0.098, 0.065, 0xafa68e, 'wood')
        for (let i = 0; i < fence.size; i += 0.198) {
          const h = 1.21 + rng() * 0.16
          if (rng() < 0.058) continue
          a.box(i - fence.size / 2, h * 0.45, 0, 0.161, h, 0.067, color, 'wood', [
            0,
            0,
            (rng() - 0.5) * 0.084,
          ])
        }
      }
      const group = a.finish()
      group.position.set(fence.x, fence.y, fence.z)
      group.rotation.y = fence.axis === 'x' ? 0 : HALF
      add(group, fence)
    }
    for (const p of w.poles) {
      const a = new Model(m)
      a.cylinder(0, 3.41, 0, 0.092, 0.157, 8.05, 0x826b50, 'bark')
      a.box(0, 7.17, 0, 2.28, 0.157, 0.151, 0x413a2e)
      for (const s of [-1, 1]) {
        a.pipe([0, 6.45, 0], [s * 0.86, 7.17, 0], 0.034, 0x292c26)
        a.box(s * 0.18, 5.25, 0, 0.11, 0.44, 0.32, 0x36382e)
      }
      for (const dx of [-0.98, -0.38, 0.38, 0.98]) {
        a.cylinder(dx, 7.31, 0, 0.061, 0.079, 0.26, 0x6a6859)
        const dest = p.follow
        if (dest) {
          const line = (t: number): XYZ => [
            dx + (dest.x - p.x) * t,
            7.43 + (dest.y - p.y) * t - (0.83 + dx * 0.17) * Math.sin(t * PI),
            t * (dest.z - p.z),
          ]
          for (let i = 0; i < 12; i++)
            a.pipe(line(i / 12), line((i + 1) / 12), 0.018, 0x25231e, 'plain', 0.018, 4)
        }
      }
      const group = a.finish()
      group.position.set(p.x, p.y, p.z)
      add(group, p)
    }
    for (const s of w.signs) {
      const a = new Model(m)
      const sign = signage(s.text, s.sub)
      a.box(0, 2.02, 0, 3.22, 1.17, 0.094, 0x453e31)
      for (const dx of [-1.12, 1.12]) a.box(dx, 1.12, -0.128, 0.134, 2.68, 0.14, 0x55554a, 'wood')
      const g = a.finish()
      g.add(labelPlane(sign, 3.19, 1.14, 0, 2.02, 0.054))
      g.position.set(s.x, s.y, s.z)
      g.rotation.y = PI - s.angle
      addDynamic(g, s, 164)
    }
    siteProps(m, w, add)
    harbour(m, w, add)
    this.boat = fishingBoat(m)
    this.boat.traverse((o) => (o.castShadow = false))
    addDynamic(this.boat, this.boat.position, 251)
    for (const [x, z, h] of [
      [mast.x, mast.z, 65],
      [8, 401, 36],
      [350, -94, 32],
      [-318, -217, 26],
    ]) {
      const group = tower(m, h)
      group.position.set(x, w.ground(x, z), z)
      const red = new T.Mesh(
        new T.SphereGeometry(0.31, 10, 6),
        new T.MeshBasicMaterial({ color: 0xff3717 }),
      )
      red.position.set(0, h + 4.05, 0)
      group.add(red)
      this.towers.push(red)
      addDynamic(group, { x, z }, 435)
    }
    for (const { objects, center } of pieces.values()) {
      const group = flatten(objects)
      addDynamic(group, center, 320)
    }
  }
  update(view: View, dt: number, m: Materials, far: number) {
    const p = view.player
    this.relief.update(view)
    const lamps = [view.signal.cell, view.signal.coil, view.signal.online]
    this.indicators.forEach((lamp, k) => {
      lamp.visible = dist2(p, relay) < 53 ** 2
      lamp.material.color.set(
        lamps[k] ? 0x9efd77 : k === 2 && view.signal.end && view.time % 0.8 < 0.52 ? 0xff8e45 : 0x482519,
      )
    })
    for (const b of this.blocks)
      b.group.visible = dist2(p, b.anchor) < Math.min(b.distance, far + 36) ** 2
    if (this.boat.visible) {
      this.boat.position.y = Math.sin(view.time * 1.25) * 0.089
      this.boat.rotation.x = Math.sin(view.time * 1.52 + 0.6) * 0.035 - 0.038
      this.boat.rotation.z = Math.sin(view.time * 1.1) * 0.012
    }
    for (const [i, d] of this.doors.entries()) {
      d.pivot.rotation.y = mix(d.pivot.rotation.y, view.open[i] ? -1.48 : 0, 1 - Math.exp(-dt * 12))
    }
    for (const t of this.towers) t.visible = view.signal.online || view.time % 2.1 < 0.52
    for (const c of view.cars) {
      let obj = this.cars[c.id]
      if (!obj) {
        obj = carModel(m, true)
        obj.traverse((o) => (o.castShadow = false))
        this.cars[c.id] = obj
        this.scene.add(obj)
        obj.position.set(c.x, c.y, c.z)
        obj.rotation.y = -c.yaw
        obj.rotation.order = 'YXZ'
      }
      obj.visible = dist2(c, p) < far * far
      if (!obj.visible) continue
      const ahead = offset(c, c.yaw, 0, 1.52),
        back = offset(c, c.yaw, 0, -1.52)
      const slope = Math.atan2(
        this.world.ground(ahead.x, ahead.z) - this.world.ground(back.x, back.z),
        3.04,
      )
      obj.position.set(c.x, c.y + 0.03, c.z)
      obj.rotation.y = -c.yaw
      obj.rotation.x = slope
    }
    const keep = new Set<number>()
    const entities: (Cache | Fire)[] = [...view.caches, ...view.fires]
    for (const obj of entities) {
      if ('model' in obj && (obj.model === 'static' || obj.model === 'airdrop')) continue
      keep.add(obj.id)
      const kind = 'model' in obj ? obj.model : 'fire'
      let node = this.dynamic.get(obj.id)
      if (!node || kind !== this.models.get(obj.id)) {
        if (node) this.scene.remove(node)
        node =
          kind === 'stash' ? this.stash.clone() : 'model' in obj ? this.bag.clone() : this.flame.clone()
        node.traverse((o) => (o.castShadow = false))
        this.scene.add(node)
        this.dynamic.set(obj.id, node)
        this.models.set(obj.id, kind)
      }
      node.position.set(obj.x, obj.y + 0.03, obj.z)
      const d = dist2(p, obj)
      node.visible = d < 90 ** 2
      if (!('model' in obj)) {
        node.scale.y = 0.97 + Math.sin(view.time * 11) * 0.1
        const light = node.children[node.children.length - 1] as T.PointLight
        light.visible = d < 30 ** 2
        light.intensity = 8.5 + Math.sin(view.time * 19) * 0.65 + Math.cos(view.time * 7.8) * 0.45
      }
    }
    for (const [id, obj] of this.dynamic)
      if (!keep.has(id)) {
        this.scene.remove(obj)
        this.dynamic.delete(id)
        this.models.delete(id)
      }
  }
}
