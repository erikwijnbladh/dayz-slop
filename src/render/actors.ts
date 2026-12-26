import * as T from 'three'
import { Model, HALF, PI, paintSurface } from './geometry.ts'
import type { Materials } from './geometry.ts'
import { weapon } from './arms.ts'
import { punch, greeting } from './gesture.ts'
import { Distant } from './distant.ts'
import { bearing, clamp, deltaAngle, dist2 } from '../sim/math.ts'
import { armbands, isArmband } from '../sim/state.ts'
import type { Animal, Survivor, View, Peer, Player } from '../sim/state.ts'
import type { Weapon } from '../sim/items.ts'
import { isGun } from '../sim/items.ts'

const shoe = 0x292620,
  slate = 0x353934
const blood = 0x5a221c
const coats = [0xa99b7f, 0x645c4e, 0x3c5355, 0xa86137, 0x65594b, 0x4c4946]
const trousers = [0x454947, 0x4a4b41, 0x3c3931, 0x434d52, 0x293134, 0x574836]

function face(m: Materials, skin: number, infected: boolean) {
  const a = new Model(m)
  const tone = infected ? [0x978777, 0x746c5d, 0x8e836f][skin % 3] : 0xb08564
  const hair = [0x382f25, 0x312c29, 0x545044][skin % 3]
  const dark = infected ? 0x462e29 : 0x684d3e
  a.pipe([0, 0.015, 0], [0, 0.132, -0.023], 0.064, tone, 'plain', 0.075)
  a.ellipse(0, 0.163, -0.017, 0.108, 0.13, 0.115, tone)
  a.ellipse(0, 0.115, -0.058, 0.083, 0.086, 0.084, tone)
  a.ellipse(0, 0.136, -0.137, 0.022, 0.035, 0.025, tone, 'plain', [0.32, 0, 0], true)
  a.ellipse(0, 0.095, -0.128, 0.045, infected ? 0.021 : 0.008, 0.014, infected ? 0x291e1a : dark)
  if (infected) {
    a.ellipse(-0.023, 0.06, -0.116, 0.016, 0.027, 0.014, blood)
    a.ellipse(-0.044, 0.074, -0.102, 0.017, 0.041, 0.018, blood)
    a.ellipse(-0.016, 0.087, -0.139, 0.021, 0.005, 0.006, 0xc3b9a2)
    a.pipe([0.052, 0.241, -0.102], [0.021, 0.18, -0.127], 0.005, blood)
    a.pipe([0.031, 0.179, -0.131], [0.049, 0.133, -0.128], 0.005, blood)
  }
  for (const s of [-1, 1]) {
    a.ellipse(0.101 * s, 0.139, -0.039, 0.021, 0.036, 0.022, tone)
    a.ellipse(0.047 * s, 0.162, -0.115, 0.034, 0.023, 0.014, dark)
    a.ellipse(0.045 * s, 0.162, -0.126, 0.013, 0.008, 0.007, infected ? 0xb7b194 : 0xcac1ad)
    a.ellipse(0.044 * s, 0.161, -0.132, 0.005, 0.006, 0.003, infected ? 0x55452f : 0x161a17)
    a.pipe([0.016 * s, 0.185, -0.133], [0.075 * s, 0.195, -0.113], 0.009, hair)
    a.ellipse(0.061 * s, 0.122, -0.106, 0.028, 0.022, 0.019, tone)
  }
  if (!infected) {
    a.ellipse(0, 0.189, 0.018, 0.146, 0.169, 0.15, 0x3a413a)
    a.ellipse(0, 0.236, -0.038, 0.145, 0.096, 0.144, 0x43493e)
    a.box(0, 0.195, -0.146, 0.212, 0.031, 0.13, 0x292f28, 'plain', [-0.2, 0, 0])
    a.ellipse(0, 0.062, -0.115, 0.084, 0.066, 0.042, slate)
  } else if (skin === 2 || skin === 5) {
    a.ellipse(0, 0.234, -0.025, 0.117, 0.086, 0.126, skin === 2 ? 0x363937 : 0x7d543a)
    a.cylinder(0, 0.209, -0.022, 0.123, 0.123, 0.046, skin === 2 ? 0x2a2923 : 0x674832)
  } else {
    a.ellipse(0, 0.241, 0.001, 0.109, 0.068, 0.107, hair)
    a.ellipse(0, 0.18, 0.062, 0.1, 0.095, 0.052, hair)
  }
  return a.finish()
}
function torso(m: Materials, skin: number, infected: boolean) {
  const a = new Model(m)
  const cloth = infected ? coats[skin] : 0x535f4f
  const tone = new T.Color(cloth)
  const shade = tone.clone().multiplyScalar(0.62)
  a.ellipse(0, 0.243, 0, 0.208, 0.306, 0.13, cloth)
  a.pipe([0, 0.046, 0], [0, 0.445, -0.022], 0.16, cloth, 'plain', 0.194, 10)
  a.ellipse(0, 0.435, -0.016, 0.244, 0.124, 0.145, cloth)
  a.ellipse(0, 0.056, 0, 0.185, 0.126, 0.136, trousers[skin])
  a.cylinder(0, 0.113, 0, 0.172, 0.177, 0.055, shoe, 'plain', undefined, 12)
  a.box(0, 0.115, -0.18, 0.075, 0.047, 0.015, 0x665d46)
  a.cylinder(0, 0.49, -0.02, 0.132, 0.117, 0.113, shade)
  a.box(0, 0.32, -0.196, 0.012, 0.39, 0.016, shade)
  for (const s of [-1, 1]) {
    a.box(s * 0.113, 0.356, -0.161, 0.105, 0.119, 0.047, shade, 'plain', [0, -s * 0.38, 0.01])
    a.box(s * 0.113, 0.393, -0.17, 0.111, 0.023, 0.058, cloth, 'plain', [0, -s * 0.38, 0])
    a.pipe([0.029 * s, 0.435, -0.184], [0.089 * s, 0.532, -0.11], 0.026, shade)
  }
  if (infected) {
    for (let i = 0; i < 6; i++)
      a.ellipse(
        -0.048 + Math.sin(i * 3.1 + skin) * 0.065,
        0.468 - i * 0.039,
        -0.188,
        0.02 + 0.007 * Math.cos(i),
        0.027,
        0.023,
        blood,
        'plain',
        undefined,
        true,
      )
    a.ellipse(0.136, 0.477, -0.103, 0.057, 0.046, 0.054, 0x603329, 'plain', undefined, true)
    if (skin === 3) {
      a.cylinder(0, 0.27, 0, 0.191, 0.184, 0.037, 0xb4a584)
      a.cylinder(0, 0.208, 0, 0.184, 0.181, 0.019, 0xaba689)
    }
  } else {
    // Hood and shoulder straps.
    a.ellipse(0, 0.511, 0.054, 0.182, 0.123, 0.169, 0x434c41)
    for (const s of [-1, 1])
      a.box(0.133 * s, 0.372, -0.154, 0.035, 0.28, 0.05, 0x444732, 'plain', [0.13, 0, 0])
  }
  return a.finish()
}
function packModel(m: Materials) {
  const a = new Model(m)
  a.box(0, 0.28, 0.22, 0.355, 0.49, 0.211, 0x4e533d)
  a.ellipse(0, 0.494, 0.244, 0.189, 0.105, 0.137, 0x57593d)
  a.box(0, 0.284, 0.33, 0.324, 0.212, 0.121, 0x5a5b44)
  a.box(0, 0.374, 0.39, 0.337, 0.062, 0.025, 0x626346)
  a.cylinder(0, 0.062, 0.277, 0.089, 0.089, 0.458, 0x736c58, 'plain', [0, 0, HALF])
  for (const s of [-1, 1]) {
    a.box(0.118 * s, 0.334, 0.406, 0.035, 0.309, 0.031, 0x302d22)
    a.box(0.118 * s, 0.351, 0.429, 0.04, 0.031, 0.019, 0x686b55)
    a.box(0.18 * s, 0.272, 0.227, 0.098, 0.244, 0.161, 0x41452e)
    a.box(0.121 * s, 0.465, 0.126, 0.044, 0.154, 0.272, 0x363c2c, 'plain', [0.14, 0, 0])
    a.torus(0.137 * s, 0.059, 0.275, 0.093, 0.014, shoe, 'plain', [0, HALF, 0])
  }
  a.box(0.223, 0.312, 0.271, 0.027, 0.063, 0.078, 0xe56e2b)
  return a.finish()
}
function vestModel(m: Materials) {
  const a = new Model(m)
  for (const s of [-1, 1]) {
    a.box(0, 0.325, s * 0.161, 0.366, 0.347, 0.117, 0x383c36)
    for (const k of [-1, 1])
      a.box(k * 0.132, 0.477, s * 0.103, 0.069, 0.156, 0.095, 0x3e4543, 'plain', [-s * 0.52, 0, 0])
    for (let n = 0; n < 4; n++) a.box(0, 0.189 + n * 0.069, s * 0.224, 0.33, 0.02, 0.018, 0x525651)
  }
  a.box(0, 0.427, -0.229, 0.136, 0.053, 0.014, 0x252825)
  for (let n = -1; n <= 1; n++) {
    a.box(n * 0.102, 0.222, -0.265, 0.088, 0.145, 0.081, 0x505344)
    a.box(n * 0.102, 0.254, -0.309, 0.096, 0.054, 0.024, 0x5f6252)
    a.box(n * 0.102, 0.237, -0.327, 0.021, 0.022, 0.009, 0x2a2a27)
  }
  return a.finish()
}
function limb(m: Materials, side: number, arm: boolean, skin: number, infected: boolean) {
  const main = arm ? (infected ? coats[skin] : 0x59604d) : trousers[skin],
    dark = new T.Color(main).multiplyScalar(0.71)
  const length = arm ? 0.31 : 0.422
  const upper = new Model(m)
  upper.ellipse(0, 0, 0, arm ? 0.081 : 0.091, arm ? 0.091 : 0.105, arm ? 0.082 : 0.095, main)
  upper.pipe([0, 0, 0], [0, -length, 0], arm ? 0.085 : 0.099, main, 'plain', arm ? 0.062 : 0.068, 9)
  upper.ellipse(0, -length, 0, 0.065, 0.074, 0.066, dark)
  if (arm) {
    upper.box(0.072 * side, -0.125, 0, 0.035, 0.133, 0.105, dark)
    if (!infected) upper.pipe([0, -0.209, 0], [0, -0.164, 0], 0.078, 0x994e2a, 'plain', 0.077)
  } else {
    upper.box(0.082 * side, -0.204, 0, 0.055, 0.169, 0.137, dark)
    upper.box(0.089 * side, -0.142, 0, 0.056, 0.038, 0.153, main)
  }
  const lower = new Model(m)
  if (arm) {
    const glove = infected ? 0x907b66 : 0x352e25
    lower.pipe([0, 0.01, 0], [0, -0.24, 0], 0.068, main, 'plain', 0.046, 9)
    lower.ellipse(0, -0.234, 0, 0.049, 0.043, 0.054, dark)
    lower.ellipse(0, -0.291, -0.013, 0.044, 0.079, 0.04, glove)
    for (let i = 0; i < 4; i++) {
      const bend = infected ? -0.055 : -0.027
      lower.pipe(
        [-0.03 + 0.019 * i, -0.308, 0],
        [-0.03 + 0.021 * i, -0.381 + Math.abs(i - 2) * 0.012, bend],
        0.012,
        glove,
        'plain',
        0.008,
        5,
      )
    }
    lower.pipe([-0.028 * side, -0.269, -0.008], [-0.068 * side, -0.322, -0.04], 0.017, glove)
    if (infected) lower.ellipse(0, -0.301, -0.037, 0.041, 0.044, 0.027, blood)
  } else {
    lower.pipe([0, 0, 0], [0, -0.344, 0], 0.069, main, 'plain', 0.058, 9)
    lower.ellipse(0, -0.085, 0.009, 0.071, 0.104, 0.076, main)
    lower.ellipse(0, -0.314, 0, 0.07, 0.111, 0.072, shoe)
    lower.box(0, -0.415, -0.053, 0.14, 0.056, 0.255, 0x1e1e1b)
    lower.ellipse(0, -0.371, -0.069, 0.071, 0.061, 0.137, 0x342e26)
    for (let i = 0; i < 4; i++)
      lower.box(0, -0.373 + i * 0.02, -0.102 + i * 0.009, 0.091, 0.012, 0.024, 0x54493b)
  }
  const root = upper.finish(),
    joint = lower.finish()
  root.add(joint)
  joint.position.y = -length
  root.position.set(side * (arm ? 0.211 : 0.103), arm ? 0.441 : 0.008, 0)
  return { root, joint }
}
export function human(m: Materials, skin: number, infected: boolean) {
  const root = new T.Group(),
    body = torso(m, skin, infected),
    head = face(m, skin, infected)
  head.position.set(0, 0.539, -0.039)
  body.add(head)
  root.add(body)
  const arms = [],
    legs = []
  const bands = new T.MeshLambertMaterial()
  const pack = infected ? null : packModel(m),
    vest = infected ? null : vestModel(m)
  if (pack && vest) body.add(pack, vest)
  for (const side of [-1, 1]) {
    const arm = limb(m, side, true, skin, infected)
    if (!infected) {
      const strip = new T.Mesh(new T.CylinderGeometry(0.089, 0.081, 0.107, 12), bands)
      strip.position.set(0, -0.139, 0)
      arm.root.add(strip)
    }
    body.add(arm.root)
    arms.push(arm)
    const leg = limb(m, side, false, skin, infected)
    root.add(leg.root)
    legs.push(leg)
  }
  const mount = new T.Group()
  mount.position.set(0.131, 0.342, -0.36)
  body.add(mount)
  return { root, body, head, arms, legs, mount, bands, pack, vest }
}
export function outfit(rig: ReturnType<typeof human>, e: Peer | Player, inside = false) {
  const band = isArmband(e.band) ? e.band : 'Olive'
  rig.bands.color.set(armbands[band])
  if (rig.vest) rig.vest.visible = 'bag' in e ? !!e.bag.armor : e.vest
  if (rig.pack) {
    rig.pack.visible = !inside
    const large = 'bag' in e ? !!e.bag.pack : e.pack
    rig.pack.scale.setScalar(large ? 1.15 : 0.8)
    rig.pack.position.set(0, large ? 0 : 0.086, large ? 0.035 : 0.078)
  }
}
function deer(m: Materials) {
  const root = new T.Group()
  const a = new Model(m),
    brown = 0x81573b,
    light = 0xaf8663,
    dark = 0x423629
  a.ellipse(0, 0.879, 0, 0.247, 0.317, 0.625, brown)
  a.ellipse(0, 0.78, -0.146, 0.189, 0.215, 0.41, light)
  a.pipe([0, 0.85, -0.394], [0, 1.298, -0.694], 0.205, brown, 'plain', 0.118)
  a.ellipse(0, 1.287, -0.739, 0.132, 0.14, 0.228, brown)
  a.ellipse(0, 1.231, -0.905, 0.081, 0.093, 0.141, light)
  a.ellipse(0, 1.253, -1.001, 0.062, 0.047, 0.055, dark)
  a.ellipse(0, 0.95, 0.544, 0.071, 0.141, 0.129, 0xc8b69b)
  const legs: T.Group[] = []
  for (const s of [-1, 1]) {
    a.ellipse(s * 0.111, 1.31, -0.812, 0.021, 0.023, 0.037, 0x291f16)
    a.ellipse(s * 0.132, 1.411, -0.62, 0.043, 0.135, 0.062, light, 'plain', [0.52, 0, -s * 0.61])
    a.pipe([s * 0.06, 1.351, -0.711], [s * 0.23, 1.666, -0.47], 0.021, 0xb59871, 'plain', 0.012)
    a.pipe([s * 0.185, 1.56, -0.56], [s * 0.248, 1.738, -0.617], 0.015, 0xb59871, 'plain', 0.006)
    for (const sign of [-1, 1]) {
      const leg = new Model(m)
      leg.pipe([0, 0, 0], [0, -0.34, 0.056 * sign], 0.083, brown, 'plain', 0.039)
      leg.pipe([0, -0.34, 0.056 * sign], [0, -0.774, 0], 0.036, light, 'plain', 0.025)
      leg.box(0, -0.78, -0.03, 0.065, 0.083, 0.122, dark)
      const group = leg.finish()
      group.position.set(s * 0.115, 0.83, sign * 0.383)
      root.add(group)
      legs.push(group)
    }
  }
  root.add(a.finish())
  return { root, legs }
}
function shadowBlob() {
  const map = paintSurface(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31)
    g.addColorStop(0, '#000000b5')
    g.addColorStop(1, '#00000000')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
  })
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1.47, 1.47),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  )
  mesh.rotation.x = -HALF
  return mesh
}
interface Rig {
  group: T.Group
  body?: ReturnType<typeof human>
  deer?: ReturnType<typeof deer>
  phase: number
  shadow: T.Mesh
  gun?: Weapon
  timeDead: number
  id: string
  appearance: string
}
export class Actors {
  m: Materials
  scene: T.Scene
  rigs = new Map<string, Rig>()
  blob = shadowBlob()
  distant: Distant
  pool = new Map<string, Rig[]>()
  weapons = new Map<Weapon, T.Group>()
  projection = new T.Matrix4()
  frustum = new T.Frustum()
  bounds = new T.Sphere(new T.Vector3(), 1.52)
  constructor(scene: T.Scene, m: Materials) {
    this.scene = scene
    this.m = m
    this.distant = new Distant(m, scene)
  }
  private create(
    id: string,
    skin: number,
    kind: 'deer' | 'infected' | 'survivor',
    entity: Animal | Survivor,
  ) {
    const appearance = kind + (kind === 'infected' ? skin : '')
    let rig = this.pool.get(appearance)?.pop()
    if (!rig) {
      const group = new T.Group(),
        shadow = this.blob.clone()
      rig = { id, appearance, group, phase: 0, shadow, timeDead: 0 }
      if (kind === 'deer') {
        rig.deer = deer(this.m)
        group.add(rig.deer.root)
      } else {
        rig.body = human(this.m, skin, kind === 'infected')
        group.add(rig.body.root)
      }
      // The sun map is cached for static surfaces. A separate footprint
      // follows the actor to avoid frozen silhouettes on the ground.
      group.traverse((o) => (o.castShadow = false))
      group.add(shadow)
      shadow.position.y = 0.045
    }
    const group = rig.group
    rig.id = id
    rig.timeDead = 0
    rig.phase = 0
    group.visible = true
    group.position.set(entity.x, entity.y, entity.z)
    group.rotation.y = -entity.yaw
    this.scene.add(group)
    this.rigs.set(id, rig)
    return rig
  }
  private pose(r: Rig, e: Animal | Player | Peer, dt: number, time: number) {
    const infected = 'kind' in e
    const swim = !infected && e.swimming
    const speed = infected ? e.speed : e.moving
    const dead = e.hp <= 0
    const crouch = !infected && e.stance === 'crouch',
      prone = !infected && e.stance === 'prone'
    // A respawn or another saved session can reuse a rig across the island.
    const warp = dist2(r.group.position, e) > 5 ** 2
    const factor = warp ? 1 : 1 - Math.exp(-dt * 22)
    const run = clamp(speed / 4.5),
      stride = clamp(speed / 1.35)
    r.phase += dt * (2.45 + 7 * run) * stride
    r.group.position.lerp(new T.Vector3(e.x, e.y, e.z), factor)
    const fishing = !infected && e.cast
    const facing = fishing ? bearing(e, fishing) : e.yaw
    r.group.rotation.y += deltaAngle(r.group.rotation.y, -facing) * factor
    r.timeDead = dead ? Math.min(r.timeDead + dt, 0.56) : 0
    const fall = clamp(r.timeDead * 2)
    const base = infected && e.kind === 'deer' ? r.deer!.root : r.body!.root
    base.rotation.x = swim ? -0.89 : prone ? -1.49 : fall * 1.52
    base.position.y = swim ? 0.354 : prone ? 0.19 : fall * 0.167
    r.shadow.visible = !swim
    if (r.deer) {
      r.deer.legs.forEach(
        (l, i) => (l.rotation.x = Math.sin(r.phase + (i === 0 || i === 3 ? 0 : PI)) * stride * 0.71),
      )
      base.position.y += Math.abs(Math.sin(r.phase)) * run * 0.076
      return
    }
    const { head, arms, legs, body, mount } = r.body!
    body.rotation.x = infected
      ? -0.17 - run * 0.165 + Math.sin(time * 3 + e.id) * 0.06 + e.hit * 2.35
      : swim
        ? 0.115
        : prone
          ? 0.43 + e.pitch * 0.24
          : fishing
            ? -0.06
            : -0.065 + e.pitch * 0.45
    body.rotation.z = infected ? Math.cos(r.phase) * 0.046 + 0.041 : 0
    body.position.y =
      (prone ? 0.04 : dead ? 0.22 : crouch ? 0.633 : 0.888) +
      Math.abs(Math.cos(r.phase)) * 0.044 * stride
    head.rotation.x = infected
      ? 0.08 + Math.sin(time * 3 + e.id) * 0.062
      : swim
        ? 0.83
        : prone
          ? 1 + e.pitch * 0.48
          : e.pitch * 0.56
    head.rotation.z = infected ? 0.18 * Math.sin(e.id * 0.857) : 0
    for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1,
        phase = r.phase + i * PI
      const angle = Math.cos(phase) * stride
      const leg = legs[i],
        arm = arms[i]
      leg.root.position.y = body.position.y + 0.01
      leg.root.rotation.x = angle * (0.43 + 0.33 * run) + (crouch ? 0.856 : 0.045) + (dead ? -0.09 : 0)
      leg.joint.rotation.x =
        -0.14 - (crouch ? 1.46 : 0) - Math.max(0, Math.sin(phase)) * (0.39 + 0.72 * run) * stride
      leg.root.rotation.z = side * 0.073
      arm.root.rotation.z = side * (infected ? 0.16 + 0.08 * Math.sin(phase) : 0.06)
      if (infected) {
        const strike = e.mode === 'strike' ? Math.sin((e.timer / 0.43) * PI) : 0
        arm.root.rotation.x = 0.24 + 0.91 * run + 0.21 * side - angle * 0.49 + strike * 0.91
        arm.joint.rotation.x = 0.31 + 0.23 * Math.sin(time * 2.7 + side)
      } else {
        const armed = fishing || e.gun !== 'hands'
        arm.joint.rotation.z = 0
        arm.root.rotation.x = armed ? (i ? 0.52 : 0.89) : 0.22 - angle * 0.5
        arm.root.rotation.z = armed ? side * 0.18 : side * 0.09
        arm.root.rotation.y = armed ? (i ? 0.21 : -0.53) : 0
        arm.joint.rotation.x = armed ? (i ? 1.75 : 1.04) : 0.34
        if (armed && !isGun(e.gun)) arm.root.rotation.x += e.attack * 0.91
        if (fishing) {
          arm.root.rotation.set(i ? 0.47 : 0.94, i ? 0.18 : -0.56, 0)
          arm.joint.rotation.set(i ? 1.73 : 0.96, 0, 0)
        } else if (swim) {
          arm.root.rotation.set(1.38 + Math.sin(phase) * 1.6, 0.086, side * 0.77)
          arm.joint.rotation.x = 0.63 + Math.sin(phase) * 0.22
          leg.root.rotation.x = 0.11 + Math.sin(phase) * 0.31
        } else if (e.waving && !dead && i === 0) {
          const amount = greeting(e)
          arm.root.rotation.set(0.16 * amount, 0, -1.89 * amount)
          arm.joint.rotation.set(0.17, 0, (-1.26 + Math.sin(e.waving * 10) * 0.39) * amount)
        } else if (!armed && !dead && !prone) {
          const jab = punch(e, i === 0)
          arm.root.rotation.set(
            0.59 + jab * 1.14 - angle * 0.12,
            side * (0.21 + jab * 0.087),
            side * (0.17 - jab * 0.14),
          )
          arm.joint.rotation.set(1.86 - jab * 1.78, 0, -side * 0.19)
        }
      }
    }
    if (!infected) {
      outfit(r.body!, e)
      mount.visible = !swim && !dead && !fishing
      if (r.gun !== e.gun) {
        r.gun = e.gun
        mount.clear()
        if (r.gun !== 'hands') {
          if (!this.weapons.has(r.gun)) this.weapons.set(r.gun, weapon(this.m, r.gun))
          mount.add(this.weapons.get(r.gun)!.clone())
        }
      }
      mount.rotation.set((e.waving ? -0.63 : 0) + e.pitch * 0.51 + e.attack * 0.22, e.aim ? 0 : 0.1, 0)
      mount.position.y = 0.335 + (e.aim ? 0.086 : 0) - Math.min(0.11, e.reloading * 0.22)
    }
  }
  update(view: View, third: boolean, dt: number, camera: T.PerspectiveCamera, lean: boolean) {
    const keep = new Set<string>()
    this.distant.begin()
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.projection)
    const threshold = Math.min(138, ((lean ? 24 : 43) * 70) / camera.fov)
    const add = (e: Animal | Player | Peer) => {
      const isAnimal = 'kind' in e
      const id = (isAnimal ? 'mob:' : 'person:') + e.id
      if (!isAnimal && e.car >= 0) return
      this.bounds.center.set(e.x, e.y + 0.84, e.z)
      const d = dist2(e, view.player)
      if (!this.frustum.intersectsSphere(this.bounds)) return
      if (e.hp > 0 && d > threshold ** 2) {
        this.distant.add(e, view.time)
        return
      }
      if (e.hp <= 0 && d > (threshold + 8) ** 2) return
      keep.add(id)
      const rig =
        this.rigs.get(id) ?? this.create(id, isAnimal ? e.skin : 1, isAnimal ? e.kind : 'survivor', e)
      this.pose(rig, e, dt, view.time)
    }
    for (const animal of view.animals) add(animal)
    for (const survivor of view.others) add(survivor)
    if (third) add(view.player)
    this.distant.finish()
    for (const [id, r] of this.rigs) {
      if (keep.has(id)) continue
      this.scene.remove(r.group)
      this.rigs.delete(id)
      let pool = this.pool.get(r.appearance)
      if (!pool) this.pool.set(r.appearance, (pool = []))
      if (pool.length < 10) pool.push(r)
      else {
        r.body?.mount.clear()
        r.group.traverse((o) => {
          if (o instanceof T.Mesh && o !== r.shadow) o.geometry.dispose()
        })
      }
    }
  }
}
