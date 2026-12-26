import * as T from 'three'
import { HALF, Model, PI } from './geometry.ts'
import type { Materials } from './geometry.ts'
import { human, outfit } from './actors.ts'
import { carModel } from './structures.ts'
import type { Car, View } from '../sim/state.ts'
import type { World } from '../sim/world.ts'
import { deltaAngle, dist2, mix, offset } from '../sim/math.ts'

const radius = 0.374
function tyre(m: Materials) {
  const part = new Model(m)
  const axle: [number, number, number] = [0, 0, HALF]
  part.cylinder(0, 0, 0, radius, radius, 0.266, 0x1e1e1b, 'plain', axle, 22)
  part.cylinder(0, 0, 0, 0.239, 0.239, 0.286, 0x696b5b, 'plain', axle, 18)
  part.cylinder(0, 0, 0, 0.189, 0.189, 0.291, 0x454738, 'plain', axle, 14)
  part.cylinder(0, 0, 0, 0.085, 0.085, 0.329, 0x31332b, 'plain', axle)
  for (let i = 0; i < 6; i++) {
    const a = (PI * i) / 3
    part.cylinder(
      0,
      Math.sin(a) * 0.142,
      Math.cos(a) * 0.142,
      0.031,
      0.031,
      0.302,
      0x21211e,
      'plain',
      axle,
      7,
    )
    part.cylinder(
      0,
      Math.sin(a) * 0.063,
      Math.cos(a) * 0.063,
      0.013,
      0.013,
      0.34,
      0x74746b,
      'plain',
      axle,
      5,
    )
  }
  for (let i = 0; i < 22; i++) {
    const a = (PI * i) / 11
    part.box(0, Math.sin(a) * radius, Math.cos(a) * radius, 0.244, 0.056, 0.017, 0x2d2c28, 'plain', [
      -a,
      0,
      0,
    ])
  }
  return part.finish(false)
}

function seated(m: Materials, driver: boolean) {
  const rig = human(m, 1, false)
  rig.root.position.set(driver ? -0.41 : 0.41, 0.777, -0.195)
  rig.body.rotation.x = -0.028
  rig.legs.forEach((l) => (l.root.visible = false))
  for (const [k, limb] of rig.arms.entries()) {
    const s = k * 2 - 1
    limb.root.rotation.set(driver ? 0.852 : 0.089, 0, s * 0.056)
    limb.joint.rotation.set(driver ? 1.16 : 0.91, 0, -s * 0.52)
    if (driver) {
      // Local elbow positions keep the shoulders clear of the seat.
      const bend = new T.Vector3(s * 0.241, 0.194, -0.151).sub(limb.root.position)
      limb.root.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), bend.normalize())
    }
  }
  return rig
}
function steeringWheel(m: Materials) {
  const a = new Model(m)
  a.torus(0, 0, 0, 0.168, 0.017, 0x1e1e1b)
  a.box(0, 0, 0, 0.317, 0.039, 0.023, 0x383a35)
  a.box(0, -0.093, 0, 0.029, 0.136, 0.013, 0x3a3b33)
  a.box(0, 0, 0.014, 0.096, 0.065, 0.044, 0x272925)
  a.box(0, 0, 0.038, 0.047, 0.018, 0.006, 0x78776b)
  const hub = new T.Group()
  hub.rotation.x = -0.414
  hub.position.set(-0.41, 1.122, -0.527)
  hub.add(a.finish(false))
  return hub
}
function lights(m: Materials) {
  const group = new Model(m)
  for (const s of [-1, 1]) {
    group.box(s * 0.66, 0.74, -2.235, 0.41, 0.19, 0.018, 0xffedb5, 'lamp')
    group.box(s * 0.66, 0.76, 2.235, 0.412, 0.153, 0.018, 0xee3416, 'lamp')
  }
  return group.finish(false)
}

