import * as T from 'three'
import { noise, random, TAU } from '../sim/math.ts'
import type { Tree, World } from '../sim/world.ts'
import { roadDistance } from '../sim/terrain.ts'
import { onPier } from '../sim/harbour.ts'
import { Materials, Model, paintSurface } from './geometry.ts'

const white = new T.Color()
const position = new T.Vector3(),
  scale = new T.Vector3(),
  rotation = new T.Quaternion(),
  Y = new T.Vector3(0, 1, 0),
  matrix = new T.Matrix4()

// Build a small number of full, asymmetric spruce crowns. Each card is one frond
// with its own bend, UV cutout, and shading. Card normals point out of the crown.
function spruce(m: Materials, variant: number, needles: T.Material) {
  const tree = new T.Group()
  const rng = random(993633 + variant * 3925)
  const model = new Model(m)
  const barkColor = [0x9d9387, 0xb7b9ae, 0xb5ab9d][variant % 3]
  model.cylinder(0, 4.86, 0, 0.03, 0.165, 10.43, barkColor, 'bark')
  const trunk = model.finish()
  tree.add(trunk)
  const xyz: number[] = [],
    norm: number[] = [],
    uv: number[] = [],
    color: number[] = [],
    idx: number[] = []
  const start = [1.32, 2.4, 0.74][variant % 3]
  const spread = [1.88, 1.52, 2.3][variant % 3]
  const rows = 23
  const branches = new Model(m)
  for (let k = 0; k < rows; k++) {
    const t = k / (rows - 1)
    const y = start + (9.73 - start) * t
    const radius = spread * (1.14 - Math.pow(t, 1.32)) * (0.82 + rng() * 0.3)
    const count = Math.floor(10 + rng() * 4 - 4 * t)
    const phase = rng() * TAU
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + phase + (rng() - 0.5) * 0.51
      const x = Math.cos(a),
        z = Math.sin(a)
      const length = radius * (0.69 + rng() * 0.56)
      const dy = (-0.31 - rng() * 0.32 + t * 0.72) * length
      const lift = y + (rng() - 0.5) * 0.31
      if (k % 2 === 0 && k < 18) {
        branches.pipe(
          [0, lift, 0],
          [x * length * 0.8, lift + dy * 0.81, z * length * 0.8],
          0.032 * (1 - t),
          0x554539,
          'plain',
          0.009,
          4,
        )
      }
      const n = k > 18 ? 2 : 4
      for (let j = 0; j < n; j++) {
        const along = j / n
        const base = along * length * 0.96
        const size = length * (0.51 + rng() * 0.28) * (1 - along * 0.45) + 0.11
        const tilt = dy / length + (rng() - 0.44) * 0.67
        const up = lift + dy * along * 0.91
        const channels = 2
        for (let l = 0; l < channels; l++) {
          const side = (l ? 0.51 : -0.51) * (1 - along * 0.38)
          const bx = (x - z * side) * size,
            bz = (z + x * side) * size
          const rot = rng() * 0.92 - 0.44 + (l ? 0.53 : -0.53)
          const ux = -z * Math.cos(rot) * size * 0.5,
            uz = x * Math.cos(rot) * size * 0.5,
            uy = Math.sin(rot) * size * 0.45
          const sx = x * base,
            sz = z * base
          const n0 = xyz.length / 3
          const c = (0.62 + rng() * 0.38) * (0.59 + 0.41 * t) * (0.71 + 0.29 * along)
          const uvs = variant % 2 ? [0.31, 0.64, 0.395, 0.78] : [0.185, 0.43, 0.037, 0.315]
          for (const [w, h] of [
            [-1, 0],
            [1, 0],
            [1, 1],
            [-1, 1],
          ]) {
            xyz.push(sx + ux * w + bx * h, up + uy * w + size * tilt * h, sz + uz * w + bz * h)
            norm.push(x * 0.75, 0.66, z * 0.75)
            color.push(0.55 * c, 0.55 * c, 0.69 * c)
            uv.push(w < 0 ? uvs[0] : uvs[1], 1 - (h ? uvs[2] : uvs[3]))
          }
          idx.push(n0, n0 + 1, n0 + 2, n0, n0 + 2, n0 + 3)
        }
      }
    }
  }
  for (let i = 0; i < 13; i++) {
    const a = TAU * rng(),
      y = rng() * start + 0.2
    branches.pipe(
      [0, y, 0],
      [Math.sin(a) * 0.59, y - 0.15, Math.cos(a) * 0.5],
      0.034,
      0x514539,
      'plain',
      0.012,
      4,
    )
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  tree.add(branches.finish(), new T.Mesh(geo, needles))
  return tree
}

