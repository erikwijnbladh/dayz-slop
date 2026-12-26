import * as T from 'three'
import { Model, HALF, PI, labelPlane } from './geometry.ts'
import type { Materials, XYZ } from './geometry.ts'
import { signage } from './structures.ts'
import { cargo, crane, cutter, pier, deckHeight } from '../sim/harbour.ts'
import type { World } from '../sim/world.ts'
import { random } from '../sim/math.ts'

const dark = 0x303433,
  rust = 0x8c4c30,
  yellow = 0xda8634,
  white = 0xe0d5b9,
  cable = 0x22221e

function deck(m: Materials) {
  const dock = new Model(m)
  const rng = random(8386)
  for (const d of pier) {
    const long = d.width > d.depth
    const length = long ? d.width : d.depth
    const width = long ? d.depth : d.width
    const point = (along: number, h: number, side: number): XYZ => [
      d.x + (long ? along : side),
      deckHeight + h,
      d.z + (long ? side : along),
    ]
    dock.box(...point(0, -0.32, 0), d.width, 0.33, d.depth, 0x776b56, 'timber')
    const n = Math.floor(length / 0.31)
    for (let i = 0; i < n; i++) {
      const p = point(-length / 2 + (length * (i + 0.5)) / n, -0.081 + rng() * 0.012, 0)
      const tint = new T.Color(0xc0ad8e).multiplyScalar(0.73 + rng() * 0.41)
      dock.box(
        ...p,
        long ? length / n - 0.009 : width,
        0.17,
        long ? width : length / n - 0.009,
        tint,
        'wood',
      )
    }
    const bays = Math.ceil(length / 4.5)
    for (const s of [-1, 1]) {
      const arm = s * (width * 0.5 - 0.25)
      for (let i = 0; i <= bays; i++) {
        const along = length * (i / bays - 0.5) * 0.98
        dock.cylinder(...point(along, -1.62, arm), 0.205, 0.23, 4.52, 0x867159, 'bark', undefined, 9)
        dock.cylinder(...point(along, 0.56, arm), 0.214, 0.22, 0.12, 0x7a7460)
        if (i === bays) continue
        const next = length * ((i + 1) / bays - 0.5) * 0.98
        dock.pipe(point(along, -0.42, arm), point(next, -1.46, arm), 0.12, 0x635142, 'timber')
        if (!long && s === -1 && Math.abs(along) < 7.3) continue
        if (long && i > 0 && i < bays - 1) {
          const a = point(along, 0.42, arm),
            b = point(next, 0.42, arm)
          const half = point((along + next) / 2, 0.18, arm)
          dock.pipe(a, half, 0.032, 0x665437)
          dock.pipe(half, b, 0.032, 0x665437)
        }
        dock.torus(...point(along + 0.48, -0.64, arm + s * 0.45), 0.412, 0.134, 0x242526, 'plain', [
          0,
          long ? 0 : HALF,
          0,
        ])
      }
    }
  }
  return dock.finish()
}