// The cab, seated models, driver's camera and lamps all use the same local
// transform. Wheel rotation only advances on simulation ticks, including online.
export class Truck {
  root: T.Group
  private wheels: T.Group[] = []
  private occupants: ReturnType<typeof seated>[]
  private lamps: T.Group
  private wheel: T.Group
  private dials: T.Group[] = []
  private lastTime = -1
  private previousYaw = 0
  private steering = 0
  constructor(m: Materials) {
    this.root = carModel(m, true)
    this.root.rotation.order = 'YXZ'
    const wheel = tyre(m)
    for (const z of [-1.34, 1.34])
      for (const x of [-0.866, 0.866]) {
        const o = wheel.clone()
        o.rotation.order = 'YXZ'
        o.position.set(x, 0.36, z)
        this.wheels.push(o)
        this.root.add(o)
      }
    const indicator = new Model(m)
    indicator.box(0, 0.015, 0, 0.005, 0.043, 0.004, 0xff7241, 'lamp')
    for (const x of [-0.49, -0.33]) {
      const needle = indicator.finish(false)
      needle.position.set(x, 1.136, -0.606)
      this.dials.push(needle)
      this.root.add(needle)
    }
    this.occupants = [seated(m, true), seated(m, false)]
    this.lamps = lights(m)
    this.wheel = steeringWheel(m)
    this.root.add(this.wheel)
    this.root.add(...this.occupants.map((o) => o.root), this.lamps)
    this.root.traverse((o) => {
      o.castShadow = false
    })
  }
  update(c: Car, view: View, w: World, far: number, inside: boolean) {
    const p = view.player
    const d = dist2(c, p)
    this.root.visible = d < far * far
    const dt = view.time - this.lastTime
    this.lastTime = view.time
    if (!this.root.visible) return
    const ahead = offset(c, c.yaw, 0, 1.52),
      back = offset(c, c.yaw, 0, -1.52)
    const slope = Math.atan2(w.ground(ahead.x, ahead.z) - w.ground(back.x, back.z), 3.04)
    this.root.position.set(c.x, c.y + 0.03, c.z)
    this.root.rotation.set(slope, -c.yaw, 0, 'YXZ')
    if (dt > 0 && dt < 0.5) {
      const turn =
        Math.abs(c.speed) > 0.08
          ? T.MathUtils.clamp((deltaAngle(this.previousYaw, c.yaw) / dt / c.speed) * 2.7, -0.49, 0.49)
          : 0
      this.steering = mix(this.steering, turn, 1 - Math.exp(-dt * 12))
      this.wheels.forEach((wheel, i) => {
        if (i < 2) wheel.rotation.y = -this.steering
        wheel.rotation.x = (wheel.rotation.x - (c.speed * dt) / radius) % (PI * 2)
      })
    }
    this.previousYaw = c.yaw
    const driver = c.driver === p.id ? p : view.others.find((o) => o.id === c.driver)
    this.lamps.visible = !!driver?.light
    for (const [i, id] of [c.driver, c.passenger].entries()) {
      const { root, head } = this.occupants[i]
      root.visible = !!id && d < 92 ** 2
      head.visible = !(inside && p.id === id)
      if (root.visible) {
        const person = id === p.id ? p : view.others.find((o) => o.id === id)
        if (person) outfit(this.occupants[i], person, true)
      }
    }
    if (c.driver && d < 92 ** 2) {
      const turn = -this.steering * 1.65
      this.wheel.children[0].rotation.z = turn
      const { arms, body } = this.occupants[0]
      for (const [i, arm] of arms.entries()) {
        // Transform the rim grip point into the elbow's local frame.
        const grip = new T.Vector3(i ? 0.158 : -0.158, 0.057, 0)
          .applyQuaternion(this.wheel.children[0].quaternion)
          .applyQuaternion(this.wheel.quaternion)
          .add(this.wheel.position)
          .sub(this.occupants[0].root.position)
          .applyQuaternion(body.quaternion.clone().invert())
          .sub(arm.root.position)
          .applyQuaternion(arm.root.quaternion.clone().invert())
          .sub(arm.joint.position)
        arm.joint.scale.y = grip.length() / 0.304
        arm.joint.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), grip.normalize())
      }
    }
    this.dials[0].rotation.z = 2.08 - Math.abs(c.speed) * 0.18
    this.dials[1].rotation.z = 2.08 - c.fuel * 0.0416
  }
  driverView(cam: T.PerspectiveCamera, driver: boolean, yaw: number, pitch: number) {
    cam.position
      .set(driver ? -0.41 : 0.41, 1.455, -0.218)
      .applyQuaternion(this.root.quaternion)
      .add(this.root.position)
    cam.rotation.set(pitch, -yaw, 0, 'YXZ')
    cam.quaternion.premultiply(this.root.quaternion)
  }
  headlights(lamp: T.SpotLight) {
    lamp.position.set(0, 0.83, -2.38).applyQuaternion(this.root.quaternion).add(this.root.position)
    lamp.target.position.set(0, 0.018, -15).applyQuaternion(this.root.quaternion).add(this.root.position)
  }
}