function treeCard(variant: number) {
  const rng = random(74948 + variant * 17954)
  const ever = variant % 3
  return paintSurface(512, 1024, (ctx) => {
    const ground = 1013,
      top = 17
    ctx.beginPath()
    ctx.moveTo(238, 1024)
    ctx.lineTo(255, top)
    ctx.lineTo(272, 1024)
    ctx.fillStyle = '#504539'
    ctx.fill()
    const base = ground - [124, 227, 75][ever]
    for (let k = 0; k < 102; k++) {
      const row = k / 102
      const y = base - (base - top) * row
      const r = (0.97 - Math.pow(row, 1.21)) * [205, 164, 217][ever] + 16
      const length = r * (0.58 + rng() * 0.55)
      const shift = (rng() - 0.5) * 13
      const dir = k % 2 ? -1 : 1
      const dy = length * (0.25 + rng() * 0.47 - 0.63 * row)
      const light = (0.62 + 0.38 * rng()) * (0.62 + 0.38 * row)
      const ink = (shade: number) =>
        'rgb(' + [59, 76, 55].map((c) => Math.round(c * light * shade)).join(',') + ')'
      const X = (t: number) => 256 + shift + t * dir * length
      const H = (t: number) => y + t * dy + Math.sin(t * 2.7) * 11
      ctx.beginPath()
      ctx.moveTo(256, y)
      ctx.quadraticCurveTo(X(0.51), H(0.51), X(1), H(1))
      ctx.lineWidth = 3.4
      ctx.strokeStyle = '#40392f'
      ctx.stroke()
      for (let i = 0; i < 34; i++) {
        const t = rng(),
          x = X(t),
          h = H(t),
          l = length * (0.32 - 0.18 * t) * (0.4 + rng() * 0.67)
        const ex = x + dir * l,
          ey = h + l * (rng() - 0.58 - 0.37 * row)
        ctx.beginPath()
        ctx.moveTo(x, h)
        ctx.lineTo(ex, ey)
        for (let j = 0; j < 20; j++) {
          const a = j / 20,
            ax = x + (ex - x) * a,
            ay = h + (ey - h) * a
          ctx.moveTo(ax, ay)
          ctx.lineTo(ax + dir * (1 + rng() * 9), ay + (rng() - 0.5) * 15)
        }
        ctx.lineWidth = 1.42 + rng() * 1.8
        ctx.strokeStyle = ink(0.78 + rng() * 0.53)
        ctx.stroke()
      }
    }
  })
}

