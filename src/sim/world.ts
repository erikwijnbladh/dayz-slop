import { clamp, dist2, Grid, noise, offset, random, rayBox, TAU } from './math.ts'
import type { Box, Vec, Point } from './math.ts'
import { landings } from './coast.ts'
import { truckRay } from './vehicles.ts'
import type { Car } from './state.ts'
import { Terrain, places, roadDistance, ROAD_HALF } from './terrain.ts'
import { cargo, crane, cutter, onPier, deckHeight } from './harbour.ts'

export type Impact = 'soil' | 'water' | 'wood' | 'metal' | 'stone'
export type Contact = { surface?: Impact }
export type Use = 'home' | 'medical' | 'store' | 'shed' | 'barracks' | 'lodge' | 'depot' | 'radio'
export type Loot = Use | 'starter' | 'car' | 'cell' | 'coil' | 'rations' | 'arms' | 'shore'
export interface Building extends Vec {
  use: Use
  yaw: number
  width: number
  depth: number
  height: number
  id: number
}
export interface Part {
  x: number
  z: number
  w: number
  d: number
  bottom: number
  top: number
  kind: 'wall' | 'divider' | 'door' | 'counter' | 'bed' | 'shelf'
}
export interface Tree extends Vec {
  height: number
  variant: number
  radius: number
}
export interface Crate extends Vec {
  id: number
  kind: Loot
  angle: number
  label: string
  model: 'case' | 'crate' | 'wreck' | 'bag' | 'locker'
}
export interface Sign extends Vec {
  angle: number
  text: string
  sub: string
}
export interface Fence extends Vec {
  axis: 'x' | 'z'
  size: number
  wire: boolean
}
export const relay = { x: -6, z: -307 }
export const mast = { x: -6, z: -319 }
export const dropZone = { x: -14, z: -295 }
export const doorWidth = 1.65