function craneModel(m: Materials) {
  const a = new Model(m)
  a.box(0, 0.24, 0, 4, 0.48, 4, 0x878478, 'concrete')
  for (const side of [-1, 1]) {
    for (const z of [-1.6, 1.6]) {
      a.box(side * 1.6, 4.2, z, 0.49, 7.88, 0.49, yellow, 'metal')
      for (let i = 0; i < 5; i++) {
        a.pipe([side * 1.6, i * 1.5 + 0.45, z], [-side * 1.6, (i + 1) * 1.5 + 0.45, z], 0.081, yellow)
        a.pipe([side * 1.6, i * 1.5 + 0.45, z], [side * 1.6, (i + 1) * 1.5 + 0.45, -z], 0.081, yellow)
      }
    }
    for (let i = 0; i < 7; i++) a.box(side * 1.61, 1.3 + i * 0.93, 0, 0.24, 0.14, 3.55, dark)
    a.box(side * 0.35, 4, -1.95, 0.067, 7.99, 0.064, dark)
  }
  for (let i = 0; i < 25; i++) a.box(0, 0.29 + i * 0.318, -1.97, 0.75, 0.062, 0.07, 0xc1894e)
  a.cylinder(0, 8.2, 0, 2.4, 2.3, 0.55, dark)
  a.box(0, 8.86, 0, 4.2, 0.7, 7.3, yellow, 'metal')
  a.box(0, 10.36, -1.9, 3.8, 2.3, 3.22, rust, 'iron')
  a.box(1.37, 10.27, 1.57, 1.61, 2.38, 1.95, yellow)
  a.box(1.37, 10.61, 1.57, 1.67, 1.34, 2, 0x2a3739, 'glass')
  a.box(1.37, 11.56, 1.57, 1.85, 0.2, 2.17, yellow)
  const gap = 0.91
  for (const s of [-1, 1]) {
    const x = s * gap
    const boom = (i: number, upper: number): XYZ => [
      x * (1 - i * 0.039),
      9.38 + i * 0.91 + upper * (1.71 - i * 0.066),
      2 + i * 1.33,
    ]
    for (let i = 0; i < 12; i++) {
      a.pipe(boom(i, 0), boom(i + 1, 0), 0.122, yellow)
      a.pipe(boom(i, 1), boom(i + 1, 1), 0.115, yellow)
      a.pipe(boom(i, 0), boom(i, 1), 0.073, yellow)
      a.pipe(boom(i, i % 2), boom(i + 1, 1 - (i % 2)), 0.071, yellow)
      a.pipe(boom(i, 1), [-boom(i, 1)[0], boom(i, 1)[1], boom(i, 1)[2]], 0.071, rust)
    }
    a.pipe([x, 9.12, -2.61], [x, 16.9, -1.82], 0.135, yellow)
    a.pipe([x, 9.23, 1.26], [x, 16.9, -1.82], 0.12, yellow)
    a.pipe([x, 16.9, -1.82], boom(12, 1), 0.057, cable)
    a.pipe([x, 16.9, -1.82], [x, 10.81, -3.5], 0.04, cable)
    a.pipe(boom(12, 1), [x * 0.22, 7, 17.96], 0.049, cable)
  }
  a.box(0, 6.73, 17.96, 0.79, 0.8, 0.44, dark)
  a.torus(0, 6.09, 17.96, 0.28, 0.09, rust)
  a.ellipse(0, 21.5, 17.96, 0.16, 0.19, 0.16, 0xfc472f, 'lamp')
  const g = a.finish()
  g.position.set(crane.x, deckHeight, crane.z)
  g.rotation.y = 1.05
  return g
}
function freight(m: Materials, paint: number, level: number) {
  const a = new Model(m)
  a.box(0, 1.23, 0, 6.97, 2.84, 2.47, paint, 'metal')
  for (const s of [-1, 1]) {
    for (let i = 0; i < 27; i++) a.box(i * 0.25 - 3.25, 1.35, 1.24 * s, 0.117, 2.47, 0.05, paint)
    for (const h of [0.112, 2.58]) a.box(0, h, s * 1.24, 7.05, 0.14, 0.12, paint)
    for (let j = 0; j < 4; j++) {
      a.box(s * 3.51, 1.37, -0.91 + j * 0.61, 0.07, 2.48, 0.055, dark)
      a.box(s * 3.56, 1.1, -0.82 + j * 0.61, 0.042, 0.053, 0.186, white)
    }
    a.box(2.84, 1.92, s * 1.29, 0.57, 0.45, 0.045, 0xd0a345)
  }
  const g = a.finish()
  g.add(
    labelPlane(
      signage('HVN ' + level + '43', 'NORTH SEA CARGO', '#3c4240'),
      1.98,
      0.67,
      -1.93,
      1.78,
      1.278,
    ),
  )
  return g
}

export function harbour(
  m: Materials,
  w: World,
  add: (group: T.Group, p: { x: number; z: number }) => void,
) {
  add(deck(m), { x: 246, z: 300 })
  add(craneModel(m), crane)
  cargo.forEach((c, n) => {
    for (let i = 0; i < c.stack; i++) {
      const g = freight(m, i ? rust : c.color, n + 1)
      g.position.set(c.x, w.ground(c.x, c.z) + i * 2.7, c.z)
      add(g, c)
    }
  })
}

