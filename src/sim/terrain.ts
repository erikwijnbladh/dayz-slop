import { clamp, mix, noise, smooth, segmentDistanceSquared } from './math.ts'
import type { Point } from './math.ts'

export const EXTENT = 768
export const STEP = 2
export const SIDE = (EXTENT * 2) / STEP + 1
export const spawn = { x: 0, z: 536 }
export interface District extends Point {
  name: string
  level: number
  radius: number
  danger: number
  feature: string
}
export const places: District[] = [
  { x: 0, z: 445, name: 'Brannvik', level: 8, radius: 55, danger: 1, feature: 'Fishing village' },
  { x: 176, z: 300, name: 'Havn Pier', level: 3.2, radius: 55, danger: 2, feature: 'Harbour • battery' },
  { x: -270, z: 242, name: 'Larch Farm', level: 23, radius: 57, danger: 1, feature: 'Farmland' },
  { x: -44, z: 26, name: 'Asterby', level: 23, radius: 76, danger: 3, feature: 'Town • clinic' },
  { x: 317, z: -24, name: 'Holt Works', level: 14, radius: 63, danger: 3, feature: 'Industrial zone' },
  { x: -357, z: -167, name: 'Fort Kald', level: 34, radius: 68, danger: 4, feature: 'Military • coil' },
  { x: -24, z: -303, name: 'Skarn Relay', level: 71, radius: 44, danger: 4, feature: 'Radio station' },
  { x: 242, z: -404, name: 'Northwatch', level: 22, radius: 49, danger: 2, feature: 'Ranger post' },
  { x: -124, z: -546, name: 'Nyland', level: 14, radius: 40, danger: 2, feature: 'Outpost' },
  { x: -508, z: 30, name: 'Moss Glen', level: 16, radius: 43, danger: 1, feature: 'Hunting lodge' },
  { x: 505, z: 35, name: 'Lowlight', level: 9, radius: 32, danger: 2, feature: 'Lighthouse' },
]
export const roads: Point[][] = [
  [
    [-12, 645],
    [0, 589],
    [0, 536],
    [0, 470],
    [0, 404],
    [0, 375],
    [-22, 310],
    [-74, 232],
    [-75, 155],
    [-44, 95],
    [-44, 26],
    [-44, -67],
    [-17, -148],
    [-24, -241],
    [-24, -303],
    [-24, -366],
    [-46, -438],
    [-124, -511],
    [-124, -580],
  ],
  [
    [-343, 242],
    [-225, 242],
    [-150, 211],
    [-74, 232],
    [24, 239],
    [103, 300],
    [233, 300],
  ],
  [
    [0, 404],
    [70, 372],
    [117, 353],
    [176, 300],
    [176, 244],
    [187, 175],
    [224, 105],
    [263, 31],
    [317, -24],
    [373, -24],
    [454, 35],
    [517, 35],
  ],
  [
    [-510, 30],
    [-453, 88],
    [-387, 132],
    [-312, 166],
    [-270, 197],
    [-270, 242],
    [-258, 313],
    [-194, 374],
    [-107, 398],
    [0, 404],
  ],
  [
    [-565, 30],
    [-465, 30],
    [-383, 8],
    [-260, 1],
    [-159, 26],
    [28, 26],
    [148, 10],
    [263, 31],
  ],
  [
    [-510, 30],
    [-529, -25],
    [-487, -107],
    [-419, -167],
    [-296, -167],
    [-178, -112],
    [-115, -79],
    [-44, -67],
  ],
  [
    [-357, -167],
    [-357, -234],
    [-294, -298],
    [-241, -381],
    [-185, -464],
    [-124, -511],
  ],
  [
    [-24, -303],
    [58, -303],
    [124, -362],
    [191, -404],
    [293, -404],
    [325, -318],
    [344, -192],
    [317, -95],
    [317, 25],
  ],
  [
    [-44, -67],
    [55, -99],
    [165, -96],
    [317, -24],
  ],
  [
    [-112, -9],
    [-112, 62],
    [24, 62],
    [24, -9],
    [-112, -9],
  ],
  [
    [-405, -130],
    [-307, -130],
  ],
  [
    [268, -57],
    [369, -57],
  ],
].map((line) => line.map(([x, z]) => ({ x, z })))

