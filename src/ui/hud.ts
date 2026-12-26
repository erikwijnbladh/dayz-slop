import { $, icon, escapeText, key } from './icons.ts'
import { itemIcon, meters } from './inventory.ts'
import { climate, hhmm, RELAY_RADIUS, RELAY_SECONDS, FLIGHT_SECONDS } from '../sim/state.ts'
import type { View, Message } from '../sim/state.ts'
import { guns, isGun, weaponName } from '../sim/items.ts'
import { contextualHint } from '../sim/interact.ts'
import type { Interaction } from '../sim/interact.ts'
import type { Point } from '../sim/math.ts'
import { bearing, clamp, deltaAngle, distance, random, TAU } from '../sim/math.ts'
import { localDistrict } from '../sim/terrain.ts'
import { nearbyLanding } from '../sim/coast.ts'
import { prefs } from '../client/preferences.ts'
import { relay } from '../sim/world.ts'

function compass() {
  let nodes = ''
  for (let i = -12; i <= 84; i++) {
    const a = (i * 5 + 360) % 360,
      letter = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][a / 45]
    const cls = letter ? 'cardinal' + (a === 0 ? ' north' : '') : a % 15 === 0 ? 'digit' : ''
    nodes +=
      '<span class="' +
      cls +
      '" style="left:' +
      i * 25 +
      'px">' +
      (letter ?? (a % 15 === 0 ? a : '')) +
      '</span>'
  }
  return nodes
}
export class Hud {
  visible = true
  hitTime = 0
  hurtTime = 0
  hurtAngle = 0
  prevSignature: Record<string, string> = {}
  drops: number[][] = []
  scope = false
  constructor() {
    $('#hud').innerHTML = `
    <div id="heading"><div id="bearing"></div><div id="compass"><div id="tape">${compass()}</div></div><i></i><span id="pin"></span></div>
    <div id="location"></div>
    <div id="transmission" hidden><div id="transmission-status"></div><i></i></div>
    <div id="fps"></div>
    <div id="online"></div>
    <div id="radio-chat"></div>
    <div id="reticle"><i></i><i></i><i></i><i></i><b></b></div>
    <div id="hit"></div>
    <div id="hurt"></div>
    <div id="interact"></div>
    <div id="instruction"></div>
    <div id="vitals">
      <div id="condition"></div>
      <div id="health">${meters.map(([k, label, glyph]) => `<div class="vital" data-vital="${k}" title="${label}">${icon(glyph)}<b></b><span><i></i></span></div>`).join('')}</div>
      <div id="stamina"><b></b></div>
    </div>
    <div id="controls"></div>
    <div id="weapon"></div>`
    const rng = random(6573)
    for (let i = 0; i < 320; i++)
      this.drops.push([rng(), rng(), rng() * 0.64 + 0.56, rng() * 0.27 + 0.15])
  }
  show(visible: boolean) {
    $('#effects').hidden = !visible
    $('#hud').hidden = !visible || !this.visible
    if (!visible) {
      $('#radio-chat').innerHTML = ''
      this.hurtTime = 0
      this.hitTime = 0
    }
  }
  set(id: string, html: string) {
    if (this.prevSignature[id] !== html) {
      this.prevSignature[id] = html
      $('#' + id).innerHTML = html
    }
  }
  message(e: Message, v: View) {
    if (e.kind === 'kill' || e.kind === 'hit') {
      this.hitTime = performance.now() + 240
      $('#hit').className = e.kind === 'kill' ? 'red' : ''
    }
    if (e.kind === 'hurt') {
      this.hurtTime = performance.now() + 670
      this.hurtAngle = bearing(v.player, e)
    }
    if (e.kind === 'chat') {
      const channel = $('#radio-chat')
      const msg = document.createElement('p')
      const label = document.createElement('b')
      label.className = e.nearby ? 'local' : 'radio'
      label.textContent = e.nearby ? 'Nearby' : 'Radio'
      msg.append(label, document.createTextNode(e.text ?? ''))
      channel.append(msg)
      if (channel.childElementCount > 4) channel.firstElementChild!.remove()
      setTimeout(() => msg.remove(), 10000)
    }
  }
  private transmission(v: View) {
    const target = $('#transmission')
    const drop = v.signal.online ? v.caches.find((c) => c.lands && c.lands > v.time) : undefined
    const end = v.signal.end || drop?.lands
    target.hidden = !end
    if (!end) return
    const remaining = Math.max(0, end - v.time)
    const range = Math.floor(distance(v.player, drop ?? relay))
    const out = !drop && (range >= RELAY_RADIUS || v.player.car >= 0)
    const action = drop
      ? 'Supply drop'
      : out
        ? 'Radio active'
        : range >= RELAY_RADIUS - 8
          ? 'Stay close'
          : 'Defend relay'
    target.classList.toggle('warn', !drop && !out && range >= RELAY_RADIUS - 8)
    this.set(
      'transmission-status',
      icon(drop ? 'Package' : 'RadioTower') +
        '<span>' +
        action +
        '</span><b>' +
        range +
        ' m</b><strong>00:' +
        hhmm(Math.ceil(remaining)) +
        '</strong>',
    )
    target.querySelector('i')!.style.transform =
      'scaleX(' + clamp(1 - remaining / (drop ? FLIGHT_SECONDS : RELAY_SECONDS)) + ')'
  }
  private rain(time: number, rain: number) {
    const c = $<HTMLCanvasElement>('#rain')
    if (rain < 0.08) {
      if (!c.hidden) c.hidden = true
      return
    }
    if (c.hidden) c.hidden = false
    const ctx = c.getContext('2d')!
    const scale = Math.min(
      1,
      Math.sqrt((prefs.quality === 'high' ? 1100000 : 410000) / (innerWidth * innerHeight)),
    )
    const w = Math.round(innerWidth * scale),
      h = Math.round(innerHeight * scale)
    if (w !== c.width || h !== c.height) {
      c.width = w
      c.height = h
    }
    ctx.clearRect(0, 0, w, h)
    ctx.strokeStyle = '#e2ebec'
    ctx.lineWidth = Math.max(0.66, scale)
    for (let i = 0; i < this.drops.length * rain; i++) {
      const [u, v, s, t] = this.drops[i]
      const x = ((u + time * 0.071 * s) % 1) * w,
        y = ((v + time * 1.52 * s) % 1) * h
      ctx.globalAlpha = t * rain * 0.57
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + s * 1.46 * scale, y + 17 * s * scale)
      ctx.stroke()
    }
  }
  update(
    view: View,
    interact: Interaction | null,
    yaw: number,
    waypoint: Point | undefined,
    online: boolean,
    fps: number,
    freeLook: boolean,
    voice: boolean,
  ) {
    const p = view.player,
      weather = climate(view.time),
      now = performance.now()
    const gun = p.gun,
      driving = p.car >= 0
    const rider = driving && view.cars[p.car].passenger === p.id
    const canAttack = !driving && !p.swimming && !p.cast
    if (prefs.touch) {
      $('.reload-tap').hidden = !canAttack || !isGun(gun)
      $('.fire-hold').hidden = !canAttack
    }
    const scope = !!p.bag.scope && gun === 'rifle' && p.aim && !driving
    $('#optic').hidden = !scope
    $('#injury').style.opacity = String(
      Math.max(clamp((46 - p.hp) * 0.016), clamp((this.hurtTime - now) / 660) * 0.95),
    )
    $('#vignette').style.opacity = String(0.8 + 0.2 * (1 - weather.light))
    this.rain(view.time, p.indoors || !prefs.motion ? 0 : weather.rain)
    if (!this.visible || p.hp <= 0) return
    $('#hud').classList.toggle('is-touch', prefs.touch)
    $('#hud').classList.toggle('fishing', !!p.cast)
    $('#hud').classList.toggle('bite', !!p.cast && p.cast.bite <= view.time)
    this.transmission(view)
    const where = nearbyLanding(p) ?? localDistrict(p.x, p.z)
    this.set(
      'location',
      `<div>${icon('MapPin')}${where?.name ?? (p.swimming ? 'Open sea' : 'Wilderness')}</div>
      <span>Day ${hhmm(weather.day)} <i> / </i> ${weather.clock} <i> / </i> ${weather.air}°C</span>`,
    )
    const deg = ((((yaw % TAU) + TAU) % TAU) * 360) / TAU
    $('#tape').style.transform = 'translateX(' + -deg * 5 + 'px)'
    this.set('bearing', String(Math.round(deg) % 360).padStart(3, '0') + '°')
    const pin = $('#pin')
    pin.hidden = !waypoint
    if (waypoint) {
      const diff = deltaAngle(yaw, bearing(p, waypoint))
      const x = clamp(
        (diff * 900) / Math.PI,
        -Math.min(190, innerWidth * 0.22),
        Math.min(190, innerWidth * 0.22),
      )
      pin.style.left = 'calc(50% + ' + x + 'px)'
      this.set('pin', icon('MapPin') + ' ' + Math.round(distance(p, waypoint)) + ' m')
    }
    this.set('fps', prefs.showFps ? fps + ' FPS' : '')
    this.set(
      'online',
      online && !prefs.touch
        ? icon('Users') +
            ' ' +
            view.onlineCount +
            ' &nbsp; ' +
            key('Enter') +
            ' Chat' +
            (voice ? ' &nbsp; ' + key('Q') + ' Talk' : '')
        : '',
    )
    $('#reticle').hidden =
      !!p.cast || driving || scope || !prefs.reticle || (p.aim && isGun(gun)) || p.swimming
    $('#reticle').style.setProperty('--spread', 6 + Math.min(p.moving, 7) * 1.2 + p.attack * 14 + 'px')
    $('#hit').hidden = this.hitTime < now
    $('#hurt').hidden = this.hurtTime < now
    $('#hurt').style.transform =
      'translate(-50%, -50%) rotate(' + deltaAngle(yaw, this.hurtAngle) + 'rad)'
    this.set(
      'interact',
      interact && !driving
        ? `<div>${prefs.touch ? icon('Hand') : key('E')}<span>${interact.action}<b>${escapeText(interact.label)}</b></span></div>`
        : '',
    )
    const hint = contextualHint(view)
    this.set(
      'condition',
      hint
        ? icon('TriangleAlert') + hint
        : p.stance !== 'stand'
          ? icon('PersonStanding') + ' ' + p.stance
          : p.light
            ? icon('Flashlight') + (driving ? ' Headlights on' : ' Light on')
            : '',
    )
    for (const [name] of meters) {
      const root = $('[data-vital="' + name + '"]')
      const ceil = Math.ceil(p[name])
      if (root.dataset.value === String(ceil)) continue
      root.dataset.value = String(ceil)
      root.classList.toggle('critical', ceil < 25)
      root.querySelector('b')!.textContent = String(ceil)
      root.querySelector('i')!.style.width = ceil + '%'
    }
    $('#stamina b').style.width = p.stamina + '%'
    $('#stamina').className = p.exhausted ? 'tired' : ''
    if (p.cast) {
      this.set('weapon', '<div class="gun-name">' + icon('Fish') + ' Shore fishing</div>')
    } else if (driving) {
      const car = view.cars[p.car]
      this.set(
        'weapon',
        (prefs.prompts && Math.abs(car.speed) <= 4
          ? `<div class="exit-car">${prefs.touch ? icon('Hand') : key('E')} Exit vehicle</div>`
          : '') +
          `<div class="ammo">${Math.round(Math.abs(car.speed) * 3.6)} <span>km/h</span></div><div class="gun-name">${icon('Fuel')} ${Math.round(car.fuel)}% · ${rider ? 'Passenger' : 'Utility truck'}</div>`,
      )
    } else {
      const payload = isGun(gun)
        ? `<div class="ammo ${!p.loaded[gun] ? 'empty' : ''}">${hhmm(p.loaded[gun])}<span>/ ${hhmm(p.bag[guns[gun].ammo] ?? 0)}</span></div>`
        : ''
      const reload =
        p.reloading && isGun(gun)
          ? `<div class="reloading">Reloading · ${p.reloading.toFixed(1)} s</div>`
          : ''
      this.set(
        'weapon',
        reload +
          payload +
          `<div class="gun-name">${gun === 'hands' ? icon('Hand') : itemIcon(gun)} ${weaponName(gun)}</div>`,
      )
    }
    const attack = isGun(gun) ? 'fire' : gun === 'hands' ? 'punch' : 'strike'
    this.set(
      'instruction',
      !prefs.touch && freeLook && prefs.prompts
        ? `<span>Drag to look${canAttack ? ' · Click to ' + attack : ''}</span>`
        : '',
    )
    const hintKey =
      p.bleed && (p.bag.bandage || p.bag.medkit)
        ? key('B') + ' Bandage'
        : p.swimming
          ? key('V') + ' Camera'
          : isGun(gun)
            ? key('R') + ' Reload'
            : key('LMB') + (gun === 'hands' ? ' Punch' : ' Strike')
    this.set(
      'controls',
      !prefs.prompts || prefs.touch || p.aim || !!p.cast
        ? ''
        : rider
          ? `<span>Passenger seat</span><span>${key('V')} Camera</span>`
          : driving
            ? `<span>${key('W S')} Drive</span><span>${key('A D')} Steer</span><span>${key('V')} Camera</span><span>${key('F')} Lights</span>`
            : `<span>${key('Tab')} Pack</span><span>${key('M')} Map</span><span>${hintKey}</span><span>${key('Esc')} Menu</span>`,
    )
  }
}
