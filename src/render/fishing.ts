import * as T from 'three'
import { HALF, Model } from './geometry.ts'
import type { Materials, XYZ } from './geometry.ts'
import { bearing, dist2, offset } from '../sim/math.ts'
import type { Survivor, View } from '../sim/state.ts'

const poleTip: XYZ = [0, 0.023, -2.62]
function makeRod(m: Materials) {
  const rod = new Model(m)
  rod.pipe([0, 0, 0.32], [0, 0, -0.46], 0.022, 0xd19a59, 'stock', 0.017)
  for (const z of [-0.46, -0.4, -0.037, 0.012, 0.25, 0.31])
    rod.pipe([0, 0, z], [0, 0, z + 0.036], 0.024, 0x353934, 'rubber')
  rod.pipe([0, 0, -0.45], [0, 0, -1.47], 0.017, 0x574833, 'plain', 0.011)
  rod.pipe([0, 0, -1.47], poleTip, 0.012, 0x4a514c, 'plain', 0.0065)
  for (const z of [-0.54, -1.16, -1.59, -1.94, -2.38, -2.59]) {
    rod.pipe([0, 0.005, z], [0, 0.005, z - 0.045], 0.016, 0xe49d51)
    rod.torus(0, -0.012, z, 0.018, 0.0039, 0xcacfc9)
  }
  rod.box(0, -0.058, -0.118, 0.022, 0.122, 0.032, 0x45473c)
  rod.pipe([0, -0.113, -0.084], [0, -0.113, -0.219], 0.051, 0x525b52)
  rod.pipe([0, -0.113, -0.159], [0, -0.113, -0.203], 0.053, 0xcca659)
  rod.pipe([-0.091, -0.113, -0.119], [0, -0.113, -0.119], 0.012, 0xb7bdb9)
  rod.pipe([-0.09, -0.113, -0.119], [-0.09, -0.172, -0.056], 0.014, 0x404039)
  return rod.finish(false)
}

function makeFloat(m: Materials) {
  const bob = new Model(m)
  bob.ellipse(0, 0.04, 0, 0.066, 0.105, 0.066, 0xff682f, 'stripe')
  bob.cylinder(0, 0.085, 0, 0.056, 0.069, 0.028, 0xf5ebca, 'stripe')
  bob.cylinder(0, 0.171, 0, 0.012, 0.014, 0.14, 0xffac55, 'stripe')
  return bob.finish(false)
}

const segments = 12
function makeSet(scene: T.Scene, rod: T.Group, bob: T.Group) {
  const root = new T.Group()
  const lineGeo = new T.BufferGeometry()
  const pts = new T.Float32BufferAttribute(new Float32Array((segments + 1) * 3), 3)
  pts.setUsage(T.DynamicDrawUsage)
  lineGeo.setAttribute('position', pts)
  const line = new T.Line(
    lineGeo,
    new T.LineBasicMaterial({ color: 0xe6e1ba, transparent: true, opacity: 0.6 }),
  )
  line.frustumCulled = false
  const ripple = new T.Mesh(
    new T.RingGeometry(0.94, 1, 44),
    new T.MeshBasicMaterial({
      color: 0xd9f4e3,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  )
  ripple.rotation.x = -HALF
  root.add(rod, bob, line, ripple)
  scene.add(root)
  return { root, rod, bob, ripple, pts }
}

// The pole follows the angler's shoulders while the float stays at the cast
// point. Looking around should never drag the hook back onto land.
export class Fishing {
  private scene: T.Scene
  private pole: T.Group
  private buoy: T.Group
  private sets: ReturnType<typeof makeSet>[] = []
  private tip = new T.Vector3()
  constructor(scene: T.Scene, m: Materials) {
    this.scene = scene
    this.pole = makeRod(m)
    this.buoy = makeFloat(m)
  }
  update(view: View) {
    let count = 0
    const time = view.time
    const render = (p: Survivor) => {
      const cast = p.cast
      if (!cast || !p.hp || dist2(p, view.player) > 85 ** 2) return
      const kit =
        this.sets[count] ??
        (this.sets[count] = makeSet(this.scene, this.pole.clone(), this.buoy.clone()))
      count++
      const { root, rod, bob, ripple, pts } = kit
      root.visible = true
      const angle = bearing(p, cast)
      const grip = offset(p, angle, 0.174, 0.42)
      const bite = time >= cast.bite
      const drift = Math.sin(time * 3.1)
      rod.position.set(grip.x, p.y + (p.stance === 'crouch' ? 0.953 : 1.209), grip.z)
      rod.rotation.set(
        0.31 + drift * 0.017 - (bite ? 0.126 + 0.087 * Math.sin(time * 11) : 0),
        -angle + 0.066,
        0,
        'YXZ',
      )
      const tip = this.tip
        .set(...poleTip)
        .applyQuaternion(rod.quaternion)
        .add(rod.position)
      const bobY = bite ? -0.099 + 0.119 * Math.cos(time * 10) : 0.012 + drift * 0.043
      bob.position.set(cast.x, bobY, cast.z)
      bob.rotation.z = bite ? Math.sin(time * 15) * 0.63 : 0.1 * drift
      const r = (time * (bite ? 1.91 : 0.57)) % 1
      ripple.position.set(cast.x, 0.025, cast.z)
      ripple.scale.setScalar(0.08 + r * (bite ? 0.94 : 0.43))
      ripple.material.opacity = (bite ? 0.9 : 0.39) * (1 - r)
      for (let j = 0; j <= segments; j++) {
        const t = j / segments
        pts.setXYZ(
          j,
          tip.x + (cast.x - tip.x) * t,
          tip.y * (1 - t) + (bobY + 0.23) * t - Math.sin(Math.PI * t) * (bite ? 0.1 : 0.49),
          tip.z + (cast.z - tip.z) * t,
        )
      }
      pts.needsUpdate = true
    }
    render(view.player)
    for (const peer of view.others) render(peer)
    for (let i = count; i < this.sets.length; i++) this.sets[i].root.visible = false
  }
}
