import * as T from 'three'
import { Model, HALF } from './geometry.ts'
import type { Materials } from './geometry.ts'
import type { Survivor } from '../sim/state.ts'
import { handWeapons } from '../sim/items.ts'
import { clamp, mix, smooth } from '../sim/math.ts'

const glove = 0x8b704b,
  leather = 0x6a563f,
  pad = 0x32342f,
  seam = 0xa49772
const vertical = new T.Vector3(0, 1, 0)
const normal = new T.Vector3()

// Keep the timing shared between the local arm and the third-person rig.
export function punch(p: Survivor, left: boolean) {
  if (p.gun !== 'hands' || p.leftJab !== left || !p.attack) return 0
  const t = 1 - p.attack / handWeapons.hands.delay
  return smooth(0, 0.27, t) * smooth(0.94, 0.31, t)
}
export function greeting(p: Survivor) {
  return p.waving ? smooth(0, 0.34, Math.min(2.2 - p.waving, p.waving)) : 0
}

function arm(m: Materials) {
  const b = new Model(m)
  // The sleeve runs from elbow to wrist, with a gathered cuff and strap.
  b.cylinder(0, 0.15, 0, 0.048, 0.077, 0.3, 0x939b76, 'clothing')
  for (let i = 0; i < 5; i++) {
    const r = 0.076 - i * 0.005
    b.ellipse(0, 0.066 + 0.042 * i, 0, r, 0.032, r, 0x808763, 'clothing', [
      i % 2 ? 0.1 : -0.09,
      0,
      i % 2 ? 0.24 : -0.11,
    ])
  }
  b.cylinder(0, 0.269, 0, 0.053, 0.058, 0.048, 0x373a35, 'rubber')
  b.cylinder(0, 0.296, 0, 0.046, 0.048, 0.022, leather, 'grip')
  for (let i = 0; i < 2; i++)
    b.torus(0, 0.254 + 0.028 * i, 0, 0.054 - i * 0.003, 0.003, 0x545646, 'rubber', [HALF, 0, 0])
  return b.finish(false)
}

function hand(m: Materials, open: boolean) {
  const a = new Model(m)
  // Back of the left glove. Mirror this geometry for the right fist.
  a.ellipse(0, 0.024, 0, 0.043, 0.039, 0.033, leather, 'grip')
  a.ellipse(-0.005, 0.064, -0.004, 0.052, 0.059, 0.03, glove, 'grip')
  a.box(-0.003, 0.064, 0.022, 0.069, 0.047, 0.01, leather, 'grip', [0.015, 0, 0.042])
  a.box(-0.003, 0.061, 0.028, 0.058, 0.023, 0.004, pad, 'rubber')
  for (let i = 0; i < 6; i++)
    a.box(-0.025 + 0.009 * i, 0.061, 0.03, 0.003, 0.017, 0.002, i < 2 ? 0xd18847 : 0x727361)
  const lengths = [0.066, 0.084, 0.093, 0.083]
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.6) * 0.023,
      y = 0.099 + (i === 0 ? -0.014 : i === 1 ? -0.002 : i === 2 ? 0.003 : 0),
      len = lengths[i]
    const spread = (i - 1.48) * 0.0113
    a.ellipse(x, y, 0.019, 0.012, 0.014, 0.01, pad, 'rubber')
    a.pipe([x - 0.005, y - 0.013, 0.021], [x - 0.006, 0.077, 0.024], 0.0014, seam)
    if (open) {
      const x2 = x + spread * 0.55,
        y2 = y + len * 0.54,
        x3 = x + spread,
        y3 = y + len
      a.pipe([x, y - 0.008, -0.002], [x2, y2, -0.006], 0.0128, glove, 'grip', 0.0116)
      a.ellipse(x2, y2, -0.006, 0.012, 0.013, 0.012, leather, 'grip')
      a.pipe([x2, y2, -0.006], [x3, y3, -0.016], 0.0116, glove, 'grip', 0.0097)
      a.ellipse(x3, y3, -0.016, 0.0099, 0.011, 0.0107, pad, 'rubber')
      a.box(x2, y2, 0.005, 0.014, 0.007, 0.004, pad, 'rubber', [0, 0, -spread * 10])
    } else {
      a.pipe([x, y - 0.01, 0.006], [x, y + 0.009, -0.038], 0.0145, glove, 'grip', 0.012)
      a.ellipse(x, y + 0.008, -0.039, 0.012, 0.013, 0.013, leather, 'grip')
      a.pipe([x, y + 0.009, -0.04], [x, y - 0.021, -0.054], 0.0123, leather, 'grip', 0.0118)
      a.pipe([x, y - 0.021, -0.054], [x, y - 0.043, -0.032], 0.0118, pad, 'rubber', 0.01)
      a.box(x, y + 0.008, -0.018, 0.017, 0.012, 0.019, leather, 'grip', [0.44, 0, 0])
    }
  }
  a.ellipse(0.028, 0.044, -0.017, 0.025, 0.033, 0.026, leather, 'grip', [0, 0, -0.5])
  if (open) {
    a.pipe([0.029, 0.04, -0.017], [0.057, 0.069, -0.032], 0.018, glove, 'grip', 0.015)
    a.pipe([0.057, 0.069, -0.032], [0.074, 0.095, -0.038], 0.015, glove, 'grip', 0.012)
    a.ellipse(0.074, 0.095, -0.038, 0.012, 0.013, 0.012, pad, 'rubber')
  } else {
    a.pipe([0.032, 0.04, -0.016], [0.045, 0.074, -0.045], 0.019, leather, 'grip', 0.016)
    a.pipe([0.045, 0.074, -0.045], [0.017, 0.089, -0.063], 0.016, glove, 'grip', 0.014)
    a.ellipse(0.017, 0.089, -0.063, 0.014, 0.013, 0.014, pad, 'rubber')
  }
  return a.finish(false)
}
function rig(m: Materials, left: boolean) {
  const forearm = arm(m)
  const upper = new Model(m)
  upper.cylinder(0, 0.15, 0, 0.079, 0.097, 0.3, 0x89946f, 'clothing')
  upper.ellipse(0, 0.29, 0, 0.078, 0.073, 0.079, 0x79825e, 'clothing')
  upper.cylinder(0, 0.248, 0, 0.085, 0.084, 0.023, 0x626947, 'clothing')
  const sleeve = upper.finish(false)
  const wrist = new T.Group()
  const fist = hand(m, false),
    wave = left ? hand(m, true) : undefined
  if (!left) fist.scale.x = -1
  wrist.add(fist)
  if (wave) wrist.add(wave)
  return { forearm, sleeve, wrist, fist, wave, left }
}