// Room coordinates are relative to the front of the building. A single parts list keeps
// the rendered window openings, doorways, furniture and the server's shot tests identical.
export function roomParts(b: Building) {
  const w = b.width / 2,
    d = b.depth / 2,
    h = b.height,
    door = doorWidth / 2
  const parts: Part[] = []
  const add = (
    x: number,
    z: number,
    width: number,
    depth: number,
    from: number,
    to: number,
    kind: Part['kind'] = 'wall',
  ) => {
    parts.push({ x, z, w: width, d: depth, bottom: from, top: to, kind })
  }
  function wall(x: number, z: number, size: number, front: boolean, window: boolean) {
    const piece = (a: number, l: number, lo: number, hi: number) =>
      add(x + (front ? a : 0), z + (front ? 0 : a), front ? l : 0.2, front ? 0.2 : l, lo, hi)
    if (!window) {
      piece(0, size, 0, h)
      return
    }
    const opening = Math.min(size - 0.86, 1.92)
    piece(0, size, 0, 1.03)
    piece(0, size, 2.14, h)
    for (const sign of [-1, 1]) piece((sign * (size + opening)) / 4, (size - opening) / 2, 1.03, 2.14)
  }
  for (const s of [-1, 1]) {
    wall((s * (w + door)) / 2, -d, w - door, true, true)
    wall(w * s, 0, d * 2, false, true)
  }
  wall(0, d, w * 2, true, b.use !== 'depot')
  add(0, -d, doorWidth, 0.2, 2.36, h)
  add(0, -d, doorWidth, 0.17, 0, 2.36, 'door')
  if (b.use === 'home' || b.use === 'lodge' || b.use === 'barracks') {
    add(-w + 0.58, d - 1.6, 1, 2.17, 0, 0.62, 'bed')
    add(w - 1.65, d - 0.55, 2.8, 0.82, 0, 0.87, 'counter')
    add(-w * 0.54, -0.58, w * 0.92, 0.17, 0, h, 'divider')
  } else if (b.use === 'store' || b.use === 'medical' || b.use === 'radio') {
    add(-w + 1.6, 0, 3.2, 0.72, 0, 1, 'counter')
    add(w - 0.55, d - 0.66, 0.75, 1.28, 0, 1.83, 'shelf')
  } else {
    add(-w + 0.6, d - 1, 0.83, 1.75, 0, 1.93, 'shelf')
    add(w - 0.7, 0, 1.1, 2.65, 0, 1, 'counter')
  }
  return parts
}
export class World {
  terrain = new Terrain()
  grid = new Grid<Box>(12)
  houses: Building[] = []
  trees: Tree[] = []
  crates: Crate[] = []
  wells: Vec[] = []
  rocks: (Vec & { size: number })[] = []
  signs: Sign[] = []
  fences: Fence[] = []
  poles: (Vec & { follow?: Vec })[] = []
  doors: Vec[] = []
  props = new Grid<Point>(16)
  trunks = new Grid<Tree>(16)
  constructor() {
    this.villages()
    this.infrastructure()
    this.woodland()
    // Add beach props after planting so old worlds keep the same forest.
    for (const site of landings) {
      this.crate(site.bag, 'shore', site.yaw, 'bag', 'Shore bag')
      const boat = this.at(site.boat)
      this.props.add(boat, boat.x, boat.z)
      for (const dz of [-1.32, 0, 1.32])
        this.box(
          offset(boat, site.yaw, 0, dz),
          1.46,
          1.46,
          boat.y - 0.42,
          boat.y + 0.74,
          undefined,
          'wood',
        )
      const sign = this.at(site.sign)
      this.box(sign, 0.19, 0.19, sign.y - 0.25, sign.y + 1.93, undefined, 'wood')
    }
    for (const c of cargo) {
      const base = this.ground(c.x, c.z)
      this.box(c, 7, 2.52, base - 0.5, base + c.stack * 2.7, undefined, 'metal')
    }
    this.box(crane, 3.8, 3.8, deckHeight - 0.25, deckHeight + 10.2, undefined, 'metal')
    this.box(cutter, 13.8, 4.35, -2, 2.06, undefined, 'metal')
    this.box(cutter, 4.3, 3.42, 2, 4.37, undefined, 'metal')
  }
  ground(x: number, z: number) {
    const base = this.terrain.at(x, z)
    return onPier(x, z) ? Math.max(base, deckHeight) : base
  }
  at(p: Point, h = 0): Vec {
    return { x: p.x, z: p.z, y: this.ground(p.x, p.z) + h }
  }
  private box(
    p: Point,
    width: number,
    depth: number,
    low: number,
    high: number,
    door?: number,
    surface: Box['surface'] = 'stone',
  ) {
    const box: Box = {
      x0: p.x - width / 2,
      x1: p.x + width / 2,
      z0: p.z - depth / 2,
      z1: p.z + depth / 2,
      y0: low,
      y1: high,
      door,
      surface,
    }
    this.grid.add(box, box.x0, box.z0, box.x1, box.z1)
  }
  private crate(
    p: Point,
    kind: Loot,
    angle: number,
    model: Crate['model'] = 'crate',
    label = 'Supply crate',
  ) {
    const c = { ...this.at(p, 0.08), id: this.crates.length, kind, angle, model, label }
    this.crates.push(c)
    const turns = Math.abs(Math.sin(angle)) > 0.7
    const [w, d, h] =
      model === 'wreck'
        ? [1.86, 4.35, 1.36]
        : model === 'locker'
          ? [0.86, 0.52, 1.83]
          : model === 'bag'
            ? [0.68, 0.45, 0.32]
            : [1.05, 0.64, 0.59]
    if (model !== 'bag')
      this.box(
        c,
        turns ? d : w,
        turns ? w : d,
        c.y - 0.24,
        c.y + h,
        undefined,
        model === 'crate' ? 'wood' : 'metal',
      )
    this.props.add(p, p.x, p.z)
  }
  private house(x: number, z: number, turn: number, use: Use = 'home', special?: Loot) {
    const large = use === 'depot' || use === 'barracks'
    const width = large ? 12 : use === 'shed' ? 6 : 8.6
    const depth = large ? 10 : use === 'shed' ? 6 : 7.8
    const yaw = (turn * Math.PI) / 2,
      y = this.ground(x, z),
      swap = turn % 2 !== 0
    const b = {
      x,
      z,
      y: y + 0.07,
      use,
      yaw,
      width,
      depth,
      id: this.houses.length,
      height: large ? 4.2 : 3.04,
    }
    this.houses.push(b)
    this.terrain.flatten(x, z, (swap ? depth : width) / 2 + 1, (swap ? width : depth) / 2 + 1, y)
    for (const p of roomParts(b)) {
      const pos = offset(b, yaw, p.x, -p.z)
      this.box(
        pos,
        swap ? p.d : p.w,
        swap ? p.w : p.d,
        b.y + p.bottom - 0.015,
        b.y + p.top,
        p.kind === 'door' ? b.id : undefined,
        p.kind !== 'wall' || ['shed', 'lodge', 'home'].includes(use) ? 'wood' : 'stone',
      )
      if (p.kind === 'door') this.doors.push({ ...pos, y: b.y })
    }
    this.box(b, swap ? depth : width, swap ? width : depth, b.y + b.height, b.y + b.height + 0.23)
    const pos = (right: number, back: number) => offset(b, yaw, right, -back)
    const medical = use === 'medical',
      arms = use === 'barracks' || use === 'lodge'
    this.crate(
      pos(width / 2 - 0.8, -depth / 2 + 1.06),
      special || use,
      yaw,
      medical ? 'case' : arms ? 'locker' : 'crate',
      special
        ? 'Relay supplies'
        : medical
          ? 'Medical case'
          : arms
            ? 'Gun locker'
            : use === 'store'
              ? 'Stockroom box'
              : 'Supply crate',
    )
    if (use !== 'shed') {
      this.crate(
        pos(0, depth / 2 - 1),
        use === 'home' || use === 'store' ? 'rations' : arms ? 'arms' : use,
        yaw,
        'bag',
        arms ? 'Ammo pouch' : 'Duffel bag',
      )
    }
  }
  private villages() {
    // Fronts face N, E, S, W in clockwise quarter turns.
    const add = (x: number, z: number, turn: number, use?: Use, special?: Loot) =>
      this.house(x, z, turn, use, special)
    add(-13, 487, 1, 'store')
    add(14, 480, 3, 'home')
    add(-21, 462, 1)
    add(17, 454, 3, 'medical')
    add(-15, 434, 1, 'home')
    add(13, 423, 3, 'shed')
    add(-33, 446, 2, 'shed')
    add(39, 437, 3, 'home')
    add(139, 287, 2, 'store')
    add(144, 319, 0)
    add(183, 336, 0, 'medical')
    add(198, 281, 2, 'depot', 'cell')
    add(194, 315, 0, 'depot')
    add(213, 324, 3, 'shed')
    add(156, 264, 1, 'shed')
    add(-295, 223, 2, 'depot')
    add(-251, 219, 3, 'home')
    add(-293, 260, 1, 'shed')
    add(-243, 266, 3, 'lodge')
    add(-276, 281, 2, 'home')
    for (const x of [-95, -70, -18, 8]) {
      add(x, 9, 2, x === -70 ? 'store' : 'home')
      add(x, 44, 0, x === -18 ? 'medical' : 'home')
      add(x, -25, 2, x === 8 ? 'lodge' : 'home')
    }
    add(-60, 79, 1, 'depot')
    add(-27, 83, 3, 'shed')
    add(281, -72, 2, 'depot')
    add(301, 5, 0, 'store')
    add(338, -41, 2, 'depot')
    add(349, -6, 0, 'shed')
    add(336, -75, 2, 'depot')
    add(299, -78, 2, 'home')
    add(-391, -149, 2, 'barracks')
    add(-375, -189, 2, 'medical')
    add(-336, -189, 2, 'barracks', 'coil')
    add(-331, -148, 0, 'depot')
    add(-361, -114, 0, 'shed')
    add(-397, -192, 2, 'lodge')
    add(-42, -319, 1, 'radio')
    add(-39, -285, 1, 'barracks')
    add(-5, -285, 3, 'shed')
    add(215, -419, 2, 'lodge')
    add(246, -388, 0, 'barracks')
    add(264, -419, 2, 'home')
    add(-139, -554, 1, 'shed')
    add(-106, -540, 3, 'lodge')
    add(-141, -529, 1)
    add(-493, 16, 2, 'lodge')
    add(-531, 45, 0, 'shed')
    add(489, 52, 0, 'home')
    const wrecks = [
      [-3.64, 525, 0],
      [4.1, 467, 0],
      [-5, 397, 0],
      [129, 304, 1],
      [190, 296, 1],
      [-278, 238, 1],
      [-39, 36, 0],
      [-84, 21, 1],
      [-3, 30, 1],
      [-356, -148, 1],
      [302, -20, 1],
      [-20, -279, 0],
      [239, -409, 1],
      [-120, -568, 0],
    ]
    wrecks.forEach(([x, z, r], i) =>
      this.crate(
        { x, z },
        i === 0 ? 'starter' : 'car',
        (r * Math.PI) / 2 + (i === 0 ? 0.12 : 0.025 * i),
        'wreck',
        i === 0 ? 'Abandoned sedan' : 'Car boot',
      ),
    )
    for (const [x, z] of [
      [-7, 475],
      [167, 311],
      [-278, 262],
      [-55, 11],
      [331, -12],
      [-380, -138],
      [-31, -313],
      [219, -395],
      [-117, -553],
      [-486, 34],
      [494, 24],
    ]) {
      const p = this.at({ x, z })
      this.wells.push(p)
      this.box(p, 0.56, 0.56, p.y - 0.1, p.y + 1.37, undefined, 'metal')
      this.props.add(p, x, z)
    }
    // A roadside bag gives a new arrival a quiet first interaction.
    this.crate({ x: -1.64, z: 528.35 }, 'rations', 0, 'bag', 'Travel bag')
  }
  private infrastructure() {
    for (const [x, z, turn, text, sub] of [
      [4.55, 521, 2, 'BRANNVIK', 'SOUTH COAST'],
      [-4.8, 407, 0, 'BRANNVIK', 'SOUTH COAST'],
      [109, 294, 3, 'HAVN PIER', 'PORT AUTHORITY'],
      [-315, 249, 3, 'LARCH FARM', 'ROUTE 4'],
      [-39, 98, 2, 'ASTERBY', 'TOWNSHIP'],
      [257, -17, 3, 'HOLT WORKS', 'NO TRESPASSING'],
      [-288, -161, 1, 'FORT KALD', 'RESTRICTED'],
      [-19, -249, 2, 'SKARN', 'RADIO RELAY'],
      [280, -398, 1, 'NORTHWATCH', 'RANGER STATION'],
      [-118, -518, 2, 'NYLAND', 'NORTH COAST'],
      [-465, 25, 1, 'MOSS GLEN', 'RESERVE'],
      [467, 30, 3, 'LOWLIGHT', 'LIGHT STATION'],
    ] as const) {
      const p = this.at({ x, z })
      this.signs.push({ ...p, angle: (turn * Math.PI) / 2, text, sub })
      this.props.add(p, x, z)
    }
    for (const [x, z, axis, size, wire] of [
      [-10, 472, 'x', 9, 0],
      [10, 470, 'x', 12, 0],
      [-8, 454, 'z', 12, 0],
      [7, 443, 'z', 14, 0],
      [-17, 501, 'x', 22, 0],
      [25, 490, 'x', 19, 0],
      [8, 492, 'z', 9, 0],
      [-25, 476, 'z', 17, 0],
      [-264, 258, 'z', 22, 0],
      [-292, 211, 'x', 29, 0],
      [202, 270, 'x', 37, 1],
      [163, 338, 'x', 39, 1],
      [338, -90, 'x', 28, 1],
      [-390, -209, 'x', 45, 1],
      [-328, -209, 'x', 39, 1],
      [-407, -192, 'z', 33, 1],
      [-306, -187, 'z', 27, 1],
      [-3, -333, 'x', 34, 1],
      [-7, -275, 'x', 23, 1],
      [-54, -298, 'z', 30, 1],
    ] as const) {
      const p = this.at({ x, z })
      this.fences.push({ ...p, axis, size, wire: !!wire })
      if (!wire)
        this.box(
          p,
          axis === 'x' ? size : 0.16,
          axis === 'z' ? size : 0.16,
          p.y - 0.38,
          p.y + 1.04,
          undefined,
          'wood',
        )
      else
        this.box(
          p,
          axis === 'x' ? size : 0.12,
          axis === 'z' ? size : 0.12,
          p.y - 0.45,
          p.y + 2.35,
          undefined,
          'metal',
        )
    }
    for (const [x, start, end] of [
      [-6.1, 555, 405],
      [7, 459, 412],
      [-50, 95, -47],
      [-30, -196, -325],
      [323, 8, -103],
      [-130, -521, -579],
    ]) {
      let prev: (Vec & { follow?: Vec }) | undefined
      for (let z = start; z > end; z -= 25) {
        const p = this.at({ x, z })
        if (prev) prev.follow = p
        this.poles.push(p)
        this.props.add(p, x, z)
        prev = p
        this.box(p, 0.23, 0.23, p.y - 0.4, p.y + 7.6, undefined, 'wood')
      }
    }
    this.box(
      relay,
      2.05,
      0.9,
      this.ground(relay.x, relay.z),
      this.ground(relay.x, relay.z) + 2.22,
      undefined,
      'metal',
    )
    const lighthouse = { x: 509, z: 19 },
      hy = this.ground(509, 19)
    this.box(lighthouse, 5.25, 5.25, hy - 0.4, hy + 18)
    for (const [x, z, r] of [
      [-21, 417, 2.9],
      [193, 266, 3],
      [203, 266, 3],
      [270, -10, 3],
      [278, -10, 3],
      [-304, 229, 2.7],
      [-310, 229, 2.7],
    ]) {
      const y = this.ground(x, z)
      this.box({ x, z }, r * 1.7, r * 1.7, y - 0.5, y + 13)
    }
  }
  private woodland() {
    const rng = random(725993)
    for (let i = 0; i < 36400; i++) {
      const x = rng() * 1400 - 700,
        z = rng() * 1450 - 725
      const y = this.terrain.at(x, z)
      if (y < 1.6 || roadDistance(x, z) < 6 || noise(x / 74 + 3, z / 73) + rng() * 0.52 < 0.62) continue
      const settlement = places.some((p) => dist2(p, { x, z }) < p.radius * p.radius * 0.95)
      if (settlement && (rng() > 0.13 || this.houses.some((h) => dist2(h, { x, z }) < 120))) continue
      if (
        (Math.abs(x) < 9 && z > 464 && z < 555) ||
        dist2({ x, z }, relay) < 160 ||
        dist2({ x, z }, mast) < 125
      )
        continue
      if (this.blocked(x, z, y, 1.55, 2, []) || this.nearProp(x, z, 2)) continue
      if (rng() < 0.08) {
        const size = 0.47 + rng() * 1.7
        this.rocks.push({ x, z, y, size })
        this.box({ x, z }, size * 1.4, size, y - size, y + size * 0.74)
        continue
      }
      this.plant(x, z, 5 + rng() * 16, Math.floor(rng() * 6))
    }
    for (const [x, z, h] of [
      [-8, 531, 18],
      [10, 532, 20],
      [13, 527, 12],
      [-11, 518, 16],
      [11, 514, 17],
      [-12, 512, 10],
      [-18, 506, 17],
      [16, 500, 18],
      [23, 501, 13],
      [-33, 487, 19],
      [32, 482, 18],
      [34, 453, 19],
      [-31, 438, 21],
    ]) {
      this.plant(x, z, h, Math.floor(rng() * 6))
    }
  }
  private plant(x: number, z: number, height: number, variant: number) {
    const y = this.ground(x, z),
      radius = height * 0.0135
    const t = { x, z, y, height, variant, radius }
    this.trees.push(t)
    this.trunks.add(t, x, z)
    this.box(t, radius * 1.75, radius * 1.75, y - 0.25, y + height * 0.86, undefined, 'wood')
  }
  nearProp(x: number, z: number, r: number) {
    let blocked = false
    this.props.query(x - r, z - r, x + r, z + r, (p) => {
      if ((x - p.x) ** 2 + (z - p.z) ** 2 <= r * r) blocked = true
    })
    return blocked
  }
  inside(p: Point) {
    return this.houses.find((b) => {
      const swap = b.yaw % Math.PI !== 0
      return (
        Math.abs(p.x - b.x) < (swap ? b.depth : b.width) / 2 &&
        Math.abs(p.z - b.z) < (swap ? b.width : b.depth) / 2
      )
    })
  }
  blocked(x: number, z: number, y: number, r: number, height: number, open: readonly boolean[]) {
    let hit = false
    this.grid.query(x - r, z - r, x + r, z + r, (b) => {
      if (hit || b.y0 >= y + height || b.y1 <= y + 0.24 || (b.door !== undefined && open[b.door])) return
      if ((x - clamp(x, b.x0, b.x1)) ** 2 + (z - clamp(z, b.z0, b.z1)) ** 2 < r * r) hit = true
    })
    return hit
  }
  // Returns the distance to the first solid surface or the weapon's maximum reach.
  ray(
    o: Vec,
    d: Vec,
    max: number,
    open: readonly boolean[],
    terrain = true,
    cars: readonly Car[] = [],
    contact?: Contact,
  ) {
    const ex = o.x + d.x * max,
      ez = o.z + d.z * max
    let best = cars.length ? truckRay(cars, o, d, max) : max
    if (contact) contact.surface = best < max ? 'metal' : undefined
    this.grid.query(Math.min(o.x, ex), Math.min(o.z, ez), Math.max(o.x, ex), Math.max(o.z, ez), (b) => {
      if (b.door !== undefined && open[b.door]) return
      const hit = rayBox(o, d, b, best)
      if (hit < best) {
        best = hit
        if (contact) contact.surface = b.surface
      }
    })
    if (terrain && best > 0) {
      const beneath = (t: number) =>
        o.y + d.y * t < Math.max(0, this.ground(o.x + d.x * t, o.z + d.z * t))
      for (let t = 0.4; ; t += 0.65) {
        const end = Math.min(t, best)
        if (beneath(end)) {
          // Refine the crossing so a steep shot raises debris at the surface,
          // including when it lands in the last partial step of the ray.
          let low = Math.max(0, t - 0.65),
            high = end
          for (let n = 0; n < 9; n++) {
            const mid = (low + high) * 0.5
            if (beneath(mid)) high = mid
            else low = mid
          }
          best = low
          if (contact) {
            const x = o.x + d.x * best,
              z = o.z + d.z * best
            const floor = this.inside({ x, z })
            contact.surface =
              this.ground(x, z) < 0
                ? 'water'
                : onPier(x, z)
                  ? 'wood'
                  : floor
                    ? floor.use === 'depot'
                      ? 'stone'
                      : 'wood'
                    : roadDistance(x, z) < ROAD_HALF
                      ? 'stone'
                      : 'soil'
          }
          break
        }
        if (t >= best) break
      }
    }
    return best
  }
  clear(a: Vec, b: Vec, open: readonly boolean[], cars: readonly Car[] = []) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z
    const len = Math.hypot(dx, dy, dz)
    if (len < 0.1) return true
    return this.ray(a, { x: dx / len, y: dy / len, z: dz / len }, len, open, true, cars) >= len - 0.04
  }
  freeSpot(base: Point, rng: () => number, radius: number, open: boolean[]) {
    for (let i = 0; i < 36; i++) {
      const p = this.at(offset(base, rng() * TAU, 0, 1.5 + rng() * radius))
      if (p.y > 1 && !this.blocked(p.x, p.z, p.y, 0.49, 2, open) && !this.inside(p)) return p
    }
    return this.at(base)
  }
}
