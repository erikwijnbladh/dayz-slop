import * as T from 'three'
import { asset } from '../client/assets.ts'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const textures = [
  'asphalt',
  'bark',
  'brick',
  'concrete',
  'floor',
  'ground',
  'iron',
  'jacket',
  'leather',
  'metal',
  'needles',
  'needlesMask',
  'plaster',
  'road',
  'sand',
  'sky',
  'timber',
  'tuft',
  'tuftMask',
  'wood',
  'woods',
] as const
export type TextureKey = (typeof textures)[number]
export type Surface =
  | TextureKey
  | 'plain'
  | 'dark'
  | 'glass'
  | 'windscreen'
  | 'beacon'
  | 'lamp'
  | 'steel'
  | 'rubber'
  | 'stock'
  | 'grip'
  | 'clothing'
  | 'stripe'
export type Tint = T.ColorRepresentation
export const Y = new T.Vector3(0, 1, 0)
export const PI = Math.PI,
  HALF = PI / 2
export type XYZ = [number, number, number]
type Rotation = XYZ | T.Quaternion
const noTurn: XYZ = [0, 0, 0]
export class Materials {
  tex = {} as Record<TextureKey, T.Texture>
  mats = new Map<string, T.Material>()
  async load(progress: (t: number) => void) {
    const loader = new T.TextureLoader()
    let count = 0
    await Promise.all(
      textures.map(async (key) => {
        const t = await loader.loadAsync(asset('/terrain/' + key + '.webp'))
        if (!key.endsWith('Mask')) t.colorSpace = T.SRGBColorSpace
        t.wrapS = t.wrapT = T.RepeatWrapping
        t.anisotropy = 4
        this.tex[key] = t
        progress(++count / textures.length)
      }),
    )
  }
  get(surface: Surface) {
    let mat = this.mats.get(surface)
    if (mat) return mat
    const base = { vertexColors: true }
    if (surface === 'beacon' || surface === 'lamp' || surface === 'stripe')
      mat = new T.MeshBasicMaterial(base)
    else if (
      surface === 'steel' ||
      surface === 'rubber' ||
      surface === 'stock' ||
      surface === 'grip' ||
      surface === 'clothing'
    ) {
      const tex =
        surface === 'stock'
          ? this.tex.wood
          : surface === 'grip'
            ? this.tex.leather
            : surface === 'clothing'
              ? this.tex.jacket
              : undefined
      mat = new T.MeshStandardMaterial({
        ...base,
        map: tex ?? null,
        metalness: surface === 'steel' ? 0.57 : 0.03,
        roughness: surface === 'steel' ? 0.34 : surface === 'stock' ? 0.44 : 0.81,
      })
    } else if (surface === 'windscreen') {
      mat = new T.MeshPhongMaterial({
        ...base,
        shininess: 72,
        specular: 0x829ea0,
        transparent: true,
        opacity: 0.21,
        depthWrite: false,
      })
    } else if (surface === 'glass') {
      mat = new T.MeshPhongMaterial({ ...base, specular: 0x888e91, shininess: 54 })
    } else {
      const map = surface === 'plain' || surface === 'dark' ? null : this.tex[surface]
      mat = new T.MeshLambertMaterial({ ...base, map, side: T.DoubleSide })
    }
    this.mats.set(surface, mat)
    return mat
  }
  dispose() {
    for (const tex of Object.values(this.tex)) tex.dispose()
    for (const mat of this.mats.values()) mat.dispose()
  }
}

const box = new T.BoxGeometry()
const sphere = new T.SphereGeometry(1, 10, 7)
const rock = new T.IcosahedronGeometry(1, 0)
const cylCache = new Map<string, T.CylinderGeometry>()
const vec = new T.Vector3(),
  temp = new T.Vector3(),
  rot = new T.Quaternion(),
  euler = new T.Euler()
const c = new T.Color()

class Batch {
  pos: number[] = []
  norm: number[] = []
  uv: number[] = []
  rgb: number[] = []
  idx: number[] = []
  append(
    g: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: Tint,
    turn: Rotation,
    repeat: number,
  ) {
    const a = g.attributes.position,
      n = g.attributes.normal,
      u = g.attributes.uv
    const base = this.pos.length / 3
    c.set(color)
    if (turn instanceof T.Quaternion) rot.copy(turn)
    else rot.setFromEuler(euler.set(turn[0], turn[1], turn[2], 'YXZ'))
    for (let i = 0; i < a.count; i++) {
      vec.set(a.getX(i) * sx, a.getY(i) * sy, a.getZ(i) * sz).applyQuaternion(rot)
      this.pos.push(vec.x + x, vec.y + y, vec.z + z)
      vec.set(n.getX(i) / sx, n.getY(i) / sy, n.getZ(i) / sz).normalize()
      if (repeat && g === box) {
        const su = Math.abs(vec.x) > 0.5 ? sz : sx,
          sv = Math.abs(vec.y) > 0.5 ? sz : sy
        this.uv.push((u.getX(i) * su) / repeat + 0.043 * (x + z), (u.getY(i) * sv) / repeat + 0.05 * y)
      } else this.uv.push(u.getX(i), u.getY(i))
      vec.applyQuaternion(rot)
      this.norm.push(vec.x, vec.y, vec.z)
      this.rgb.push(c.r, c.g, c.b)
    }
    if (g.index) {
      const ids = g.index.array
      for (let i = 0; i < ids.length; i++) this.idx.push(ids[i] + base)
    } else for (let i = 0; i < a.count; i++) this.idx.push(i + base)
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.norm, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.idx)
    return g
  }
}