export const ROAD_HALF = 3.45
export function roadDistance(x: number, z: number) {
  let d = Infinity
  for (const path of roads)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i]
      if (
        x < Math.min(a.x, b.x) - 15 ||
        x > Math.max(a.x, b.x) + 15 ||
        z < Math.min(a.z, b.z) - 15 ||
        z > Math.max(a.z, b.z) + 15
      )
        continue
      d = Math.min(d, segmentDistanceSquared(x, z, a, b))
    }
  return Math.sqrt(d)
}
function hill(x: number, z: number, cx: number, cz: number, r: number) {
  return Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r))
}
function height(x: number, z: number) {
  const edgeNoise = (noise((x - 243) / 95, z / 95) - 0.5) * 55 + (noise(x / 28, z / 28) - 0.5) * 10
  // The flooded caldera cuts a bay into the south-eastern shore.
  const coast = Math.min(
    (1 - Math.sqrt(((x + 24) / 657) ** 2 + ((z - 10) / 707) ** 2)) * 650 + edgeNoise,
    Math.hypot(x - 481, (z - 348) * 1.12) - 247 + edgeNoise * 0.42,
    Math.hypot(x + 389, (z - 575) * 1.25) - 117 + edgeNoise * 0.5,
  )
  if (coast < -10) return Math.max(-11, coast * 0.28)
  const ground =
    noise(x / 131 + 6, z / 131) * 19 +
    noise(x / 67, z / 67) * 5 +
    noise(x / 26, z / 26) * 2 +
    noise(x / 8, z / 8) * 0.45
  let h =
    6 +
    ground +
    hill(x, z, -38, -310, 158) * 52 +
    hill(x, z, 126, -174, 80) * 56 +
    hill(x, z, -238, -139, 142) * 29
  h += hill(x, z, -273, 87, 125) * 39 + hill(x, z, 155, 75, 75) * 14 + hill(x, z, -151, 479, 90) * 31
  h += hill(x, z, 7, 558, 70) * 9 + hill(x, z, 403, -241, 96) * 31
  for (const place of places) {
    const d2 = (x - place.x) ** 2 + (z - place.z) ** 2
    if (d2 < (place.radius + 84) ** 2)
      h = mix(place.level, h, smooth(place.radius, place.radius + 84, Math.sqrt(d2)))
  }
  h = mix(coast * 0.128, h, smooth(0, 120, coast))
  if (z > 235 && z < 361 && x > 105 && x < 250) {
    const factor = smooth(235, 259, z) * smooth(361, 333, z) * smooth(105, 135, x)
    h = mix(h, mix(3.2, -4, smooth(222, 248, x)), factor)
  }
  // An unbroken gentle descent from the south approach into Brannvik.
  const ridge = smooth(110, 6, Math.abs(x)) * smooth(484, 502, z) * smooth(607, 559, z)
  h = mix(h, 8 + smooth(498, 557, z) * 8, ridge)
  return h
}
export function localDistrict(x: number, z: number) {
  let nearest = places[0],
    min = Infinity
  for (const place of places) {
    const d = (place.x - x) ** 2 + (place.z - z) ** 2
    if (d < min) {
      nearest = place
      min = d
    }
  }
  return min < (nearest.radius + 54) ** 2 ? nearest : null
}
export class Terrain {
  heights = new Float32Array(SIDE * SIDE)
  constructor() {
    for (let j = 0; j < SIDE; j++)
      for (let i = 0; i < SIDE; i++) {
        this.heights[j * SIDE + i] = height(i * STEP - EXTENT, j * STEP - EXTENT)
      }
    this.gradeRoads()
  }
  private gradeRoads() {
    const temp = this.heights.slice()
    const influence = new Float32Array(temp.length)
    for (const path of roads)
      for (let k = 1; k < path.length; k++) {
        const a = path[k - 1],
          b = path[k],
          dx = b.x - a.x,
          dz = b.z - a.z
        const length2 = dx * dx + dz * dz
        for (
          let j = Math.floor((Math.min(a.z, b.z) + EXTENT - 21) / STEP);
          j <= (Math.max(a.z, b.z) + EXTENT + 21) / STEP;
          j++
        )
          for (
            let i = Math.floor((Math.min(a.x, b.x) + EXTENT - 21) / STEP);
            i <= (Math.max(a.x, b.x) + EXTENT + 21) / STEP;
            i++
          ) {
            const x = i * STEP - EXTENT,
              z = j * STEP - EXTENT,
              index = j * SIDE + i
            const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / length2)
            const strength = smooth(20, 5, Math.hypot(x - a.x - t * dx, z - a.z - t * dz))
            influence[index] = Math.max(influence[index], strength)
          }
      }
    const active: number[] = []
    for (let i = 0; i < influence.length; i++) if (influence[i]) active.push(i)
    for (let round = 0; round < 76; round++) {
      const src = round % 2 ? temp : this.heights,
        out = round % 2 ? this.heights : temp
      for (const i of active) {
        const average = (src[i + 1] + src[i - 1] + src[i - SIDE] + src[i + SIDE]) * 0.25
        out[i] = mix(src[i], average, influence[i] * 0.84)
      }
    }
  }
  // Match the exact diagonal and linear height of the mesh triangles.
  at(x: number, z: number) {
    const u = clamp((x + EXTENT) / STEP, 0, SIDE - 1.00001)
    const v = clamp((z + EXTENT) / STEP, 0, SIDE - 1.00001)
    const i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j
    const ix = j * SIDE + i,
      h = this.heights
    return a + b <= 1
      ? h[ix] * (1 - a - b) + h[ix + 1] * a + h[ix + SIDE] * b
      : h[ix + SIDE + 1] * (a + b - 1) + h[ix + 1] * (1 - b) + h[ix + SIDE] * (1 - a)
  }
  flatten(x: number, z: number, w: number, d: number, y: number) {
    for (
      let i = Math.floor((x - w - 5 + EXTENT) / STEP);
      i <= Math.ceil((x + w + 5 + EXTENT) / STEP);
      i++
    ) {
      for (
        let j = Math.floor((z - d - 5 + EXTENT) / STEP);
        j <= Math.ceil((z + d + 5 + EXTENT) / STEP);
        j++
      ) {
        const f = smooth(
          0.6,
          5,
          Math.max(Math.abs(i * STEP - EXTENT - x) - w, Math.abs(j * STEP - EXTENT - z) - d),
        )
        const ix = j * SIDE + i
        this.heights[ix] = mix(y, this.heights[ix], f)
      }
    }
  }
}
