import * as T from 'three'
import { Model, HALF, PI, labelPlane, paintSurface } from './geometry.ts'
import type { Materials, Surface } from './geometry.ts'
import { doorWidth, roomParts } from '../sim/world.ts'
import type { Building, Crate } from '../sim/world.ts'
import { random } from '../sim/math.ts'

const cream = 0xc9c3aa,
  black = 0x20201f,
  wood = 0x554633,
  red = 0x994431,
  steel = 0x777e79
export function signage(title: string, subtitle: string, bg = '#284136', fg = '#f3efdc') {
  return paintSurface(640, 216, (ctx) => {
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 640, 216)
    ctx.strokeStyle = fg
    ctx.lineWidth = 7
    ctx.strokeRect(10, 10, 620, 196)
    ctx.textAlign = 'center'
    ctx.fillStyle = fg
    ctx.font = "700 90px 'Barlow Condensed', Arial, sans-serif"
    ctx.fillText(title, 320, 118, 566)
    ctx.font = "500 32px 'IBM Plex Mono', monospace"
    ctx.fillText(subtitle, 320, 168, 550)
    const rng = random(title.length * 423)
    for (let i = 0; i < 13900; i++) {
      ctx.fillStyle = i % 2 ? '#2107002c' : '#d7c8b512'
      ctx.fillRect(rng() * 640, rng() * 216, rng() * 6, rng() * 4)
    }
    for (let i = 0; i < 110; i++) {
      ctx.fillStyle = '#56301c28'
      ctx.fillRect(rng() * 640, 0, rng() * 5, rng() * 92)
    }
  })
}
export function building(m: Materials, h: Building) {
  const house = new Model(m)
  const w = h.width / 2,
    d = h.depth / 2,
    height = h.height
  const warehouse = h.use === 'depot' || h.use === 'barracks'
  const color =
    h.use === 'medical'
      ? 0xf1dfbd
      : h.use === 'store'
        ? 0xf0af6e
        : h.use === 'radio'
          ? 0x99978c
          : h.use === 'barracks'
            ? 0x89876e
            : [0xb3503c, 0xeca151, 0x657876, 0xc0b29d, 0xc87957, 0xe1dab9][h.id % 6]
  const wall: Surface =
    h.use === 'home' || h.use === 'shed' || h.use === 'lodge'
      ? 'timber'
      : warehouse
        ? 'brick'
        : 'plaster'
  const tint =
    wall === 'timber'
      ? new T.Color(color).multiplyScalar(1.86)
      : wall === 'brick'
        ? 0xbfb8ae
        : new T.Color(color).multiplyScalar(1.8)
  const trim = h.use === 'barracks' ? 0x656457 : 0xcac1a7
  for (const p of roomParts(h)) {
    const y = (p.top + p.bottom) * 0.5
    switch (p.kind) {
      case 'wall':
      case 'divider':
        house.box(
          p.x,
          y,
          p.z,
          p.w,
          p.top - p.bottom,
          p.d,
          p.kind === 'divider' ? 0xc2b59b : tint,
          wall,
          undefined,
          wall === 'brick' ? 3.4 : 2.4,
        )
        break
      case 'counter':
        house.box(p.x, y, p.z, p.w, p.top, p.d, 0xa69b85, 'timber')
        house.box(p.x, p.top, p.z, p.w + 0.07, 0.096, p.d + 0.07, 0xdedacc, 'concrete')
        for (let i = 0; i < 4; i++)
          house.cylinder(
            p.x + Math.sin(i * 18) * p.w * 0.3,
            p.top + 0.163,
            p.z - 0.14,
            0.065,
            0.065,
            0.21,
            i % 2 ? red : steel,
          )
        break
      case 'bed':
        house.box(p.x, 0.27, p.z, p.w, 0.26, p.d, wood)
        house.box(p.x, 0.46, p.z, p.w, 0.24, p.d, 0x817c71)
        house.box(p.x, 0.6, p.z + 0.72, 0.72, 0.16, 0.44, 0xc8bea3)
        house.box(p.x, 0.57, p.z - 0.41, 1.04, 0.13, 1.03, 0x525944)
        break
      case 'shelf':
        for (const y of [0.08, 0.66, 1.24, 1.8]) house.box(p.x, y, p.z, p.w, 0.06, p.d, steel)
        for (const s of [-1, 1])
          for (const t of [-1, 1])
            house.box(p.x + s * p.w * 0.46, 0.95, p.z + t * p.d * 0.46, 0.054, 1.85, 0.054, steel)
        house.box(p.x, 0.85, p.z, 0.47, 0.36, 0.67, 0x765844)
    }
  }
  house.box(
    0,
    -0.055,
    0,
    w * 2,
    0.115,
    d * 2,
    warehouse ? 0x9e9a90 : 0xbdb6a4,
    warehouse ? 'concrete' : 'floor',
  )
  for (const s of [-1, 1]) {
    house.box(0, -0.31, s * d, w * 2 + 0.45, 0.62, 0.32, 0x98958b, 'concrete')
    house.box(s * w, -0.31, 0, 0.32, 0.62, d * 2 + 0.47, 0x98958b, 'concrete')
    for (const f of [-1, 1]) house.box(w * s, height * 0.5, d * f, 0.29, height, 0.29, trim)
    house.box(w * s, height - 0.1, 0, 0.3, 0.2, d * 2 + 0.4, wood)
    house.box(0, height - 0.1, d * s, w * 2 + 0.4, 0.21, 0.32, wood)
    // Frames, windowsills and a few missing or boarded panes.
    for (const [x, z, side] of [
      [(s * (w + doorWidth * 0.5)) / 2, -d, 0],
      [s * w, 0, 1],
    ]) {
      const kw = side ? 0 : 1
      house.box(x, 1.035, z, kw ? 2.23 : 0.44, 0.12, kw ? 0.44 : 2.23, trim)
      house.box(x, 2.14, z, kw ? 2.16 : 0.34, 0.11, kw ? 0.34 : 2.16, trim)
      for (const v of [-1, 1])
        house.box(
          x + kw * v * 0.95,
          1.59,
          z + side * v * 0.95,
          kw ? 0.1 : 0.29,
          1.1,
          kw ? 0.29 : 0.1,
          trim,
        )
      house.box(x, 1.58, z, kw ? 0.054 : 0.13, 1.1, kw ? 0.13 : 0.054, trim)
      house.box(x, 1.84, z, kw ? 1.95 : 0.12, 0.048, kw ? 0.12 : 1.95, trim)
      if ((h.id + (s > 0 ? 1 : 0) + side) % 4 === 0) {
        house.box(
          x + side * 0.18 * s,
          1.38,
          z - kw * 0.18,
          kw ? 2.18 : 0.09,
          0.21,
          kw ? 0.09 : 2.18,
          0xc4a37a,
          'wood',
          [side ? 0.17 : 0, 0, kw ? 0.12 : 0],
        )
      }
    }
    house.box(s * (doorWidth / 2 + 0.033), 1.2, -d, 0.13, 2.4, 0.31, trim)
    house.box(s * 1.35, 1.29, -d - 0.13, 0.17, 0.25, 0.14, 0x564f42)
  }
  house.box(0, 2.36, -d, doorWidth + 0.26, 0.12, 0.32, trim)
  house.box(0, 0.024, -d - 0.22, 2.02, 0.054, 0.68, 0x998e7c, 'concrete')
  house.box(0, height - 0.05, 0, w * 2, 0.12, d * 2, 0x685340, 'floor')
  const rise = warehouse ? 1.92 : w * 0.59
  const roofAngle = Math.atan2(rise, w + 0.22)
  const roofMat: Surface = h.id % 3 === 0 || warehouse ? 'metal' : 'iron'
  for (const side of [-1, 1]) {
    house.box(
      side * (w * 0.5 + 0.14),
      height + rise / 2 - 0.012,
      0,
      Math.hypot(w + 0.89, rise),
      0.18,
      2 * d + 0.94,
      roofMat === 'metal' ? 0x6a6865 : 0xb99681,
      roofMat,
      [0, 0, -side * roofAngle],
      3.7,
    )
    house.profile(
      [
        [-w, 0],
        [w, 0],
        [0, rise],
      ],
      0.2,
      0,
      height - 0.05,
      d * side,
      tint,
      wall,
      undefined,
      0,
    )
    house.box(0, height + 0.5, d * side, 0.61, 0.52, 0.33, black)
    for (let n = 0; n < 4; n++) house.box(0, height + 0.31 + n * 0.124, d * side, 0.71, 0.05, 0.38, trim)
    house.box(side * (w + 0.41), height - 0.21, 0, 0.1, 0.17, d * 2 + 0.86, 0x544e42)
    house.pipe(
      [side * (w + 0.27), 0.1, d - 0.48],
      [side * (w + 0.27), height - 0.16, d - 0.48],
      0.075,
      0x79796d,
    )
  }
  house.box(0, height + rise, 0, 0.36, 0.17, d * 2 + 0.96, 0x433e37)
  if (!warehouse) {
    house.box(
      -w * 0.54,
      height + rise * 0.78,
      d * 0.48,
      0.74,
      rise * 0.89 + 1.24,
      0.67,
      0xc1ada4,
      'brick',
    )
    house.box(-w * 0.54, height + rise * 1.225 + 0.62, d * 0.48, 0.91, 0.2, 0.85, 0x524c45)
    house.pipe(
      [w * 0.42, height + rise * 0.42, d * 0.64],
      [w * 0.42, height + rise + 1.45, d * 0.64],
      0.027,
      0x45473c,
    )
    for (let i = 0; i < 3; i++)
      house.box(
        w * 0.42,
        height + rise + 0.89 + i * 0.25,
        d * 0.64,
        1.12 - 0.12 * i,
        0.028,
        0.03,
        0x45473c,
      )
  }
  if (h.use === 'medical') {
    house.box(0, height + 1, -d - 0.165, 1.47, 1.46, 0.13, 0xe9e5d4)
    house.box(0, height + 1, -d - 0.25, 0.35, 1.07, 0.05, 0xae3020)
    house.box(0, height + 1, -d - 0.25, 1.02, 0.35, 0.05, 0xae3020)
  }
  const labels: Partial<Record<Building['use'], [string, string]>> = {
    store: ['MARKET', 'KIOSK · OPEN 07–20'],
    depot: ['WAREHOUSE', 'LOADING ONLY'],
    medical: ['CLINIC', 'FIRST AID'],
    barracks: ['BARRACKS', 'KEEP OUT'],
    radio: ['SKARN', 'BROADCAST STATION'],
    lodge: ['RANGER', 'FOREST SERVICE'],
  }
  const label = labels[h.use]
  const body = house.finish()
  if (label) {
    const sign = labelPlane(
      signage(label[0], label[1], h.use === 'medical' ? '#86372b' : '#35433d'),
      2.57,
      0.79,
      0,
      2.8,
      -d - 0.27,
      PI,
    )
    body.add(sign)
  }
  body.position.set(h.x, h.y, h.z)
  body.rotation.y = -h.yaw
  return body
}