function instanced(mesh: T.Mesh, count: number) {
  const i = new T.InstancedMesh(mesh.geometry, mesh.material, count)
  i.frustumCulled = false
  i.castShadow = true
  i.receiveShadow = true
  i.instanceMatrix.setUsage(T.DynamicDrawUsage)
  return i
}
interface TreeSet {
  near: T.InstancedMesh[]
  far: T.InstancedMesh
  trees: Tree[]
}
function grassGeometry() {
  const g = new T.PlaneGeometry(1, 1)
  g.translate(0, 0.45, 0)
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.198 + uv.getX(i) * 0.304, 0.103 + uv.getY(i) * 0.152)
  const n = g.attributes.normal
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
  return g
}
export class Forest {
  sets: TreeSet[] = []
  grass: T.InstancedMesh
  rocks: T.InstancedMesh
  world: World
  prev = new T.Vector3(10000, 0, 0)
  sparse = false
  prevYaw = 100
  prevAspect = 0
  prevDetail = ''
  grassOrigin = new T.Vector3(1e4, 0, 0)
  grassDetail = ''
  constructor(scene: T.Scene, m: Materials, world: World, software = false) {
    this.world = world
    this.sparse = software
    const frondMat = new T.MeshLambertMaterial({
      map: m.tex.needles,
      alphaMap: m.tex.needlesMask,
      alphaTest: 0.29,
      side: T.DoubleSide,
      vertexColors: true,
    })
    for (let i = 0; i < 3; i++) {
      const tree = spruce(m, i, frondMat)
      const near: T.InstancedMesh[] = []
      tree.updateMatrixWorld(true)
      tree.traverse((obj) => {
        if (!(obj instanceof T.Mesh)) return
        obj.geometry.applyMatrix4(obj.matrixWorld)
        const mesh = instanced(obj, 210)
        near.push(mesh)
        scene.add(mesh)
      })
      const plane = new T.PlaneGeometry(5.5, 10.36)
      plane.translate(0, 5.02, 0)
      const crown = treeCard(i)
      crown.anisotropy = 1
      const far = new T.InstancedMesh(
        plane,
        new T.MeshBasicMaterial({ map: crown, alphaTest: 0.34, side: T.DoubleSide }),
        3600,
      )
      far.renderOrder = 1
      far.frustumCulled = false
      far.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(far)
      this.sets.push({ trees: world.trees.filter((t) => t.variant % 3 === i), near, far })
    }
    const grassMat = new T.MeshLambertMaterial({
      map: m.tex.tuft,
      alphaMap: m.tex.tuftMask,
      alphaTest: 0.37,
      side: T.DoubleSide,
    })
    this.grass = new T.InstancedMesh(grassGeometry(), grassMat, 23000)
    this.grass.renderOrder = 2
    this.grass.receiveShadow = true
    this.grass.frustumCulled = false
    scene.add(this.grass)
    const geo = new T.DodecahedronGeometry(1, 0)
    this.rocks = new T.InstancedMesh(
      geo,
      new T.MeshLambertMaterial({ map: m.tex.plaster }),
      world.rocks.length,
    )
    this.rocks.receiveShadow = this.rocks.castShadow = true
    this.rocks.frustumCulled = false
    this.rocks.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(this.rocks)
  }
  update(camera: T.PerspectiveCamera, far: number, detail: string, day: number) {
    for (const { far } of this.sets) {
      const mat = far.material as T.MeshBasicMaterial
      mat.color.setRGB(0.12 + day * 0.88, 0.18 + day * 0.82, 0.28 + day * 0.72)
    }
    const p = camera.position,
      yaw = -camera.rotation.y
    const optimize = this.sparse && detail !== 'high'
    if (
      this.prev.distanceToSquared(p) < 2.4 ** 2 &&
      detail === this.prevDetail &&
      Math.abs(yaw - this.prevYaw) < 0.32 &&
      this.prevAspect === camera.aspect
    )
      return
    this.prev.copy(p)
    this.prevDetail = detail
    this.prevYaw = yaw
    this.prevAspect = camera.aspect
    const near = detail === 'high' ? 45 : detail === 'medium' ? 32 : 18
    const full = optimize ? (detail === 'low' ? 0 : 7) : near
    // Keep an extra margin for rotation, nearby objects and off-camera shadow casters.
    const facingX = Math.sin(yaw),
      facingZ = -Math.cos(yaw)
    const threshold = Math.cos(Math.atan(Math.tan((Math.PI * 0.5 * 96) / 180) * camera.aspect) + 0.53)
    const margin = optimize ? 9 : 54
    const behind = (x: number, z: number, d2: number) =>
      d2 > margin * margin && x * facingX + z * facingZ < threshold * Math.sqrt(d2)
    let k = 0
    for (const stone of this.world.rocks) {
      const x = stone.x - p.x,
        z = stone.z - p.z,
        d = x * x + z * z
      if (d > far * far || behind(x, z, d)) continue
      position.set(stone.x, stone.y, stone.z)
      scale.set(stone.size, stone.size * 0.73, stone.size * 0.72)
      rotation.setFromEuler(new T.Euler(stone.size * 0.2, stone.x, 0.26))
      this.rocks.setMatrixAt(k, matrix.compose(position, rotation, scale))
      this.rocks.setColorAt(k++, white.setRGB(0.63, 0.7, 0.76))
    }
    this.rocks.count = k
    this.rocks.instanceMatrix.needsUpdate = true
    if (this.rocks.instanceColor) this.rocks.instanceColor.needsUpdate = true
    for (const { far: bill, near, trees } of this.sets) {
      let hi = 0,
        lo = 0
      for (const tree of trees) {
        const dx = tree.x - p.x,
          dz = tree.z - p.z
        const d = dx * dx + dz * dz
        if (d > far * far || behind(dx, dz, d)) continue
        const f = tree.height / 10
        position.set(tree.x, tree.y - 0.12, tree.z)
        scale.setScalar(f)
        const tint = noise(tree.x, tree.z) * 0.5 + 0.72
        if (d < full * full && hi < 210) {
          rotation.setFromAxisAngle(Y, tree.x * 6)
          matrix.compose(position, rotation, scale)
          for (const mesh of near) {
            mesh.setMatrixAt(hi, matrix)
            mesh.setColorAt(hi, white.setScalar(tint))
          }
          hi++
        } else if (lo < 3600) {
          rotation.setFromAxisAngle(Y, Math.atan2(dx, dz))
          bill.setMatrixAt(lo, matrix.compose(position, rotation, scale))
          bill.setColorAt(lo, white.setRGB(tint * 0.78, tint * 0.81, tint * 0.91))
          lo++
        }
      }
      for (const mesh of [...near, bill]) {
        mesh.count = mesh === bill ? lo : hi
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
    }
    if (this.grassOrigin.distanceToSquared(p) < 2.4 ** 2 && this.grassDetail === detail) return
    this.grassOrigin.copy(p)
    this.grassDetail = detail
    this.scatter(
      p,
      optimize ? (detail === 'low' ? 12 : 16) : detail === 'high' ? 39 : detail === 'medium' ? 30 : 19,
      optimize,
    )
  }
  private scatter(p: T.Vector3, range: number, sparse: boolean) {
    const grass = this.grass,
      w = this.world
    let i = 0
    const cell = 5
    for (let u = Math.floor((p.x - range) / cell); u * cell < p.x + range; u++) {
      for (let v = Math.floor((p.z - range) / cell); v * cell < p.z + range; v++) {
        const rng = random(Math.imul(2684369, u) ^ Math.imul(v, 8765691))
        if (Math.hypot(u * cell + 2.5 - p.x, v * cell + 2.5 - p.z) > range) continue
        for (let n = 0; n < (sparse ? 24 : 71); n++) {
          const x = (u + rng()) * cell,
            z = (v + rng()) * cell
          const y = w.ground(x, z),
            f = 0.25 + noise(x * 0.16, z * 0.16) * 0.8,
            size = rng() * 0.7 + 0.4
          const angle = rng() * TAU,
            hue = rng()
          if (
            y < 0.77 ||
            (y < 3.6 && w.nearProp(x, z, 1.22)) ||
            onPier(x, z) ||
            roadDistance(x, z) < 3.45 + hue * 0.83 ||
            w.inside({ x, z }) ||
            i >= 22998
          )
            continue
          position.set(x, y + 0.017, z)
          const height = 0.75 * size * f
          scale.set(size * 1.28, height, 1)
          white.setRGB(0.61 + 0.53 * hue, 0.71 + 0.34 * hue, 0.79 + 0.52 * hue)
          for (let t = 0; t < (sparse ? 1 : 2); t++) {
            rotation.setFromAxisAngle(Y, angle + (t * Math.PI) / 2)
            grass.setMatrixAt(i, matrix.compose(position, rotation, scale))
            grass.setColorAt(i++, white)
          }
        }
      }
    }
    grass.count = i
    grass.instanceMatrix.needsUpdate = true
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true
  }
}
