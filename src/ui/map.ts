import type { World } from '../sim/world.ts'
import { relay } from '../sim/world.ts'
import { pier } from '../sim/harbour.ts'
import type { Point } from '../sim/math.ts'
import { clamp, distance, random, noise } from '../sim/math.ts'
import { EXTENT, places, roads, SIDE } from '../sim/terrain.ts'
import { climate, RELAY_RADIUS } from '../sim/state.ts'
import type { View } from '../sim/state.ts'
import { objective } from '../sim/interact.ts'
import { chartPoint, PIN_LENGTH, PIN_LIMIT } from '../client/navigation.ts'
import type { Navigation } from '../client/navigation.ts'
import { $, button, icon, escapeText } from './icons.ts'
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
  for (const b of world.houses) {
    c.save()
    c.translate(b.x, b.z)
    c.rotate(b.yaw)
    c.fillRect(-b.width / 2, -b.depth / 2, b.width, b.depth)
    c.restore()
  }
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
  navigation: Navigation
  persist: () => void
  private notesTab = false
  private latest!: View
  private lastNotes = ''
  get waypoint() {
    return this.navigation.waypoint
  }
  set waypoint(point: Point | undefined) {
    this.navigation.waypoint = point ? chartPoint(point) : undefined
    this.persist()
  }
  zoom = 1
  center: Point = { x: 0, z: 0 }
  cached = ''
  lastMission = ''
  drag?: { x: number; z: number; start: Point; moved: boolean }
  constructor(w: World, navigation: Navigation, persist: () => void) {
    this.world = w
    this.navigation = navigation
    this.persist = persist
  }
  private showTab(notes: boolean) {
    this.notesTab = notes
    $('#log-entries').hidden = notes
    $('#private-notes').hidden = !notes
    $('[data-action="map-radio"]').setAttribute('aria-pressed', String(!notes))
    $('[data-action="map-notes"]').setAttribute('aria-pressed', String(notes))
  }
  private listNotes() {
    const list = this.navigation.notes
    const sig = JSON.stringify([list, this.waypoint])
    if (this.lastNotes === sig) return
    this.lastNotes = sig
    $('#marks').innerHTML = list
      .map(
        (n, i) => `<div class="mark-row">
        <button data-action="mark-${i}" class="pin-goal ${this.waypoint && distance(n, this.waypoint) < 0.1 ? 'selected' : ''}"><i>${i + 1}</i><span>${escapeText(n.label)}</span><b>${gridRef(n)}</b></button>
        <button data-action="erase-${i}" aria-label="Remove note ${i + 1}" class="icon-button">${icon('Trash2')}</button>
      </div>`,
      )
      .join('')
    const add = $<HTMLButtonElement>('#write-note button')
    add.disabled = list.length >= PIN_LIMIT
    add.textContent = add.disabled ? 'Full' : 'Save'
    $('#mark-label').textContent = this.waypoint
      ? 'Save pin · ' + gridRef(this.waypoint)
      : 'Save current location'
    $('#mark-count').textContent = list.length + ' / ' + PIN_LIMIT
  }
  private saveNote(view: View) {
    const notes = this.navigation.notes
    if (notes.length >= PIN_LIMIT) return
    const field = $<HTMLInputElement>('#mark-name')
    const label = field.value.trim() || 'Camp ' + (notes.length + 1)
    const point = chartPoint(this.waypoint ?? view.player)
    notes.push({ ...point, label })
    field.value = ''
    field.blur()
    this.waypoint = point
    this.draw(view)
    $('#marks').scrollTop = $('#marks').scrollHeight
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
    this.lastNotes = ''
    this.drag = undefined
    frame(
      'Island map',
      'Map',
      `<div class="map-grid">
      <div id="map-box"><canvas id="chart" width="1200" height="1200" aria-label="Island map. Select a location for a waypoint."></canvas>
        <div class="zoom-tools">
          ${(['zoom-in', 'zoom-out', 'locate'] as const).map((cmd, i) => `<button data-action="${cmd}" aria-label="${['Zoom in', 'Zoom out', 'Centre on me'][i]}" class="icon-button">${icon((['Plus', 'Minus', 'LocateFixed'] as const)[i])}</button>`).join('')}
        </div>
      </div>
      <section class="log">
        <div class="chart-tabs">${button('map-radio', 'Radio log', 'Radio')}${button('map-notes', 'My notes', 'Flag')}</div>
        <section id="log-entries">
        <h3>The last relay <small>Optional</small></h3>
        <p id="objective">${objective(view)}</p>
        <div id="mission"></div>
        <p class="note">Select a location on the map or in the log to set a waypoint. Drag to pan when zoomed in.</p>
        </section>
        <section id="private-notes">
          <h3>Map notes <small id="mark-count"></small></h3>
          <p class="note">Select a spot on the map or clear the pin to mark where you stand. Only you can see your notes.</p>
          <form id="write-note">
            <label id="mark-label" for="mark-name"></label>
            <div><input id="mark-name" type="text" placeholder="Camp, water, supplies…" autocomplete="off" maxlength="${PIN_LENGTH}"><button type="submit" class="primary">Save</button></div>
          </form>
          <div id="marks"></div>
        </section>
        <div id="map-info"></div>
        <div class="actions">${button('clear-pin', 'Clear pin', 'X')}${button('back', 'Back', 'ArrowLeft', 'primary')}</div>
      </section>
      </div>`,
      'map',
    )
    this.showTab(this.notesTab)
    $<HTMLFormElement>('#write-note').onsubmit = (e) => {
      e.preventDefault()
      this.saveNote(this.latest)
    }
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
      this.draw(this.latest)
    }
    canvas.onpointerup = (e) => {
      if (this.drag && !this.drag.moved) {
        const rect = canvas.getBoundingClientRect()
        const units = (EXTENT * 2) / (rect.width * this.zoom)
        this.waypoint = {
          x: this.center.x + (e.clientX - rect.left - rect.width * 0.5) * units,
          z: this.center.z + (e.clientY - rect.top - rect.height * 0.5) * units,
        }
        this.draw(this.latest)
      }
      this.drag = undefined
    }
    canvas.onpointercancel = () => (this.drag = undefined)
    canvas.onwheel = (e) => {
      e.preventDefault()
      this.scale(this.latest, e.deltaY < 0 ? 1.33 : 0.75)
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
    if (action === 'map-notes' || action === 'map-radio') {
      this.showTab(action === 'map-notes')
      this.listNotes()
      return
    }
    if (action.startsWith('mark-') || action.startsWith('erase-')) {
      const index = Number(action.split('-')[1])
      const note = this.navigation.notes[index]
      if (!note) return
      if (action.startsWith('mark-')) {
        this.waypoint = note
        if (this.zoom > 1) this.center = chartPoint(note)
      } else {
        this.navigation.notes.splice(index, 1)
        if (this.waypoint && distance(note, this.waypoint) < 0.1) this.waypoint = undefined
        else this.persist()
      }
    } else if (action === 'zoom-in') this.scale(view, 1.5)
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
    this.latest = view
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
      this.navigation.notes,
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
    this.listNotes()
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
    for (const [i, n] of this.navigation.notes.entries()) {
      ctx.save()
      ctx.translate(X(n.x), Z(n.z))
      const selected = wp && distance(n, wp) < 0.1
      // The tip of each flag marks the exact coordinate, keeping the
      // number readable even if the player is at the marked spot.
      const flip = X(n.x) > s - 90 ? -1 : 1
      const up = Z(n.z) < 70 ? 1 : -1
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(26 * flip, 32 * up)
      ctx.strokeStyle = '#202e26'
      ctx.lineWidth = 7
      ctx.stroke()
      ctx.translate(35 * flip, 44 * up)
      ctx.beginPath()
      ctx.arc(0, 0, 23, 0, Math.PI * 2)
      ctx.fillStyle = selected ? '#f5893d' : '#255054'
      ctx.fill()
      ctx.strokeStyle = '#efe5ba'
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.fillStyle = selected ? '#19221c' : '#f2ebd1'
      ctx.font = '700 32px "Barlow Condensed",sans-serif'
      ctx.fillText(String(i + 1), 0, 1)
      ctx.restore()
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