export function doorModel(m: Materials, building: Building) {
  const model = new Model(m)
  const x = doorWidth / 2
  model.box(x, 1.165, 0, doorWidth - 0.04, 2.31, 0.148, 0x768886, 'timber')
  for (const side of [-1, 1]) {
    for (const xx of [0.12, doorWidth - 0.12])
      model.box(xx, 1.18, side * 0.078, 0.095, 2.32, 0.052, 0x56605b)
    for (const y of [0.18, 1, 2.22]) model.box(x, y, side * 0.078, 1.47, 0.112, 0.057, 0x53605a)
    model.box(doorWidth - 0.23, 1.13, side * 0.121, 0.085, 0.24, 0.051, 0x242927)
    model.box(doorWidth - 0.29, 1.18, side * 0.156, 0.21, 0.047, 0.061, 0xa6a692)
  }
  const pivot = model.finish()
  pivot.position.set(-doorWidth / 2, 0, -building.depth * 0.5)
  const root = new T.Group()
  root.position.set(building.x, building.y, building.z)
  root.rotation.y = -building.yaw
  root.add(pivot)
  return { root, pivot }
}

export function carModel(m: Materials, truck = false, variant = 0) {
  const a = new Model(m)
  const body = truck ? 0x626e53 : [0x953929, 0x606f70, 0xb49b6a, 0x63705a][variant % 4]
  const metal: Surface = truck ? 'plain' : 'metal'
  const bright = new T.Color(body).multiplyScalar(1.28)
  const dirty = new T.Color(body).multiplyScalar(2.48)
  const tire = 0x202120,
    glass = 0x303d3d
  a.box(0, 0.41, 0, 1.62, 0.24, 4.2, 0x1e2020)
  a.box(0, 0.67, 0, 1.84, 0.49, 4.35, truck ? body : dirty, metal)
  a.box(0, 0.91, -1.63, 1.84, 0.16, 1.15, bright, 'plain', [0.08, 0, 0])
  a.box(0, 0.92, 1.74, 1.83, 0.12, 0.82, body)
  a.box(0, 0.6, -2.19, 1.28, 0.32, 0.08, 0x25231e)
  const top = truck ? 1.76 : 1.51
  const back = truck ? 0.4 : 1.13
  const window = truck ? 'windscreen' : 'glass'
  if (truck) {
    for (const s of [-1, 1]) {
      a.box(s * 0.844, 1.38, -0.22, 0.019, 0.66, 1.25, glass, window)
      a.box(s * 0.823, 1.01, -0.22, 0.16, 0.23, 1.72, body)
      a.box(s * 0.41, 1.15, 0.16, 0.59, 0.52, 0.14, 0x373a35, 'plain', [-0.13, 0, 0])
      a.box(s * 0.41, 1.426, 0.18, 0.35, 0.22, 0.146, 0x34362f)
      a.box(s * 0.41, 1.392, 0.266, 0.23, 0.12, 0.014, 0x282620)
      a.box(s * 0.719, 1.171, -0.9, 0.14, 0.068, 0.013, black)
      // Sun visors and framed side mirrors.
      a.box(s * 0.442, 1.685, -0.68, 0.46, 0.027, 0.121, 0x44493f)
      a.box(s * 0.968, 1.16, -0.66, 0.174, 0.098, 0.016, 0x849294)
    }
    a.box(0, 1.016, -0.9, 1.65, 0.266, 0.517, 0x312f29)
    a.box(0, 1.114, -0.9, 1.66, 0.089, 0.53, 0x44453e)
    a.box(0, 1.02, 0.479, 1.77, 0.36, 0.26, body)
    a.box(-0.41, 1.131, -0.757, 0.419, 0.129, 0.22, 0x21211e)
    a.box(0, 1.627, -0.706, 0.259, 0.087, 0.035, black)
    a.box(0, 1.627, -0.685, 0.239, 0.069, 0.013, 0x738388)
    a.box(0, 1.677, -0.716, 0.014, 0.094, 0.021, black)
    for (const x of [-0.49, -0.33]) {
      a.cylinder(x, 1.136, -0.639, 0.051, 0.051, 0.02, 0xcac9b2, 'plain', [HALF, 0, 0])
      a.cylinder(x, 1.136, -0.624, 0.044, 0.044, 0.02, 0x1e211e, 'plain', [HALF, 0, 0])
      for (let j = 0; j < 9; j++) {
        const a1 = j * 0.52 - 2.08
        a.box(
          x + 0.037 * Math.sin(a1),
          1.136 + 0.037 * Math.cos(a1),
          -0.612,
          0.004,
          0.007,
          0.003,
          0xe6d4ad,
          'lamp',
          [0, 0, -a1],
        )
      }
    }
    a.box(0.025, 1.065, -0.632, 0.251, 0.12, 0.042, black)
    a.box(0.025, 1.089, -0.604, 0.15, 0.046, 0.023, 0xb67542, 'lamp')
    for (let k = 0; k < 5; k++) a.box(-0.06 + k * 0.04, 1.033, -0.605, 0.03, 0.021, 0.022, 0x696b60)
    a.pipe([-0.41, 1.027, -0.7], [-0.41, 1.122, -0.527], 0.04, black)
    // Weather stripping and wipers at the base of the windscreen.
    a.box(0, 1.149, -1.109, 1.7, 0.079, 0.072, black)
    for (const s of [-1, 1]) {
      const x = s * 0.375
      a.pipe([x - 0.25, 1.143, -1.098], [x + 0.037, 1.21, -1.045], 0.009, black)
      a.pipe([x - 0.163, 1.19, -1.069], [x + 0.298, 1.237, -1.037], 0.009, black)
    }
  } else a.box(0, top - 0.3, (back - 0.87) / 2, 1.65, 0.53, back + 0.86, glass, 'glass')
  a.box(0, top, -0.25 + (truck ? 0 : 0.46), 1.79, 0.095, truck ? 1.37 : 2.27, bright)
  a.box(0, top - 0.29, -0.92, 1.6, 0.64, 0.06, glass, window, [-0.52, 0, 0])
  a.box(0, top - 0.3, back + 0.12, 1.58, 0.69, 0.041, glass, window, [0.32, 0, 0])
  for (const s of [-1, 1]) {
    for (const dz of [back, -0.73, 0.19]) a.box(s * 0.849, top - 0.31, dz, 0.085, 0.65, 0.085, body)
    a.box(s * 0.84, top - 0.28, -0.93, 0.079, 0.72, 0.095, bright, 'plain', [-0.52, 0, 0])
    a.box(s * 0.84, top - 0.28, back + 0.12, 0.083, 0.66, 0.085, bright, 'plain', [0.36, 0, 0])
    a.box(s * 0.941, 0.7, 0, 0.038, 0.06, 4.22, 0x42413b)
    a.box(s * 0.936, 0.92, 0, 0.033, 0.044, 4.12, steel)
    a.box(s * 0.91, 1.16, -0.71, 0.32, 0.14, 0.088, body)
    a.box(s * 0.66, 0.74, -2.201, 0.43, 0.21, 0.052, truck ? 0xd4c59f : 0x9c9378)
    a.box(s * 0.66, 0.76, 2.187, 0.43, 0.18, 0.08, 0x84261b)
    a.box(0, 0.46, s * 2.186, 1.91, 0.132, 0.16, 0x4a4b46)
    if (!truck)
      for (const z of [-1.34, 1.34]) {
        a.cylinder(s * 0.847, 0.36, z, 0.374, 0.374, 0.235, tire, 'plain', [0, 0, HALF], 16)
        a.cylinder(s * 0.974, 0.36, z, 0.217, 0.217, 0.027, 0x64615a, 'metal', [0, 0, HALF], 12)
        a.cylinder(s * 0.995, 0.36, z, 0.083, 0.083, 0.044, black, 'plain', [0, 0, HALF])
        for (let j = 0; j < 6; j++) {
          const angle = (j * PI) / 3
          a.box(
            s * 1.001,
            0.36 + Math.sin(angle) * 0.14,
            z + Math.cos(angle) * 0.14,
            0.02,
            0.042,
            0.042,
            black,
          )
        }
      }
    for (const z of truck ? [0] : [0, 0.9]) {
      a.box(s * 0.959, 0.856, z, 0.055, 0.036, 0.232, 0xaba99f)
      a.box(s * 0.933, 0.683, z + 0.18, 0.017, 0.41, 0.018, black)
    }
  }
  a.box(0, 0.7, 2.186, 0.54, 0.138, 0.046, 0xbcb8a3)
  for (let n = -2; n <= 2; n++) a.box(0, 0.69 + n * 0.052, -2.251, 0.82, 0.017, 0.039, 0x777c75)
  if (truck) {
    a.box(0, 1.12, 1.47, 1.81, 0.51, 1.24, body)
    a.box(0, 1.39, 1.47, 1.76, 0.112, 1.21, black)
    for (const s of [-1, 1]) a.box(0.882 * s, 1.32, 1.41, 0.1, 0.44, 1.4, body)
    a.box(0, 1.32, 2.089, 1.86, 0.46, 0.085, body)
    a.box(0, 1.38, 2.14, 1.76, 0.09, 0.014, 0xd6ac45)
    for (const s of [-1, 1]) {
      a.pipe([s * 0.79, 1.35, 0.61], [s * 0.79, 1.9, 0.61], 0.045, black)
      a.pipe([s * 0.79, 1.87, 0.61], [s * 0.79, 1.33, 1.32], 0.045, black)
    }
    a.box(0, 1.89, 0.61, 1.62, 0.08, 0.08, black)
  } else {
    a.box(0, 0.976, 1.674, 1.85, 0.138, 0.84, 0x8c7b66, 'metal', [0.18, 0, 0.035])
    const rng = random(88455 + variant)
    for (let i = 0; i < 14; i++) {
      const x = rng() * 0.91 - 0.455
      a.pipe([0.12, 1.21, 1.3], [x, 1.21 + rng() * 0.43 - 0.24, 1.3], 0.005, 0xa4a28e)
    }
  }
  return a.finish()
}
export function container(m: Materials, c: Pick<Crate, 'model' | 'kind'>) {
  if (c.model === 'wreck') return carModel(m)
  const a = new Model(m)
  const orange = c.kind === 'cell' || c.kind === 'coil'
  if (c.model === 'locker') {
    a.box(0, 0.89, 0, 0.8, 1.78, 0.53, orange ? 0xc77737 : 0x555d4d)
    a.box(0, 0.91, -0.278, 0.723, 1.68, 0.041, orange ? 0xbd6e34 : 0x4d564c)
    for (let i = 0; i < 4; i++) a.box(0, 1.48 + i * 0.043, -0.307, 0.46, 0.018, 0.02, black)
    a.box(0.25, 0.91, -0.327, 0.05, 0.25, 0.05, steel)
    a.box(0, 1.25, -0.32, 0.48, 0.156, 0.013, cream)
  } else if (c.model === 'bag') {
    a.box(0, 0.137, 0, 0.56, 0.27, 0.39, 0x635034)
    a.cylinder(0, 0.165, 0, 0.196, 0.196, 0.63, 0x675538, 'plain', [0, 0, HALF], 8)
    for (const s of [-1, 1]) {
      a.torus(s * 0.163, 0.162, 0, 0.199, 0.027, 0x262b22, 'plain', [0, HALF, 0])
      a.pipe([s * 0.161, 0.29, 0], [0, 0.44, 0], 0.021, black)
    }
    a.box(0.02, 0.17, 0.2, 0.19, 0.085, 0.02, 0xc38c3f)
  } else if (c.model === 'case') {
    a.box(0, 0.246, 0, 0.86, 0.46, 0.5, 0xd3c7ac)
    a.box(0, 0.37, 0, 0.884, 0.04, 0.526, 0x555347)
    for (const s of [-1, 1]) {
      a.box(0, 0.22, s * 0.254, 0.086, 0.25, 0.023, red)
      a.box(0, 0.22, s * 0.254, 0.25, 0.086, 0.023, red)
    }
  } else {
    a.box(0, 0.27, 0, 1.04, 0.52, 0.65, 0xe7d6a8, 'timber')
    a.box(0, 0.54, 0, 1.09, 0.075, 0.68, 0xc5ac85, 'wood')
    for (const s of [-1, 1]) {
      a.box(s * 0.4, 0.26, 0, 0.064, 0.58, 0.705, 0x454134)
      a.box(s * 0.4, 0.58, 0, 0.064, 0.04, 0.705, 0x454134)
      a.box(0, 0.28, s * 0.327, 0.297, 0.133, 0.026, orange ? 0xf08c31 : 0xc5bc92)
    }
    if (orange) a.box(0, 0.62, 0, 0.47, 0.06, 0.41, 0xe98e35)
  }
  return a.finish()
}
