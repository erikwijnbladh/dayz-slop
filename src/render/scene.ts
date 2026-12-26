import * as T from 'three'
import { Materials } from './geometry.ts'
import { Coast } from './land.ts'
import { Effects } from './effects.ts'
import { FirstPerson } from './arms.ts'
import { Actors } from './actors.ts'
import { Fishing } from './fishing.ts'
import { Town } from './town.ts'
import { Forest } from './forest.ts'
import type { World } from '../sim/world.ts'
import type { View, Message, Survivor } from '../sim/state.ts'
import { climate, eyes, eyePosition } from '../sim/state.ts'
import { chaseCamera } from '../sim/aim.ts'
import { mix, dir, dist2, deltaAngle, clamp } from '../sim/math.ts'

export interface RenderConfig {
  quality: 'high' | 'medium' | 'low'
  fov: number
  motion: number
  third: boolean
  showFps: boolean
}
export class Renderer {
  canvas: HTMLCanvasElement
  webgl: T.WebGLRenderer
  scene = new T.Scene()
  effects = new Effects(this.scene)
  camera = new T.PerspectiveCamera(73, 1, 0.045, 950)
  mats = new Materials()
  light = new T.HemisphereLight(0xfff9ed, 0x939183, 1.58)
  sun = new T.DirectionalLight(0xffebc6, 1.86)
  flash = new T.SpotLight(0xffecbd, 81, 35, Math.PI * 0.168, 0.65, 1.62)
  fog = new T.FogExp2(0x9ca5a6, 0.008)
  coast!: Coast
  forest!: Forest
  town!: Town
  fishing!: Fishing
  actors!: Actors
  hands!: FirstPerson
  world: World
  cfg: RenderConfig
  inside = false
  software = false
  ready = false
  aim = 0
  bob = 0
  step = 0
  height = 1.64
  recoil = 0
  width = 0
  heightPx = 0
  lastQuality = ''
  lastShadow = new T.Vector3(-1e4, 0, 0)
  constructor(canvas: HTMLCanvasElement, world: World, config: RenderConfig) {
    this.canvas = canvas
    this.world = world
    this.cfg = config
    this.webgl = new T.WebGLRenderer({
      canvas,
      antialias: config.quality === 'high',
      powerPreference: 'high-performance',
      alpha: false,
    })
    const gl = this.webgl.getContext()
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    this.software =
      !!info &&
      /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(
        gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
      )
    this.webgl.shadowMap.type = T.PCFSoftShadowMap
    this.webgl.shadowMap.autoUpdate = false
    this.webgl.outputColorSpace = T.SRGBColorSpace
    this.scene.background = new T.Color(0x9ca5a6)
    this.scene.fog = this.fog
    this.scene.add(this.light, this.sun, this.sun.target, this.flash, this.flash.target)
    this.sun.castShadow = true
    const cam = this.sun.shadow.camera
    cam.near = 0.5
    cam.far = 185
    cam.left = cam.bottom = -53
    cam.right = cam.top = 53
    cam.updateProjectionMatrix()
    this.sun.shadow.normalBias = 0.053
    this.sun.shadow.bias = -0.00015
    this.sun.shadow.mapSize.set(2048, 2048)
    this.camera.rotation.order = 'YXZ'
    this.resize()
  }
  async prepare(progress: (percent: number) => void) {
    await this.mats.load((v) => progress(v * 0.48))
    if (this.software || this.cfg.quality === 'low') {
      for (const tex of Object.values(this.mats.tex)) tex.anisotropy = 1
    }
    const yieldFrame = async (v: number) => {
      progress(v)
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    }
    await yieldFrame(0.5)
    this.coast = new Coast(this.scene, this.mats, this.world)
    await yieldFrame(0.62)
    this.forest = new Forest(this.scene, this.mats, this.world, this.software)
    await yieldFrame(0.78)
    this.town = new Town(this.scene, this.mats, this.world)
    this.fishing = new Fishing(this.scene, this.mats)
    await yieldFrame(0.92)
    this.hands = new FirstPerson(this.mats)
    this.actors = new Actors(this.scene, this.mats)
    this.ready = true
  }
  resize() {
    const w = window.innerWidth,
      h = window.innerHeight,
      q = this.cfg.quality
    if (this.width === w && this.heightPx === h && this.lastQuality === q) return
    this.width = w
    this.heightPx = h
    this.lastQuality = q
    const limit =
      this.software && q !== 'high' ? Math.sqrt((q === 'low' ? 195000 : 325000) / (w * h)) : Infinity
    const ratio = Math.min(limit, devicePixelRatio, q === 'high' ? 1.5 : q === 'medium' ? 1 : 0.76)
    this.webgl.setPixelRatio(ratio)
    this.webgl.setSize(w, h, false)
    this.webgl.shadowMap.enabled = q === 'high' || (q === 'medium' && !this.software)
    this.webgl.shadowMap.needsUpdate = true
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  event(e: Message, v: View) {
    this.effects.event(e, v, this.cfg.third && !v.player.aim)
    if (e.actor === v.player.id) this.hands.event(e)
    if (e.actor === v.player.id && e.kind === 'shot') this.recoil = e.weapon === 'rifle' ? 0.059 : 0.031
  }
  render(v: View, yaw: number, pitch: number, dt: number) {
    if (!this.ready) return
    this.resize()
    const { cfg, camera: cam, world } = this,
      p = v.player,
      light = climate(v.time)
    const car = p.car >= 0 ? v.cars[p.car] : null
    const cab = !!car && this.inside
    let third = car ? !cab : (cfg.third && !p.aim) || p.hp <= 0 || !!p.waving || !!p.cast
    const lean = this.software && cfg.quality !== 'high'
    const far = cfg.quality === 'low' ? 164 : cfg.quality === 'medium' ? (lean ? 202 : 253) : 325
    this.town.update(v, dt, this.mats, far, cab)
    const f = 1 - Math.exp(-dt * 12)
    this.aim = car ? 0 : mix(this.aim, p.aim ? 1 : 0, 1 - Math.exp(-dt * 17))
    this.recoil *= Math.exp(-dt * 11)
    this.height = mix(this.height, eyes(p), f)
    this.step += Math.min(p.moving, 7) * dt * 2.15
    this.bob = mix(this.bob, Math.min(p.moving / 4.5, 1.25), f)
    const sway = cfg.motion * (1 - this.aim * 0.83)
    const bobY = (Math.sin(this.step * 2) * 0.026 * this.bob + Math.sin(v.time * 2.3) * 0.008) * sway
    let look = pitch + this.recoil + Math.sin(this.step) * 0.002 * this.bob * sway
    cam.position.set(p.x, p.y + this.height + (car ? 0.91 : bobY), p.z)
    if (third) {
      if (car) {
        look = clamp(pitch - 0.108, -1.15, 0.016)
        cam.position.set(car.x, car.y + 2.55, car.z)
      }
      const lens = chaseCamera(world, cam.position, yaw, look, v.open, v.cars, !!car)
      if (lens) cam.position.copy(lens)
      else if (p.hp > 0) third = false
    }
    if (car && cab)
      this.town.cars[car.id].driverView(
        cam,
        car.driver === p.id,
        clamp(deltaAngle(car.yaw, yaw), -1.6, 1.6),
        pitch,
      )
    else cam.rotation.set(look, -yaw, 0, 'YXZ')
    cam.fov = cab
      ? Math.min(cfg.fov + 8, 100)
      : mix(cfg.fov, p.bag.scope && p.gun === 'rifle' ? 18 : cfg.fov * 0.69, this.aim)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    const day = light.light
    this.fog.color.set(0x172734).lerp(new T.Color(0xabb7b5), day)
    this.fog.density = 0.0051 + 0.00206 * light.rain + 0.0014 * (1 - day)
    this.sun.intensity = (1.61 - light.rain * 0.73) * day + 0.17
    this.light.intensity = 0.42 + 1.63 * day
    this.light.color.set(0x748eaf).lerp(new T.Color(0xe6edf2), day)
    if (cam.position.distanceTo(this.lastShadow) > 4.4) {
      this.lastShadow.copy(cam.position)
      this.sun.target.position.copy(cam.position)
      this.sun.position.copy(cam.position).add(new T.Vector3(46, 57, -47))
      this.webgl.shadowMap.needsUpdate = true
    }
    // Prioritize the local beam. When it is off show the closest active light
    // without compiling a different shader for every combination of players.
    const lamp = this.flash
    let source: Survivor | undefined = p.light ? p : undefined
    if (!source) {
      let nearest = 74 ** 2
      for (const other of v.others) {
        if (!other.light || other.hp <= 0) continue
        const d = dist2(p, other)
        if (d < nearest) {
          nearest = d
          source = other
        }
      }
    }
    lamp.visible = !!source
    if (source) {
      const auto = source.car >= 0
      lamp.intensity = auto ? 1230 : 81
      lamp.distance = auto ? 53 : 35
      lamp.angle = Math.PI * (auto ? 0.145 : 0.168)
      if (auto) this.town.cars[source.car].headlights(lamp)
      else {
        const eye = eyePosition(source),
          aim = dir(source === p ? yaw : source.yaw, source === p ? look : source.pitch)
        lamp.position.copy(eye)
        lamp.target.position.copy(eye).add(aim)
      }
    }
    this.coast.update(cam, this.fog, v.time, day, light.rain, far, lean)
    this.forest.update(cam, far, cfg.quality, day)
    this.actors.update(v, third, dt, cam, lean)
    this.fishing.update(v)
    this.effects.update(v, dt, day)
    this.webgl.render(this.scene, this.camera)
    if (!third && !p.swimming && !car && !p.cast)
      this.hands.render(this.webgl, v, this.aim, this.step, this.bob, day, cfg.motion, dt)
    else this.hands.reset()
  }
}
