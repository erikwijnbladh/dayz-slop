import type { World } from '../sim/world.ts'
import { relay } from '../sim/world.ts'
import { pier } from '../sim/harbour.ts'
import type { Point } from '../sim/math.ts'
import { clamp, distance, random, noise } from '../sim/math.ts'
import { EXTENT, places, roads, SIDE } from '../sim/terrain.ts'
import { climate, RELAY_RADIUS } from '../sim/state.ts'
import type { View } from '../sim/state.ts'
import { objective } from '../sim/interact.ts'
import { $, button, icon } from './icons.ts'
import { frame } from './menu.ts'

function drawTerrain(world: World) {
  const sheet = document.createElement('canvas'),
    s = 1536
  sheet.width = sheet.height = s
  const c = sheet.getContext('2d', { alpha: false })!
  const n = world.terrain.heights
  const img = c.createImageData(s, s)
  const rng = random(27393)
  for (let z = 0; z < s; z++)
    for (let x = 0; x < s; x++) {
      const idx = Math.floor(z / 2) * SIDE + Math.floor(x / 2),
        i = (z * s + x) * 4
      const h = n[idx],
        hx = n[idx + 1],
        hz = n[idx + SIDE]
      const slope = clamp((hx - h + hz - h) * 31, -48, 42)
      const v = noise(x / 27, z / 27) * 9 + rng() * 12
      const line =
        h > 0 && (Math.floor(h / 8) !== Math.floor(hx / 8) || Math.floor(h / 8) !== Math.floor(hz / 8))
      const color = h > 0 ? [179, 177, 142] : [76, 105, 107]
      for (let k = 0; k < 3; k++) {
        img.data[i + k] = color[k] + v + (h > 0 ? slope + h * 0.34 - (line ? 37 : 0) : h * 1.1)
      }
      img.data[i + 3] = 255
    }
  c.putImageData(img, 0, 0)
  c.translate(EXTENT, EXTENT)
  for (const t of world.trees) {
    c.fillStyle = '#3253314a'
    c.beginPath()
    c.arc(t.x, t.z, t.height * 0.382, 0, Math.PI * 2)
    c.fill()
  }
  for (const path of roads) {
    for (const [w, color] of [
      [6, '#645844'],
      [3.4, '#e1cea0'],
    ] as const) {
      c.beginPath()
      for (const p of path) c.lineTo(p.x, p.z)
      c.lineWidth = w
      c.lineJoin = c.lineCap = 'round'
      c.strokeStyle = color
      c.stroke()
    }
  }
  c.fillStyle = '#867959'
  for (const d of pier) c.fillRect(d.x - d.width / 2, d.z - d.depth / 2, d.width, d.depth)
  c.fillStyle = '#4b4336'
  for (const b of world.houses) c.fillRect(b.x - b.width / 2, b.z - b.depth / 2, b.width, b.depth)
  c.strokeStyle = '#182a244d'
  c.lineWidth = 1.5
  c.font = '500 22px "IBM Plex Mono",monospace'
  for (let i = 0; i < 8; i++) {
    const x = i * 192 - EXTENT
    c.beginPath()
    c.moveTo(x, -EXTENT)
    c.lineTo(x, EXTENT)
    c.moveTo(-EXTENT, x)
    c.lineTo(EXTENT, x)
    c.stroke()
    c.fillStyle = '#e3debfba'
    c.fillText(String.fromCharCode(i + 65), x + 88, -EXTENT + 33)
    c.fillText(String(i + 1), -EXTENT + 18, x + 106)
  }
  return sheet
}
export function gridRef(p: Point) {
  const x = clamp(Math.floor((p.x + EXTENT) / 192), 0, 7)
  const z = clamp(Math.floor((p.z + EXTENT) / 192), 0, 7)
  return String.fromCharCode(x + 65) + (z + 1)
}
export class FieldMap {
  world: World
  paper?: HTMLCanvasElement
  waypoint?: Point
  zoom = 1
  center: Point = { x: 0, z: 0 }
  cached = ''
  lastMission = ''
  drag?: { x: number; z: number; start: Point; moved: boolean }
  constructor(w: World) {
    this.world = w
  }
  private goals(view: View) {
    const drop = view.caches.find((c) => c.model === 'airdrop')
    return [
      {
        name: 'Havn Pier',
        label: 'Battery · Port warehouse',
        p: this.world.crates.find((c) => c.kind === 'cell')!,
      },
      {
        name: 'Fort Kald',
        label: 'Tuning coil · East barracks',
        p: this.world.crates.find((c) => c.kind === 'coil')!,
      },
      drop
        ? { name: 'Relief supplies', label: 'Skarn · Drop zone', p: drop }
        : {
            name: 'Skarn Relay',
            label: view.signal.online
              ? 'Transmitter online'
              : view.signal.end
                ? 'Defend the transmitter'
                : 'Repair the transmitter',
            p: relay,
          },
    ]
  }
  private mission(view: View) {
    const goals = this.goals(view),
      done = [
        view.signal.cell || view.player.bag.cell,
        view.signal.coil || view.player.bag.coil,
        view.signal.online,
      ]
    return goals
      .map(
        (goal, i) =>
          `<button data-action="pin-${i}" class="pin-goal ${done[i] ? 'done' : ''}">${icon(goal.name === 'Relief supplies' ? 'Package' : done[i] ? 'Check' : 'MapPin')}<span>${goal.name}<small>${goal.label}</small></span><b>${gridRef(goal.p)}</b></button>`,
      )
      .join('')
  }
  open(view: View) {
    this.cached = ''
    frame(
      'Island map',
      'Map',
      `<div class="map-grid">
      <div id="map-box"><canvas id="chart" width="1200" height="1200" aria-label="Island map. Select a location for a waypoint."></canvas>
        <div class="zoom-tools">
          ${button('zoom-in', '', 'Plus', 'icon-button')}${button('zoom-out', '', 'Minus', 'icon-button')}${button('locate', '', 'LocateFixed', 'icon-button')}
        </div>
      </div>
      <section class="log">
        <h4>Radio log · Optional</h4>
        <h3>The last relay</h3>
        <p id="objective">${objective(view)}</p>
        <div id="mission"></div>
        <p class="note">Select a location on the map or in the log to set a waypoint. Drag to pan when zoomed in.</p>
        <div id="map-info"></div>
        <div class="actions">${button('clear-pin', 'Clear pin', 'X')}${button('back', 'Back', 'ArrowLeft', 'primary')}</div>
      </section>
      </div>`,
      'map',
    )
    const canvas = $<HTMLCanvasElement>('#chart')
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId)
      this.drag = { x: e.clientX, z: e.clientY, start: { ...this.center }, moved: false }
    }
    canvas.onpointermove = (e) => {
      if (!this.drag) return
      const { x, z, start } = this.drag,
        dx = e.clientX - x,
        dz = e.clientY - z
      if (Math.hypot(dx, dz) > 5) this.drag.moved = true
      if (!this.drag.moved) return
      const units = (EXTENT * 2) / (canvas.getBoundingClientRect().width * this.zoom)
      this.center = { x: start.x - dx * units, z: start.z - dz * units }
      this.bound()
      this.draw(view)
    }
    canvas.onpointerup = (e) => {
      if (this.drag && !this.drag.moved) {
        const rect = canvas.getBoundingClientRect()
        const units = (EXTENT * 2) / (rect.width * this.zoom)
        this.waypoint = {
          x: this.center.x + (e.clientX - rect.left - rect.width * 0.5) * units,
          z: this.center.z + (e.clientY - rect.top - rect.height * 0.5) * units,
        }
        this.draw(view)
      }
      this.drag = undefined
    }
    canvas.onpointercancel = () => (this.drag = undefined)
    canvas.onwheel = (e) => {
      e.preventDefault()
      this.scale(view, e.deltaY < 0 ? 1.33 : 0.75)
    }
    this.draw(view)
  }
  scale(view: View, n: number) {
    this.zoom = clamp(this.zoom * n, 1, 5)
    this.bound()
    this.draw(view)
  }
  private bound() {
    const limit = EXTENT * (1 - 1 / this.zoom)
    this.center.x = clamp(this.center.x, -limit, limit)
    this.center.z = clamp(this.center.z, -limit, limit)
  }
  select(view: View, action: string) {
    if (action === 'zoom-in') this.scale(view, 1.5)
    else if (action === 'zoom-out') this.scale(view, 1 / 1.5)
    else if (action === 'locate') {
      this.center = { x: view.player.x, z: view.player.z }
      this.zoom = 2.2
    } else if (action === 'clear-pin') this.waypoint = undefined
    else if (action.startsWith('pin-')) {
      const p = this.goals(view)[Number(action.slice(4))].p
      this.waypoint = { x: p.x, z: p.z }
      if (this.zoom > 1) this.center = { ...this.waypoint }
    }
    this.bound()
    this.draw(view)
  }
  draw(view: View) {
    const p = view.player,
      x = p.x,
      z = p.z,
      sky = climate(view.time)
    const sig = JSON.stringify([
      x,
      z,
      p.yaw,
      this.center,
      this.zoom,
      this.waypoint,
      sky.clock,
      view.signal.cell,
      view.signal.coil,
      !!p.bag.coil,
      !!p.bag.cell,
      objective(view),
    ])
    if (this.cached === sig) return
    this.cached = sig
    const canvas = $<HTMLCanvasElement>('#chart')
    if (!canvas) return
    const ctx = canvas.getContext('2d')!,
      s = canvas.width,
      scale = (s / EXTENT / 2) * this.zoom
    if (!this.paper) this.paper = drawTerrain(this.world)
    const X = (x: number) => s / 2 + (x - this.center.x) * scale,
      Z = (z: number) => s / 2 + (z - this.center.z) * scale
    ctx.drawImage(this.paper, X(-EXTENT), Z(-EXTENT), s * this.zoom, s * this.zoom)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    for (const place of places) {
      ctx.font = '700 32px "Barlow Condensed",sans-serif'
      const x = X(place.x),
        y = Z(place.z) - (place.z > 400 ? 37 : 34)
      ctx.lineWidth = 6
      ctx.strokeStyle = '#e1d8b7'
      ctx.fillStyle = '#272e27'
      ctx.strokeText(place.name.toUpperCase(), x, y)
      ctx.fillText(place.name.toUpperCase(), x, y)
    }
    const mission = this.mission(view)
    if (this.lastMission !== mission || !$('#mission').childElementCount) {
      $('#mission').innerHTML = mission
      this.lastMission = mission
    }
    const drop = view.caches.find((c) => c.model === 'airdrop')
    if (drop || view.signal.end) {
      const target = drop ?? relay
      ctx.save()
      ctx.beginPath()
      ctx.arc(X(target.x), Z(target.z), drop ? 17 : RELAY_RADIUS * scale, 0, Math.PI * 2)
      ctx.fillStyle = '#ff731f38'
      ctx.strokeStyle = '#a43718'
      ctx.setLineDash([6, 5])
      ctx.lineWidth = 3
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
    const wp = this.waypoint
    if (wp) {
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(X(x), Z(z))
      ctx.lineTo(X(wp.x), Z(wp.z))
      ctx.setLineDash([12, 8])
      ctx.strokeStyle = '#783719'
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.restore()
      ctx.beginPath()
      ctx.arc(X(wp.x), Z(wp.z), 14, 0, Math.PI * 2)
      ctx.strokeStyle = '#401b0c'
      ctx.lineWidth = 4
      ctx.fillStyle = '#ff762f'
      ctx.fill()
      ctx.stroke()
    }
    ctx.save()
    ctx.translate(X(x), Z(z))
    ctx.rotate(p.yaw)
    ctx.beginPath()
    ctx.moveTo(0, -29)
    ctx.lineTo(16, 16)
    ctx.lineTo(0, 8)
    ctx.lineTo(-16, 16)
    ctx.closePath()
    ctx.fillStyle = '#f8f3d9'
    ctx.strokeStyle = '#142524'
    ctx.lineWidth = 5
    ctx.fill()
    ctx.stroke()
    ctx.restore()
    ctx.fillStyle = '#152a25'
    ctx.fillRect(29, 1142, 192 * scale, 5)
    ctx.font = '500 20px "IBM Plex Mono",monospace'
    ctx.fillText('192 m', 29 + 96 * scale, 1120)
    $('#map-info').innerHTML = `<span>${icon('Navigation')} Your position <b>${gridRef(p)}</b></span>
      <span>${icon('Clock')} Day ${sky.day} <b>${sky.clock}</b></span>
      ${wp ? `<span>${icon('MapPin')} Waypoint ${gridRef(wp)} <b>${Math.round(distance(p, wp))} m</b></span>` : ''}`
    $('#objective').textContent = objective(view)
    $('[data-action="clear-pin"]').toggleAttribute('disabled', !wp)
  }
}