// Inshore cutter moored off the southern edge. Its roll and heave are driven by
// the same game clock as the waves. Wheelhouse and rigging move with the hull.
export function fishingBoat(m: Materials) {
  const a = new Model(m)
  const red = 0x9a3e2e,
    blue = 0x2b545c
  const side: [number, number][] = [
    [-6.8, 1.68],
    [-6.21, -0.57],
    [5.29, -0.74],
    [7.54, 2.14],
    [5, 1.85],
    [2.5, 1.46],
  ]
  a.profile(side, 4.05, 0, 0, 0, blue, 'plain', undefined, 0.092)
  a.box(-0.25, 1.54, 0, 12.72, 0.21, 4.18, white)
  a.box(-0.43, 1.68, 0, 11.44, 0.14, 3.98, 0xb19a77, 'wood')
  a.box(1.04, 2.58, 0, 4.18, 1.93, 3.22, 0xc0ad8e, 'timber')
  a.box(1.39, 3.01, 0, 3.61, 1.22, 3.37, white)
  a.box(1.4, 3.69, 0, 4.14, 0.19, 3.75, red)
  a.box(1.52, 3.87, 0, 3.5, 0.15, 3.31, dark)
  for (const s of [-1, 1]) {
    a.pipe([-6.82, 1.7, s * 2.08], [2.72, 1.68, s * 2.08], 0.086, red)
    a.pipe([2.72, 1.68, s * 2.08], [7.51, 2.21, s * 2.08], 0.079, red)
    for (let k = 0; k < 4; k++) {
      a.box(0.07 + k * 0.87, 3.02, s * 1.694, 0.72, 0.84, 0.05, 0x263c40, 'glass')
      a.torus(-5.41 + k * 3.1, 0.94, s * 2.18, 0.406, 0.133, 0x292a28)
    }
    for (let k = 0; k < 3; k++) a.box(3.21, 3.02, -1.06 + k * 1.06, 0.062, 0.84, 0.91, 0x243b42, 'glass')
    for (let j = 0; j < 2; j++) {
      a.box(-5.1 + j * 1.75, 2.07, s * 0.81, 1.55, 0.65, 1.24, 0x966438, 'wood')
    }
    a.pipe([-6.31, 1.59, s * 1.82], [-2.2, 7.88, 0], 0.028, cable)
    a.pipe([-2.2, 7.88, 0], [6.68, 2.12, s * 1.81], 0.024, cable)
    a.pipe([-4.4, 1.64, s * 1.82], [-4.4, 4.86, s * 1.82], 0.058, dark)
    for (let i = 0; i < 5; i++) {
      const x = -6.1 + i * 0.978
      a.pipe([x, 1.63, s * 1.96], [x, 2.44, s * 1.96], 0.029, white)
    }
    a.pipe([-6.1, 2.44, s * 1.96], [-2.2, 2.44, s * 1.96], 0.034, white)
    a.torus(-0.62, 2.29, s * 1.71, 0.31, 0.098, 0xcb4f21)
  }
  a.pipe([-4.4, 4.86, -1.82], [-4.4, 4.86, 1.82], 0.086, red)
  a.cylinder(-2.2, 4.89, 0, 0.071, 0.172, 6.64, white)
  a.pipe([-2.2, 6.63, -1.79], [-2.2, 6.63, 1.79], 0.06, white)
  a.cylinder(-0.91, 3.94, 0.97, 0.221, 0.214, 2.59, red)
  a.cylinder(-0.91, 5.25, 0.97, 0.244, 0.24, 0.31, dark)
  a.cylinder(1.41, 4.17, 0, 0.44, 0.47, 0.54, white)
  a.ellipse(-2.2, 8.34, 0, 0.12, 0.17, 0.12, 0xffbb73, 'lamp')
  const g = a.finish()
  const name = signage('RUNA', 'HV 246', '#274752')
  for (const side of [-1, 1])
    g.add(labelPlane(name, 1.57, 0.61, -3.93, 1.01, side * 2.145, side > 0 ? 0 : PI))
  g.position.set(cutter.x, 0, cutter.z)
  return g
}