export class Gestures {
  root = new T.Group()
  hands: ReturnType<typeof rig>[]
  constructor(m: Materials) {
    this.hands = [rig(m, true), rig(m, false)]
    for (const { forearm, sleeve, wrist } of this.hands) this.root.add(forearm, sleeve, wrist)
    this.root.visible = false
  }
  update(
    p: Survivor,
    aspect: number,
    walk: number,
    step: number,
    t: number,
    motion: number,
    draw: number,
  ) {
    const wave = greeting(p)
    const unarmed = p.gun === 'hands'
    this.root.visible = unarmed || !!wave
    if (!this.root.visible) return
    const width = clamp(aspect * 0.75, 0.62, 1)
    for (const { left, forearm, sleeve, wrist, fist, wave: open } of this.hands) {
      const lifted = left ? wave : 0
      wrist.visible = forearm.visible = sleeve.visible = unarmed || !!lifted
      if (!wrist.visible) continue
      const side = left ? -1 : 1,
        strike = punch(p, left)
      if (open) {
        open.visible = lifted > 0.03
        fist.visible = !open.visible
      }
      const jogging = (p.moving > 5 ? 1 : 0) * motion * (1 - lifted) * (1 - strike)
      const phase = step + (left ? 0 : Math.PI)
      const swing = Math.sin((p.waving ?? 0) * 10) * wave
      // The wrist extends forward on a jab while the other hand guards.
      const x =
        side * width * mix(0.167, 0.024, strike) +
        Math.sin(phase) * walk * 0.016 -
        lifted * 0.012 +
        swing * 0.022 * (left ? 1 : 0)
      const y =
        mix(-0.196, -0.072, strike) +
        Math.sin(t * 2.7 + side * 0.31) * motion * 0.004 +
        Math.cos(phase) * walk * 0.012 -
        jogging * 0.024 +
        lifted * 0.182 -
        draw * 0.34 -
        (unarmed ? 0 : (1 - lifted) * 0.36)
      const z =
        mix(left ? -0.437 : -0.388, -0.64, strike) + jogging * Math.sin(phase) * 0.063 - lifted * 0.036
      wrist.position.set(x, y, z)
      wrist.rotation.set(
        mix(-0.53 - strike * 0.91, -0.183, lifted),
        side * (0.91 - strike * 0.58 - lifted * 0.54),
        -side * (0.23 - strike * 0.21) + lifted * (swing * 0.31 - 0.24),
        'YXZ',
      )
      const elbow = forearm.position
      elbow.set(
        side * width * (0.295 - strike * 0.112),
        mix(-0.449, -0.199, strike) + lifted * 0.14,
        z + 0.195 + strike * 0.072,
      )
      sleeve.position.set(side * width * 0.246, -0.32 + strike * 0.073, -0.044)
      normal.subVectors(elbow, sleeve.position)
      sleeve.scale.y = normal.length() / 0.3
      sleeve.quaternion.setFromUnitVectors(vertical, normal.normalize())
      normal.subVectors(wrist.position, elbow)
      forearm.scale.y = normal.length() / 0.3
      forearm.quaternion.setFromUnitVectors(vertical, normal.normalize())
    }
  }
}
