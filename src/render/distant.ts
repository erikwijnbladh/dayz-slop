import * as T from 'three'
import { Model } from './geometry.ts'
import type { Materials } from './geometry.ts'
import type { Animal, Survivor } from '../sim/state.ts'
import { clamp } from '../sim/math.ts'

type Kind = 'infected' | 'deer' | 'survivor'

// Distant characters are typically less than 20 pixels tall. Batch their
// silhouettes and vary the leg stride per instance in the vertex shader.
function silhouette(m: Materials, kind: Kind) {
  const body = new Model(m)
  const blue = 0x5c635f,
    dark = 0x363937
  if (kind === 'deer') {
    const brown = 0x866043
    body.ellipse(0, 0.886, 0, 0.26, 0.34, 0.65, brown, 'plain', undefined, true)
    body.pipe([0, 0.86, -0.38], [0, 1.31, -0.71], 0.21, brown, 'plain', 0.105, 5)
    body.box(0, 1.29, -0.8, 0.185, 0.217, 0.34, brown)
    for (const s of [-1, 1]) {
      body.pipe([s * 0.07, 1.32, -0.71], [s * 0.23, 1.62, -0.51], 0.026, 0xb7a586, 'plain', 0.02, 4)
      for (const k of [-1, 1]) body.box(0.13 * s, 0.448, 0.39 * k, 0.083, 0.891, 0.081, 0x684d38)
    }
  } else {
    const infected = kind === 'infected'
    const jacket = infected ? 0x8c8172 : 0x505e46
    const lean = infected ? -0.156 : -0.034
    body.pipe([0, 0.84, 0], [0, 1.43, lean], 0.16, jacket, 'plain', 0.213, 7)
    body.ellipse(
      0,
      1.582,
      lean - 0.032,
      0.139,
      0.176,
      0.141,
      infected ? 0x998473 : dark,
      'plain',
      undefined,
      true,
    )
    body.box(0, 1.696, lean - 0.022, 0.182, 0.093, 0.162, dark)
    if (!infected) {
      body.box(0, 1.23, 0.222, 0.353, 0.579, 0.286, 0x4d553f)
      body.box(0.125, 1.267, -0.69, 0.062, 0.1, 0.79, 0x343233)
    }
    for (const s of [-1, 1]) {
      body.pipe([s * 0.114, 0.928, 0], [s * 0.116, 0.113, 0.054 * s], 0.105, blue, 'plain', 0.071, 5)
      body.box(s * 0.116, 0.08, 0.054 * s - 0.056, 0.144, 0.146, 0.243, dark)
      const elbow = infected ? 0.916 : 1.04
      body.pipe(
        [s * 0.205, 1.355, lean],
        [s * 0.247, elbow, lean - 0.103],
        0.08,
        jacket,
        'plain',
        0.074,
        5,
      )
      body.pipe(
        [s * 0.247, elbow, lean - 0.103],
        [s * 0.18, infected ? 0.759 : 1.25, lean - 0.39],
        0.069,
        jacket,
        'plain',
        0.046,
        5,
      )
    }
  }
  return (body.finish(false).children[0] as T.Mesh).geometry
}
function batch(m: Materials, kind: Kind) {
  const geometry = silhouette(m, kind)
  const material = new T.MeshLambertMaterial({ vertexColors: true })
  const stride = new T.InstancedBufferAttribute(new Float32Array(256), 1).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('stride', stride)
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float stride;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      transformed.z+=sign(position.x)*stride*max(0.,.86-position.y);`,
      )
  }
  const mesh = new T.InstancedMesh(geometry, material, 256)
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  return { mesh, stride }
}
const transform = new T.Object3D()
const tint = new T.Color()
const shade = [0xe9e9cf, 0xa9a199, 0x75b4b1, 0xe29d6e, 0x959b99, 0xb4abab]
export class Distant {
  batches: Record<Kind, ReturnType<typeof batch>>
  constructor(m: Materials, scene: T.Scene) {
    this.batches = {
      infected: batch(m, 'infected'),
      survivor: batch(m, 'survivor'),
      deer: batch(m, 'deer'),
    }
    for (const { mesh } of Object.values(this.batches)) scene.add(mesh)
  }
  begin() {
    for (const { mesh } of Object.values(this.batches)) mesh.count = 0
  }
  add(e: Animal | Survivor, time: number) {
    const animal = 'kind' in e
    const { mesh, stride } = this.batches[animal ? e.kind : 'survivor']
    const index = mesh.count++
    const prone = !animal && e.stance === 'prone'
    const crouch = !animal && e.stance === 'crouch'
    const run = clamp((animal ? e.speed : e.moving) / 4)
    const phase = time * (run * 5.2 + 4.4) + (animal ? e.id : 3)
    transform.position.set(e.x, e.y + (prone ? 0.19 : Math.abs(Math.sin(phase)) * 0.048 * run), e.z)
    transform.rotation.set(prone ? -1.49 : 0, -e.yaw, 0, 'YXZ')
    if (prone) transform.translateY(-0.83)
    transform.scale.set(1, crouch ? 0.73 : 1, 1)
    transform.updateMatrix()
    mesh.setMatrixAt(index, transform.matrix)
    mesh.setColorAt(index, tint.set(animal && e.kind === 'infected' ? shade[e.skin] : 0xffffff))
    stride.setX(index, Math.sin(phase) * Math.sqrt(run) * 0.61)
  }
  finish() {
    for (const { mesh, stride } of Object.values(this.batches)) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
      stride.needsUpdate = true
    }
  }
}
