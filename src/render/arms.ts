import * as T from 'three'
import { Model, HALF, PI } from './geometry.ts'
import type { Materials, XYZ } from './geometry.ts'
import type { Weapon } from '../sim/items.ts'
import { guns, isGun } from '../sim/items.ts'
import type { Message, View } from '../sim/state.ts'
import { Gestures, greeting } from './gesture.ts'
import { clamp, mix } from '../sim/math.ts'

const steel = 0x535550,
  black = 0x222522,
  edge = 0x818582,
  blue = 0x303636,
  stock = 0xea9150

function pioneer(m: Materials, scope: boolean) {
  const a = new Model(m)
  // Side elevations in the rifle's local Z,Y plane.
  a.profile(
    [
      [-0.584, 0.011],
      [-0.567, -0.022],
      [-0.352, -0.039],
      [-0.107, -0.048],
      [-0.059, -0.049],
      [0.01, -0.032],
      [0.075, -0.061],
      [0.188, -0.062],
      [0.355, -0.16],
      [0.376, -0.157],
      [0.365, -0.035],
      [0.274, -0.015],
      [0.082, -0.007],
      [0.01, 0.018],
    ],
    0.049,
    0,
    0,
    0,
    stock,
    'stock',
    [0, -HALF, 0],
    0.006,
  )
  a.box(0, -0.093, 0.372, 0.059, 0.137, 0.016, black, 'rubber', [-0.072, 0, 0])
  a.pipe([0, 0.021, -0.077], [0, 0.021, -0.846], 0.0188, steel, 'steel', 0.0115, 18)
  a.pipe([0, 0.021, -0.836], [0, 0.021, -0.855], 0.0128, blue, 'steel', 0.0128, 18)
  a.pipe([0, 0.023, 0.061], [0, 0.023, -0.243], 0.027, blue, 'steel', 0.026, 18)
  a.pipe([0, 0.023, -0.097], [0, 0.023, -0.192], 0.0276, edge, 'steel', 0.0276, 18)
  a.pipe([0, 0.025, 0.071], [0, 0.025, 0.017], 0.023, steel, 'steel', 0.023, 16)
  a.pipe([0, 0.024, 0.077], [0, 0.024, 0.07], 0.019, black, 'steel', 0.019, 16)
  for (const z of [-0.235, -0.208, -0.081, -0.017, 0.043]) {
    a.pipe([0, 0.023, z], [0, 0.023, z - 0.004], 0.028, black, 'steel', 0.028, 16)
  }
  for (const z of [-0.552, -0.531]) {
    a.box(0, -0.002, z, 0.062, 0.047, 0.009, steel, 'steel')
    a.pipe([0, 0.02, z], [0, 0.02, z - 0.009], 0.02, blue, 'steel', 0.02)
  }
  a.box(0, -0.045, -0.111, 0.044, 0.036, 0.103, blue, 'steel')
  a.torus(0, -0.051, -0.017, 0.029, 0.0037, black, 'steel', [0, HALF, 0])
  a.box(0, -0.057, -0.014, 0.009, 0.029, 0.005, steel, 'steel', [0.29, 0, 0])
  for (const x of [-0.03, 0.03]) {
    a.box(x, -0.004, -0.354, 0.002, 0.006, 0.267, 0x542619)
    a.box(x, 0.01, -0.119, 0.005, 0.009, 0.161, black, 'steel')
    for (const z of [-0.497, -0.055]) {
      a.cylinder(x, -0.012, z, 0.005, 0.005, 0.006, edge, 'steel', [0, 0, HALF])
    }
  }
  a.pipe([0, 0.031, 0.027], [0.061, 0.014, 0.032], 0.007, edge, 'steel', 0.007, 12)
  a.pipe([0.061, 0.014, 0.032], [0.074, -0.021, 0.052], 0.008, steel, 'steel', 0.009, 12)
  a.ellipse(0.074, -0.026, 0.053, 0.015, 0.017, 0.017, steel, 'steel')
  a.box(0, 0.041, -0.782, 0.016, 0.028, 0.023, blue, 'steel')
  a.torus(0, 0.06, -0.782, 0.015, 0.0026, black, 'steel')
  a.box(0, 0.055, -0.782, 0.003, 0.014, 0.008, edge, 'steel')
  a.box(0, 0.062, -0.782, 0.0032, 0.0027, 0.006, 0xd94725, 'stripe')
  a.box(0, 0.048, -0.224, 0.032, 0.012, 0.048, steel, 'steel')
  for (const x of [-0.012, 0.012]) a.box(x, 0.056, -0.21, 0.009, 0.013, 0.013, black, 'steel')
  for (let i = 0; i < 6; i++) a.box(0, 0.054, -0.247 + i * 0.005, 0.024, 0.0012, 0.0016, edge, 'steel')
  a.box(0, 0.026, -0.426, 0.007, 0.008, 0.202, black, 'steel')
  if (scope) {
    for (const z of [-0.17, -0.017]) {
      a.box(0, 0.057, z, 0.043, 0.033, 0.026, black, 'steel')
      a.pipe([0, 0.083, z], [0, 0.083, z + 0.02], 0.031, steel, 'steel', 0.031, 18)
    }
    a.pipe([0, 0.083, -0.314], [0, 0.083, 0.05], 0.022, black, 'steel', 0.022, 18)
    a.pipe([0, 0.083, -0.256], [0, 0.083, -0.335], 0.022, blue, 'steel', 0.034, 18)
    a.pipe([0, 0.083, 0.013], [0, 0.083, 0.11], 0.024, black, 'steel', 0.034, 18)
    a.pipe([0, 0.083, 0.11], [0, 0.083, 0.113], 0.028, 0x2d4551, 'glass', 0.028, 18)
    for (let i = 0; i < 11; i++) a.torus(0, 0.083, 0.078 + i * 0.0022, 0.031, 0.0014, blue, 'rubber')
    a.cylinder(0, 0.114, -0.106, 0.02, 0.02, 0.031, blue, 'steel', undefined, 20)
  }
  return a.finish(false)
}
function pistol(m: Materials) {
  const a = new Model(m)
  a.profile(
    [
      [-0.21, 0.04],
      [-0.204, -0.012],
      [-0.078, -0.025],
      [-0.034, -0.04],
      [-0.019, -0.16],
      [0.042, -0.16],
      [0.009, -0.017],
      [0.015, 0.042],
    ],
    0.04,
    0,
    0,
    0,
    black,
    'rubber',
    [0, -HALF, 0],
    0.004,
  )
  a.box(0, 0.028, -0.092, 0.048, 0.045, 0.247, steel, 'steel')
  a.box(0, 0.016, -0.075, 0.049, 0.006, 0.201, black, 'steel')
  a.box(0.018, 0.035, -0.086, 0.02, 0.026, 0.067, black, 'steel')
  for (const s of [-1, 1]) {
    a.box(s * 0.02, -0.087, 0.002, 0.008, 0.095, 0.047, 0x75503e, 'grip', [-0.24, 0, 0])
    for (let i = 0; i < 8; i++)
      a.box(s * 0.024, 0.03, 0.021 - i * 0.005, 0.003, 0.029, 0.0022, blue, 'steel', [-0.14, 0, 0])
    a.box(s * 0.016, 0.055, 0.011, 0.012, 0.014, 0.014, black, 'steel')
    a.box(s * 0.016, 0.056, 0.019, 0.004, 0.004, 0.001, 0xf5ebca)
  }
  a.box(0, 0.057, -0.194, 0.005, 0.011, 0.018, black, 'steel')
  a.box(0, 0.059, -0.184, 0.004, 0.005, 0.002, 0xf08637, 'stripe')
  a.torus(0, -0.035, -0.055, 0.028, 0.0037, black, 'rubber', [0, HALF, 0])
  a.pipe([0, 0.029, -0.201], [0, 0.029, -0.223], 0.015, black, 'steel', 0.015, 16)
  return a.finish(false)
}
function carbine(m: Materials) {
  const a = new Model(m)
  a.box(0, 0.016, -0.082, 0.067, 0.083, 0.249, blue, 'steel')
  a.box(0, -0.028, -0.06, 0.062, 0.032, 0.23, black, 'rubber')
  a.box(0, -0.118, -0.142, 0.044, 0.175, 0.094, steel, 'steel', [0.19, 0, 0])
  a.box(0, -0.122, 0.023, 0.051, 0.157, 0.065, black, 'rubber', [-0.29, 0, 0])
  a.pipe([0, 0.015, 0], [0, 0.007, 0.32], 0.024, black, 'steel')
  a.box(0, -0.036, 0.25, 0.053, 0.129, 0.15, 0x45473c, 'rubber')
  a.pipe([0, 0.023, -0.18], [0, 0.023, -0.581], 0.045, 0x414436, 'rubber', 0.038)
  a.pipe([0, 0.023, -0.534], [0, 0.023, -0.793], 0.015, steel, 'steel', 0.014)
  a.pipe([0, 0.023, -0.764], [0, 0.023, -0.825], 0.024, blue, 'steel')
  for (let i = 0; i < 37; i++) a.box(0, 0.067, 0.01 - i * 0.015, 0.045, 0.014, 0.008, black, 'steel')
  for (const s of [-1, 1])
    for (let i = 0; i < 12; i++) {
      a.box(0.036 * s, 0.025, -0.224 - i * 0.028, 0.011, 0.024, 0.016, black, 'rubber')
    }
  a.box(0, 0.081, -0.04, 0.064, 0.03, 0.05, blue, 'steel')
  a.torus(0, 0.119, -0.055, 0.029, 0.006, black, 'steel')
  a.box(0, 0.119, -0.061, 0.003, 0.003, 0.003, 0xff6532, 'stripe')
  a.torus(0, 0.119, -0.581, 0.014, 0.0025, black, 'steel')
  a.box(0, 0.069, -0.579, 0.015, 0.078, 0.017, steel, 'steel')
  return a.finish(false)
}
export function weapon(m: Materials, type: Weapon, scope = false) {
  if (type === 'rifle') return pioneer(m, scope)
  if (type === 'carbine') return carbine(m)
  if (type === 'pistol') return pistol(m)
  const a = new Model(m)
  if (type === 'axe') {
    a.pipe([0, -0.21, 0.06], [0, 0.377, -0.141], 0.021, stock, 'stock', 0.026, 12)
    a.box(0, 0.312, -0.15, 0.077, 0.112, 0.156, 0x56514a, 'steel', [0.12, 0, 0])
    a.profile(
      [
        [-0.085, 0.372],
        [-0.23, 0.38],
        [-0.37, 0.437],
        [-0.361, 0.298],
        [-0.329, 0.229],
        [-0.221, 0.275],
        [-0.085, 0.269],
      ],
      0.054,
      0,
      0,
      0,
      0x716c5f,
      'steel',
      [0, -HALF, 0],
      0.009,
    )
    a.profile(
      [
        [-0.375, 0.436],
        [-0.367, 0.3],
        [-0.328, 0.224],
        [-0.309, 0.247],
        [-0.344, 0.313],
        [-0.35, 0.417],
      ],
      0.062,
      0,
      0,
      0,
      0xa9aba0,
      'steel',
      [0, -HALF, 0],
      0.002,
    )
    for (let n = 0; n < 6; n++)
      a.pipe(
        [0, -0.17 + n * 0.013, 0.045 - n * 0.004],
        [0, -0.162 + n * 0.013, 0.042 - n * 0.004],
        0.023,
        0x44332a,
        'rubber',
      )
  }
  if (type === 'knife') {
    a.pipe([0, -0.079, 0.062], [0, 0.047, -0.053], 0.019, 0x573a2a, 'stock')
    a.box(0, 0.037, -0.047, 0.048, 0.026, 0.088, steel, 'steel', [0.56, 0, 0])
    a.profile(
      [
        [-0.04, 0.067],
        [-0.255, 0.239],
        [-0.203, 0.146],
        [-0.083, 0.021],
      ],
      0.008,
      0,
      0,
      0,
      0xc0c0af,
      'steel',
      [0, -HALF, 0],
      0.001,
    )
  }
  return a.finish(false)
}
function sleeve(a: Model, from: XYZ, to: XYZ) {
  a.pipe(from, to, 0.09, 0x8b8e63, 'clothing', 0.049, 14)
  const b: XYZ = [mix(from[0], to[0], 0.88), mix(from[1], to[1], 0.88), mix(from[2], to[2], 0.88)]
  a.pipe(b, to, 0.057, 0x3c3a30, 'rubber', 0.051, 16)
  for (let i = 0; i < 4; i++) {
    const t = 0.52 + i * 0.069
    const c: XYZ = [mix(from[0], to[0], t), mix(from[1], to[1], t), mix(from[2], to[2], t)]
    a.ellipse(...c, 0.072, 0.062, 0.069, 0x737961, 'clothing', [0.11 * i, 0.23, 0])
  }
}
function gloves(m: Materials, gun: Weapon) {
  const a = new Model(m)
  const glove = 0x473e32,
    pad = 0x282924
  const support = gun === 'rifle' || gun === 'carbine'
  const right = 0.036
  sleeve(a, [0.24, -0.34, 0.28], [right, -0.089, 0.061])
  a.ellipse(right, -0.052, 0.026, 0.049, 0.069, 0.056, glove, 'grip', [0.33, 0.16, 0.03])
  a.ellipse(0.052, -0.05, 0.034, 0.033, 0.047, 0.043, pad, 'rubber')
  for (let i = 0; i < 4; i++) {
    const y = -0.029 - 0.018 * i
    a.pipe([0.044, y, 0.008], [0.013, y, -0.035], 0.013, glove, 'grip', 0.011)
    a.pipe([0.013, y, -0.035], [-0.018, y, -0.021], 0.011, pad, 'grip', 0.011)
    a.ellipse(0.041, y, 0.002, 0.014, 0.013, 0.014, pad, 'rubber')
  }
  a.pipe([0.023, -0.027, 0.049], [-0.021, 0.006, 0.018], 0.017, glove, 'grip')
  if (support) {
    const z = gun === 'rifle' ? -0.365 : -0.33
    sleeve(a, [-0.437, -0.39, 0.074], [-0.073, -0.079, z + 0.05])
    a.ellipse(-0.023, -0.055, z, 0.065, 0.044, 0.086, glove, 'grip', [-0.15, 0, 0.24])
    a.pipe([-0.058, -0.05, z + 0.031], [-0.036, -0.006, z - 0.059], 0.018, glove, 'grip')
    a.pipe([-0.065, -0.063, z + 0.036], [-0.058, -0.027, z - 0.021], 0.019, pad, 'rubber')
    a.pipe([-0.059, -0.032, z - 0.013], [-0.044, -0.016, z - 0.047], 0.02, glove, 'grip')
    a.ellipse(-0.036, -0.006, z - 0.056, 0.016, 0.018, 0.021, pad, 'rubber')
    for (let i = 0; i < 4; i++) {
      const dz = z - 0.049 + i * 0.027
      a.pipe([0.004, -0.071, dz], [0.045, -0.033, dz], 0.015, glove, 'grip', 0.014, 9)
      a.pipe([0.045, -0.033, dz], [0.035, 0.001 - i * 0.004, dz - 0.002], 0.014, pad, 'grip', 0.012, 10)
      a.ellipse(0.044, -0.033, dz, 0.014, 0.016, 0.015, pad, 'rubber')
    }
    a.pipe([-0.164, -0.145, z + 0.117], [-0.132, -0.122, z + 0.09], 0.063, 0x423e31, 'rubber', 0.056)
    a.cylinder(-0.138, -0.092, z + 0.112, 0.038, 0.038, 0.022, 0x262727, 'steel', [0.03, 0.17, -0.52])
    a.cylinder(-0.132, -0.082, z + 0.112, 0.031, 0.031, 0.022, 0x606966, 'glass', [0.03, 0.17, -0.52])
  } else if (gun === 'pistol') {
    sleeve(a, [-0.36, -0.31, 0.1], [-0.066, -0.114, 0.011])
    a.ellipse(-0.038, -0.079, -0.014, 0.061, 0.061, 0.054, glove, 'grip')
    a.pipe([-0.072, -0.084, -0.016], [-0.027, -0.006, -0.079], 0.014, pad, 'rubber')
  }
  return a.finish(false)
}
export class FirstPerson {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(54, 1, 0.014, 3)
  group = new T.Group()
  flash: T.Mesh
  flare = new T.PointLight(0xff9a32, 0, 1.75)
  upper = new T.HemisphereLight(0xe4eff7, 0xa79d89, 1.85)
  sun = new T.DirectionalLight(0xffeed9, 2.38)
  cache = new Map<string, T.Group>()
  current = ''
  gestures?: Gestures
  kick = 0
  swing = 0
  draw = 0
  m: Materials
  constructor(m: Materials) {
    this.m = m
    this.scene.add(this.upper, this.sun, this.group)
    this.sun.position.set(-1.5, 2.8, -1)
    this.flash = new T.Mesh(
      new T.IcosahedronGeometry(0.073, 0),
      new T.MeshBasicMaterial({ color: 0xffdd94, transparent: true, opacity: 0.9 }),
    )
    this.group.add(this.flash, this.flare)
  }
  reset() {
    this.kick = 0
    this.swing = 0
    this.draw = 0
  }
  event(e: Message) {
    if (e.kind === 'shot') this.kick = 1
    if (e.kind === 'swing') this.swing = 1
  }
  render(
    renderer: T.WebGLRenderer,
    v: View,
    aim: number,
    step: number,
    bob: number,
    day: number,
    motion: number,
    dt: number,
  ) {
    const p = v.player,
      type = p.gun,
      scoped = p.bag.scope && p.gun === 'rifle'
    const key = type + (scoped ? 'scope' : '')
    const shoot = isGun(type)
    if (this.current !== key) {
      for (const entry of this.cache.values()) entry.visible = false
      if (type !== 'hands' && !this.cache.has(key)) {
        const node = weapon(this.m, type, !!scoped)
        node.add(gloves(this.m, type))
        this.group.add(node)
        this.cache.set(key, node)
      }
      if (type !== 'hands') this.cache.get(key)!.visible = true
      this.group.visible = type !== 'hands'
      this.swing = 0
      this.draw = this.current ? 1 : 0
      this.current = key
    }
    const wide = renderer.domElement.width / renderer.domElement.height
    this.camera.aspect = wide
    this.camera.fov = wide < 1 ? 68 : 54
    this.camera.updateProjectionMatrix()
    this.upper.intensity = day * 1.72 + (p.light ? 1.1 : 0.63)
    this.sun.intensity = day * 2.35 + 0.44
    const sprint = p.moving > 5
    const long = type === 'rifle' || type === 'carbine'
    const free = type === 'hands'
    const sight = type === 'carbine' ? 0.119 : type === 'pistol' ? 0.059 : 0.062
    const salute = greeting(p)
    const activeAim = shoot ? aim : 0
    const reload = isGun(type) && p.reloading ? Math.sin(PI * (p.reloading / guns[type].reload)) : 0
    const swing = Math.sin(PI * this.swing)
    const walk = bob * motion * (1 - activeAim * 0.95)
    if ((free || salute) && !this.gestures) {
      this.gestures = new Gestures(this.m)
      this.scene.add(this.gestures.root)
    }
    this.gestures?.update(p, wide, walk, step, v.time, motion, this.draw)
    const x = (long ? 0.206 : type === 'pistol' ? 0.131 : 0.263) * clamp(wide * 0.72, 0.57, 1)
    const y = long ? -0.184 : type === 'pistol' ? -0.168 : -0.162
    const z = long ? -0.314 : type === 'pistol' ? -0.418 : -0.524
    const bobX =
      (Math.cos(step) * 0.011 * walk + Math.sin(v.time * 1.6) * 0.0028 * motion) * (1 - activeAim)
    const bobY =
      (Math.sin(step * 2) * 0.007 * walk + Math.sin(v.time * 2.4) * 0.003 * motion) * (1 - activeAim)
    this.group.position.set(
      mix(x, 0, activeAim) + bobX - swing * 0.231 - reload * 0.037,
      mix(y, -sight, activeAim) +
        bobY -
        this.draw * 0.34 -
        salute * 0.23 -
        reload * 0.105 -
        (sprint ? 0.043 : 0) +
        this.kick * 0.011 +
        swing * 0.062,
      z + this.kick * 0.068 - swing * 0.16 + reload * 0.054,
    )
    this.group.rotation.set(
      mix(long ? 0.026 : -0.018, 0, activeAim) -
        reload * 0.18 +
        this.kick * 0.137 -
        this.draw * 0.78 -
        salute * 0.5 -
        swing * 0.96,
      mix(long ? 0.145 : 0.135, 0, activeAim) + (sprint ? 0.38 : 0) + swing * 0.61,
      0.027 * (1 - activeAim) +
        Math.sin(step) * 0.028 * walk +
        reload * 0.72 -
        (sprint ? 0.24 : 0) +
        swing * 1.18,
      'YXZ',
    )
    this.flash.visible = this.kick > 0.68
    this.flash.position.set(0, 0.02, type === 'pistol' ? -0.27 : -0.887)
    this.flash.rotation.y = this.kick * 13
    this.flash.scale.z = 1.86
    this.flare.position.copy(this.flash.position)
    this.flare.intensity = 1.5 * this.kick ** 3
    this.kick = Math.max(0, this.kick - dt * 6.8)
    this.swing = Math.max(0, this.swing - dt * (type === 'axe' ? 1.65 : 3.26))
    this.draw = Math.max(0, this.draw - dt * 3.5)
    if (scoped && activeAim > 0.83) return
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(this.scene, this.camera)
    renderer.autoClear = true
  }
}