export class Model {
  batches = new Map<Surface, Batch>()
  mats: Materials
  constructor(mats: Materials) {
    this.mats = mats
  }
  private part(material: Surface) {
    let batch = this.batches.get(material)
    if (!batch) {
      batch = new Batch()
      this.batches.set(material, batch)
    }
    return batch
  }
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: Tint,
    mat: Surface = 'plain',
    turn: Rotation = noTurn,
    repeat = 2.4,
  ) {
    this.part(mat).append(box, x, y, z, w, h, d, color, turn, repeat)
  }
  ellipse(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: Tint,
    mat: Surface = 'plain',
    turn: Rotation = noTurn,
    rough = false,
  ) {
    this.part(mat).append(rough ? rock : sphere, x, y, z, w, h, d, color, turn, 0)
  }
  cylinder(
    x: number,
    y: number,
    z: number,
    rt: number,
    rb: number,
    height: number,
    color: Tint,
    mat: Surface = 'plain',
    turn: Rotation = noTurn,
    sides = 12,
  ) {
    const r = Math.max(rt, rb)
    const key = [rt / r, rb / r, sides].join(',')
    let g = cylCache.get(key)
    if (!g) {
      g = new T.CylinderGeometry(rt / r, rb / r, 1, sides)
      cylCache.set(key, g)
    }
    this.part(mat).append(g, x, y, z, r, height, r, color, turn, 0)
  }
  pipe(a: XYZ, b: XYZ, r: number, color: Tint, mat: Surface = 'plain', rEnd = r, sides = 8) {
    temp.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const length = temp.length()
    if (length < 0.000001) return
    const q = new T.Quaternion().setFromUnitVectors(Y, temp.normalize())
    this.cylinder(
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      rEnd,
      r,
      length,
      color,
      mat,
      q,
      sides,
    )
  }
  torus(
    x: number,
    y: number,
    z: number,
    r: number,
    tube: number,
    color: Tint,
    mat: Surface = 'plain',
    turn: Rotation = noTurn,
  ) {
    const geom = new T.TorusGeometry(r, tube, 6, 20)
    this.part(mat).append(geom, x, y, z, 1, 1, 1, color, turn, 0)
    geom.dispose()
  }
  // Extrude the silhouette of a stock, blade, gable or other custom part.
  profile(
    coords: [number, number][],
    depth: number,
    x: number,
    y: number,
    z: number,
    color: Tint,
    mat: Surface = 'plain',
    turn: Rotation = noTurn,
    bevel = 0.004,
  ) {
    const shape = new T.Shape(coords.map(([a, b]) => new T.Vector2(a, b)))
    const g = new T.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
    })
    g.translate(0, 0, -depth / 2)
    this.part(mat).append(g, x, y, z, 1, 1, 1, color, turn, 0)
    g.dispose()
  }
  finish(shadow = true) {
    const result = new T.Group()
    for (const [key, batch] of this.batches) {
      const mesh = new T.Mesh(batch.geometry(), this.mats.get(key))
      mesh.castShadow = shadow
      mesh.receiveShadow = shadow
      result.add(mesh)
    }
    return result
  }
}

// Merge static buildings and props by material, in small cells with independent frustum culling.
export function flatten(objects: T.Object3D[]) {
  const buckets = new Map<T.Material, T.BufferGeometry[]>()
  for (const obj of objects) {
    obj.updateMatrixWorld(true)
    obj.traverse((child) => {
      if (!(child instanceof T.Mesh) || Array.isArray(child.material)) return
      if (!buckets.has(child.material)) buckets.set(child.material, [])
      buckets.get(child.material)!.push(child.geometry.clone().applyMatrix4(child.matrixWorld))
    })
  }
  const group = new T.Group()
  for (const [mat, parts] of buckets) {
    const geometry = mergeGeometries(parts)
    const mesh = new T.Mesh(geometry, mat)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    for (const part of parts) part.dispose()
  }
  return group
}

export function paintSurface(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  paint(canvas.getContext('2d', { willReadFrequently: true })!)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export function labelPlane(
  texture: T.Texture,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  yaw = 0,
) {
  const plane = new T.Mesh(
    new T.PlaneGeometry(width, height),
    new T.MeshLambertMaterial({ map: texture, side: T.DoubleSide, transparent: true, alphaTest: 0.32 }),
  )
  plane.position.set(x, y, z)
  plane.rotation.y = yaw
  return plane
}
