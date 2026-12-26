import type { Group } from 'three'
import { labelPlane, Model, HALF } from './geometry.ts'
import type { Materials } from './geometry.ts'
import { signage } from './structures.ts'
import type { World } from '../sim/world.ts'
import { landings } from '../sim/coast.ts'
import { offset } from '../sim/math.ts'
import type { Point } from '../sim/math.ts'

// A clinker-built dinghy, pulled up bow-first. Adjacent strakes overlap
// where the ribs taper into the stem. The stern is cut flat for an outboard.
function dinghy(m: Materials, paint: number) {
  const b = new Model(m)
  const oak = 0x9a6b45,
    rope = 0x95836a,
    white = 0xe0dcc6,
    tar = 0x302d28
  const sections = [
    [-2.27, 0.024, 0.23],
    [-1.95, 0.305, 0.138],
    [-1.43, 0.566, 0.056],
    [-0.72, 0.721, 0.012],
    [0, 0.773, 0],
    [0.69, 0.74, 0.007],
    [1.29, 0.65, 0.042],
    [1.87, 0.54, 0.083],
  ]
  for (let i = 1; i < sections.length; i++) {
    const [z0, w0, rise0] = sections[i - 1],
      [z, w, rise] = sections[i]
    const len = z - z0,
      at = (z0 + z) * 0.5
    b.box(0, (rise + rise0) / 2 - 0.01, at, (w0 + w) * 0.63, 0.085, len + 0.033, tar, 'wood', [
      Math.atan2(rise0 - rise, len),
      0,
      0,
    ])
    for (const side of [-1, 1]) {
      const arm = Math.atan2(w - w0, len) * side
      for (let j = 0; j < 7; j++) {
        const f = 0.61 + j * 0.065
        b.box(
          (w + w0) * 0.5 * side * f,
          0.046 + j * 0.105 + (rise + rise0) * 0.5,
          at,
          0.066,
          0.14,
          Math.hypot(len, (w - w0) * f) + 0.034,
          j === 6 ? white : j === 5 ? paint : j < 2 ? tar : paint,
          'wood',
          [Math.atan2(rise0 - rise, len), arm * f, -side * (w + w0) * 0.204],
        )
      }
      b.pipe([w0 * side, 0.746 + rise0, z0], [w * side, 0.746 + rise, z], 0.05, oak, 'timber')
      b.pipe([w0 * 0.87 * side, 0.454 + rise0, z0], [w * 0.87 * side, 0.454 + rise, z], 0.019, white)
      b.pipe(
        [w0 * 0.56 * side, 0.013 + rise0, z0],
        [w0 * 0.95 * side, 0.715 + rise0, z0],
        0.029,
        oak,
        'timber',
      )
    }
  }
  b.box(0, 0.445, 1.874, 1, 0.686, 0.093, paint, 'wood')
  b.box(0, 0.806, 1.9, 1.093, 0.072, 0.113, oak, 'wood')
  b.pipe([0, 0.086, -2.16], [0, 1.01, -2.315], 0.063, oak, 'wood')
  for (const z of [-1.12, -0.12, 1.14]) b.box(0, 0.51, z, 1.21, 0.059, 0.298, oak, 'wood')
  // An oar, a life ring, a coil of rope and a pair of cork floats.
  b.pipe([-0.54, 0.636, 1.6], [0.39, 0.597, -1.23], 0.039, oak, 'timber')
  b.box(0.39, 0.596, -1.208, 0.19, 0.038, 0.686, 0xbb8651, 'wood', [0, -0.32, 0])
  for (let i = 0; i < 5; i++)
    b.torus(0.002, 0.56 + i * 0.018, 1.13, 0.14 + i * 0.018, 0.022, rope, 'plain', [HALF, 0, 0])
  b.torus(-0.824, 0.615, 0.54, 0.253, 0.061, 0xc54d22, 'plain', [0, HALF, 0.13])
  for (const sign of [-1, 1]) {
    b.box(-0.824, 0.615 + 0.253 * sign, 0.54, 0.127, 0.126, 0.112, white)
    b.box(-0.824, 0.615, 0.54 + 0.253 * sign, 0.128, 0.112, 0.128, white)
  }
  b.pipe([-0.73, 0.742, 0.33], [-0.857, 0.51, -0.213], 0.014, rope)
  b.pipe([-0.857, 0.51, -0.213], [-0.642, 0.755, -0.955], 0.014, rope)
  for (const z of [-0.435, -0.261])
    b.ellipse(-0.872, 0.48, z, 0.087, 0.164, 0.081, z < -0.4 ? 0xdb7428 : white)
  return b.finish()
}

export function coastline(m: Materials, w: World, add: (group: Group, p: Point) => void) {
  const boats = [0x3f777f, 0x904537, 0x566742, 0x394857].map((paint) => dinghy(m, paint))
  for (const [i, site] of landings.entries()) {
    const { boat, sign, yaw, target } = site
    const hull = boats[i % boats.length].clone()
    const bow = w.at(offset(boat, yaw, 0, 2)),
      stern = w.at(offset(boat, yaw, 0, -2))
    hull.position.set(boat.x, (bow.y + stern.y) * 0.5 + 0.039, boat.z)
    hull.rotation.set(Math.atan2(bow.y - stern.y, 4), -yaw, -0.087, 'YXZ')
    add(hull, boat)
    const board = new Model(m)
    board.box(0, 0.932, 0, 0.165, 2.38, 0.128, 0x614532, 'wood')
    board.box(0, 1.674, 0.062, 2.21, 0.764, 0.097, 0x66442d, 'wood')
    board.box(0, 1.1, 0, 0.172, 0.12, 0.143, 0xe6dec6)
    board.box(0, 0.974, 0, 0.171, 0.12, 0.142, 0xb35a23)
    const g = board.finish()
    const label = signage(target.name.toUpperCase(), '↑  INLAND   ' + site.range + ' m', '#574633')
    g.add(labelPlane(label, 2.19, 0.74, 0, 1.674, 0.115))
    g.position.set(sign.x, w.ground(sign.x, sign.z), sign.z)
    g.rotation.y = -yaw - 0.15
    add(g, sign)
  }
}
