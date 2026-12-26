import './ui/style.css'
import { $, button, escapeText, toast } from './ui/icons.ts'
import {
  showHome,
  frame,
  networkMenu,
  saveMenu,
  loading,
  settings,
  deathMenu,
  guide,
  pauseMenu,
  utilities,
  display,
  newLife,
} from './ui/menu.ts'
import { defaults, getSave, prefs, savePrefs, write, saveKey } from './client/preferences.ts'
import { FieldAudio } from './client/audio.ts'
import { Input } from './client/input.ts'
import { Inventory } from './ui/inventory.ts'
import { Hud } from './ui/hud.ts'
import { FieldMap } from './ui/map.ts'
import { deltaAngle, clamp } from './sim/math.ts'
import { nearbyLanding } from './sim/coast.ts'
import { findTarget } from './sim/interact.ts'
import { slots } from './sim/items.ts'
import type { Item } from './sim/items.ts'
import { CHAT_RANGE, isArmband, climate } from './sim/state.ts'
import type { Command, SavedWorld } from './sim/state.ts'
import type { ActiveSession } from './client/session.ts'
import { World } from './sim/world.ts'
import type { Renderer } from './render/scene.ts'

type Page =
  | 'menu'
  | 'loading'
  | 'game'
  | 'pause'
  | 'inventory'
  | 'map'
  | 'guide'
  | 'settings'
  | 'death'
  | 'multiplayer'
  | 'saves'
  | 'reset'
  | 'error'
  | 'chat'
const sound = new FieldAudio()
let lastTruckYaw: number | undefined
let page: Page = 'menu',
  previous: Page = 'menu'
let session: ActiveSession | undefined,
  world: World | undefined,
  engine: Renderer | undefined,
  chart: FieldMap | undefined
let lastFrame = performance.now(),
  saveAt = 0,
  frameCount = 0,
  fps = 0,
  lastFps = performance.now()
let firstStorageWarning = true
let nearbyChat = true
let pendingBackup: SavedWorld | undefined
const pack = new Inventory()
const hud = new Hud()
const modal = $('#modal')
const input = new Input(inGame)
const active = () => page === 'game' || page === 'chat' || page === 'inventory' || page === 'map'
const nextPaint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
showHome()

function closeModal() {
  pendingBackup = undefined
  modal.hidden = true
  modal.innerHTML = ''
  $('#chat')?.remove()
}
function overlay(next: Page) {
  session?.voice?.stop()
  if (page === 'game' || page === 'inventory' || page === 'map' || page === 'chat') input.suspend()
  page = next
  modal.className = ''
  sound.refresh(session?.view, !active())
}
function resume() {
  if (!session) return
  closeModal()
  page = 'game'
  input.resume()
  lastFrame = lastFps = performance.now()
  frameCount = 0
  sound.refresh(session.view)
}
function save() {
  if (session && !session.save() && firstStorageWarning) {
    toast(
      session.online
        ? 'Browser storage unavailable. Map notes cannot be saved.'
        : 'Browser storage unavailable. This solo run cannot be saved.',
      'TriangleAlert',
    )
    firstStorageWarning = false
  }
  saveAt = performance.now() + 8000
}
function exit(reason?: string) {
  $('#alerts').replaceChildren()
  if (session) {
    save()
    session.close()
    session = undefined
  }
  input.suspend()
  hud.show(false)
  sound.refresh()
  closeModal()
  page = 'menu'
  showHome()
  if (reason) toast(reason, 'TriangleAlert')
}
function goBack() {
  if (page === 'settings' || page === 'guide') {
    if (previous === 'pause') {
      showPause()
      return
    }
    if (previous === 'inventory' && session) {
      showPack(pack.container ?? undefined)
      return
    }
  }
  if (page === 'death' || page === 'loading') return
  if (session) {
    resume()
    return
  }
  closeModal()
  page = 'menu'
  showHome()
}
function showPause() {
  if (!session) return
  overlay('pause')
  save()
  pauseMenu(session.online, session.voice?.active)
}
function showPack(cache?: number) {
  if (!session) return
  lastInspect = undefined
  overlay('inventory')
  pack.open(session.view, cache)
}
function arrivalHint() {
  if (!session || !prefs.prompts || session.view.player.age >= 2 || session.view.player.hp <= 0) return
  const p = session.view.player
  const shore = nearbyLanding(p)
  if (shore) {
    toast(shore.name + ' · ' + shore.target.name + ' ahead · ' + shore.range + ' m', 'Compass')
    toast(
      prefs.touch
        ? 'Use the hand button to search the bag by the boat'
        : 'Search the bag by the boat with E',
      'Backpack',
    )
  } else {
    toast(
      prefs.touch
        ? 'Use the hand button to search the bag and sedan'
        : 'Search the roadside bag and sedan with E',
      'Backpack',
    )
  }
}
async function launch(mode: 'resume' | 'fresh' | 'hard' | 'online') {
  if (page === 'loading') return
  const coast = (mode === 'hard' || mode === 'fresh') && !!$<HTMLInputElement>('#shore-start')?.checked
  const useVoice = mode === 'online' && !!$<HTMLInputElement>('#join-voice')?.checked
  closeModal()
  page = 'loading'
  $('#alerts').replaceChildren()
  firstStorageWarning = true
  loading(0.015, 'Finding the coast')
  sound.begin()
  await nextPaint()
  try {
    const [{ Online, Solo }, { Renderer }] = await Promise.all([
      import('./client/session.ts'),
      import('./render/scene.ts'),
    ])
    if (!world) {
      loading(0.05, 'Surveying the island')
      await nextPaint()
      world = new World()
    }
    const currentWorld = world
    if (!engine?.ready) {
      const canvas = $<HTMLCanvasElement>('#view')
      engine = new Renderer(canvas, currentWorld, prefs)
      await Promise.all([
        document.fonts.load('700 90px "Barlow Condensed"'),
        document.fonts.load('500 30px "IBM Plex Mono"'),
      ])
      await engine.prepare((v) =>
        loading(
          0.05 + 0.83 * v,
          v < 0.5 ? 'Packing supplies' : v < 0.72 ? 'Mapping the coast' : 'Entering the forest',
        ),
      )
    }
    $('#touch').classList.toggle('multiplayer', mode === 'online')
    loading(
      0.91,
      mode === 'online'
        ? 'Connecting to the coast'
        : mode === 'resume'
          ? 'Returning to the island'
          : coast
            ? 'Approaching shore'
            : 'Entering Brannvik',
    )
    await nextPaint()
    if (mode === 'online') {
      nearbyChat = true
      const online = new Online(
        currentWorld,
        sound,
        (message) => toast(message, 'Mic'),
        $('#voice-status'),
      )
      await online.connect((reason) => exit(reason), useVoice)
      session = online
    } else {
      const data = mode === 'resume' ? getSave() : undefined
      session = new Solo(currentWorld, mode === 'hard', data, coast)
    }
    $('#touch').classList.toggle('has-voice', !!session.voice?.active)
    chart = new FieldMap(currentWorld, session.navigation, save)
    const p = session.view.player
    input.align(p)
    hud.visible = true
    engine.effects.clear()
    engine.hands.reset()
    engine.recoil = engine.step = engine.bob = 0
    engine.aim = 0
    engine.inside = false
    lastTruckYaw = undefined
    engine.height = 1.64
    engine.render(session.view, input.yaw, input.pitch, 0.033)
    loading(1, 'Signal acquired')
    await nextPaint()
    if (!session) return
    $('#home').hidden = true
    lastFrame = lastFps = performance.now()
    frameCount = 0
    hud.show(true)
    resume()
    save()
    arrivalHint()
    requestAnimationFrame(loop)
  } catch (e) {
    console.error(e)
    session?.close()
    session = undefined
    showHome()
    page = 'error'
    const msg = e instanceof Error ? e.message : 'Unable to start the game'
    frame(
      'Unable to start',
      'TriangleAlert',
      `<p>${escapeText(msg)}</p><p>Use a current browser with WebGL 2 and hardware acceleration enabled.</p><div class="actions">${button('back', 'Back', 'ArrowLeft')}</div>`,
      'compact',
    )
  }
}
function handleEvents() {
  if (!session || !engine) return
  for (const e of session.events.splice(0)) {
    if (e.target && e.target !== session.view.player.id) continue
    sound.event(e, session.view)
    hud.message(e, session.view)
    engine.event(e, session.view)
    if (
      e.text &&
      e.kind !== 'chat' &&
      !(e.kind === 'notice' && !e.target && session.view.player.hp <= 0)
    ) {
      toast(
        e.text,
        e.kind === 'pickup'
          ? 'Backpack'
          : e.kind === 'heal'
            ? 'Bandage'
            : e.kind === 'radio'
              ? 'RadioTower'
              : 'Radio',
      )
    }
  }
}
function issue(c: Command) {
  if (!session) return
  session.action(c, input.state())
  handleEvents()
  if (page === 'inventory' && !session.online) pack.render(session.view)
}
function inGame(action: string) {
  if (action === 'silence') {
    session?.voice?.stop()
    return
  }
  if (!session || page !== 'game' || !world) return
  const v = session.view,
    p = v.player
  switch (action) {
    case 'pause':
      showPause()
      break
    case 'inventory':
      showPack()
      break
    case 'map':
      overlay('map')
      chart!.open(v)
      break
    case 'hud':
      hud.visible = !hud.visible
      hud.show(true)
      break
    case 'camera':
      if (p.car >= 0 && engine) {
        engine.inside = !engine.inside
        input.yaw = v.cars[p.car].yaw
        input.pitch = engine.inside ? -0.15 : -0.12
        break
      }
      prefs.third = !prefs.third
      savePrefs()
      break
    case 'interact': {
      const target = findTarget(world, v)
      if (!target) {
        toast('Move closer to interact', 'Hand')
        return
      }
      if (target.key.startsWith('cache:')) showPack(Number(target.key.slice(6)))
      else issue({ type: 'interact', target: target.key })
      break
    }
    case 'wave':
    case 'fire':
    case 'jump':
    case 'light':
    case 'bandage':
    case 'reload':
      issue({ type: action })
      break
    case 'next':
    case 'prev': {
      const available = slots.filter((k) => k === 'hands' || p.bag[k])
      const i = available.indexOf(p.gun)
      issue({
        type: 'equip',
        weapon: available[(i + (action === 'next' ? 1 : -1) + available.length) % available.length],
      })
      break
    }
    case 'talk':
      if (session.voice?.active) void session.voice.start()
      else if (session.online) toast('Use the pause menu to enable nearby voice', 'Mic')
      break
    case 'chat': {
      if (!session.online) return
      overlay('chat')
      const chat = document.createElement('form')
      chat.id = 'chat'
      chat.innerHTML =
        '<button type="button" id="channel" title="Change audience" aria-label="Change chat audience"></button><input aria-label="Chat message" maxlength="120" enterkeyhint="send" autocomplete="off"><button type="button" aria-label="Close chat" data-action="back">×</button>'
      $('#game').append(chat)
      const text = $<HTMLInputElement>('#chat input')
      const channel = $<HTMLButtonElement>('#channel')
      const showAudience = () => {
        channel.textContent = nearbyChat ? 'Nearby' : 'Radio'
        channel.classList.toggle('radio', !nearbyChat)
        channel.setAttribute(
          'aria-label',
          nearbyChat ? 'Nearby chat. Switch to radio' : 'Radio chat. Switch to nearby',
        )
        text.placeholder = nearbyChat ? 'Within ' + CHAT_RANGE + ' m…' : 'Everyone on the island…'
        text.focus()
      }
      showAudience()
      channel.onclick = () => {
        nearbyChat = !nearbyChat
        showAudience()
      }
      chat.onsubmit = (e) => {
        e.preventDefault()
        if (text.value.trim()) issue({ type: 'chat', message: text.value, nearby: nearbyChat })
        resume()
      }
      break
    }
    default:
      if (action.startsWith('Digit')) {
        const weapon = slots[Number(action.slice(-1)) - 1]
        if (weapon === 'hands' || p.bag[weapon]) issue({ type: 'equip', weapon })
        else toast('Nothing in slot ' + action.slice(-1), 'Backpack')
      }
  }
}
function loop(now: number) {
  if (!session || !engine || !world || !chart) return
  const dt = Math.max(0.001, Math.min(0.2, (now - lastFrame) / 1000))
  lastFrame = now
  const run = page === 'game' || session.online
  const prev = session.view.player
  if (run) session.step(input.state(), dt)
  const v = session.view,
    p = v.player
  if (prev.hp <= 0 && p.hp > 0 && page === 'death') {
    input.align(p)
    hud.visible = true
    hud.show(true)
    resume()
    arrivalHint()
  }
  if (p.car >= 0) {
    const yaw = v.cars[p.car].yaw
    if (lastTruckYaw === undefined) {
      input.yaw = yaw
      input.stance = 'stand'
      input.pitch = engine.inside ? -0.15 : -0.12
    } else {
      const range = engine.inside ? 1.6 : Math.PI
      input.yaw = yaw + clamp(deltaAngle(lastTruckYaw, input.yaw), -range, range)
      input.pitch = clamp(input.pitch, engine.inside ? -0.78 : -0.98, engine.inside ? 0.46 : 0.12)
    }
    lastTruckYaw = yaw
  } else if (lastTruckYaw !== undefined) {
    input.yaw = lastTruckYaw
    input.pitch = -0.12
    lastTruckYaw = undefined
  }
  input.sensitivityScale = p.car < 0 && p.bag.scope && p.gun === 'rifle' && input.aiming ? 0.36 : 1
  if (p.hp <= 0 && page !== 'death') {
    closeModal()
    overlay('death')
    session.voice?.silence()
    hud.show(false)
    deathMenu(v)
    save()
    engine.render(v, input.yaw, input.pitch, 0.03)
  }
  handleEvents()
  if (run && page !== 'death') {
    engine.render(v, input.yaw, input.pitch, dt)
    frameCount++
    if (now - lastFps >= 680) {
      fps = Math.round((frameCount * 1000) / (now - lastFps))
      frameCount = 0
      lastFps = now
      sound.refresh(v, page !== 'game')
    }
    const target = findTarget(world, v)
    hud.update(
      v,
      target,
      input.yaw,
      chart.waypoint,
      session.online,
      fps,
      input.unlocked,
      !!session.voice?.active,
    )
    sound.step(v, world)
    if (page === 'inventory') pack.render(v)
    else if (page === 'map') chart.draw(v)
  }
  if (now > saveAt) save()
  requestAnimationFrame(loop)
}
let lastInspect: { item: Item; source: string; at: number } | undefined
function packAction(name: string, target: HTMLElement) {
  if (!session) return
  const item = pack.selected
  if (name === 'inspect') {
    const next = target.dataset.key as Item
    const source = target.dataset.source === 'cache' ? 'cache' : 'pack'
    const at = performance.now()
    const double =
      lastInspect &&
      lastInspect.item === next &&
      lastInspect.source === source &&
      at - lastInspect.at < 440
    lastInspect = double ? undefined : { item: next, source, at }
    pack.source = source
    pack.selected = next
    const stash = session.view.caches.some((c) => c.id === pack.container && c.model === 'stash')
    if (double) packAction(source === 'cache' ? 'take' : stash ? 'store' : 'use', target)
    else pack.render(session.view)
  } else if (name === 'make-fire') issue({ type: 'startFire' })
  else if (name === 'make-rod') issue({ type: 'buildRod' })
  else if (name === 'make-stash') issue({ type: 'buildStash' })
  else if (name === 'dismantle' && pack.container !== null)
    issue({ type: 'dismantle', id: pack.container })
  else if (name === 'make-cloth') issue({ type: 'use', item: 'cloth' })
  else if (name === 'make-meat')
    issue({ type: 'use', item: session.view.player.bag.raw ? 'raw' : 'catch' })
  else if (item) {
    if (name === 'use') {
      issue({ type: 'use', item })
      if (item === 'rod') resume()
    } else if ((name === 'store' || name === 'store-all') && pack.container !== null)
      issue({ type: 'store', id: pack.container, item, all: name === 'store-all' })
    else if (name === 'drop' || name === 'drop-all')
      issue({ type: 'drop', item, all: name === 'drop-all' })
    else if (
      pack.container !== null &&
      (name === 'take' || name === 'take-all' || name === 'take-one')
    ) {
      issue({
        type: 'take',
        id: pack.container,
        item: name === 'take-all' ? undefined : item,
        one: name === 'take-one',
      })
    }
  }
}
function downloadSolo() {
  const data = getSave()
  if (!data) return
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'Greyhaven-Day-' + climate(data.time).day + '-' + Math.floor(data.time) + '.json'
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

function openSaves() {
  page = 'saves'
  pendingBackup = undefined
  saveMenu()
  const picker = $<HTMLInputElement>('#backup-file')
  const status = $('#save-status')
  picker.onchange = async () => {
    const file = picker.files?.[0]
    if (!file) return
    picker.value = ''
    const pick = $<HTMLButtonElement>('[data-action="import"]')
    pick.disabled = true
    status.textContent = 'Checking file…'
    try {
      const { MAX_BACKUP_BYTES, readBackup } = await import('./client/backup.ts')
      if (file.size > MAX_BACKUP_BYTES) {
        status.textContent = 'Choose a Greyhaven solo save up to 2 MB.'
        return
      }
      const source = await file.text()
      // The player may have closed this panel or even started a new game.
      if (!picker.isConnected) return
      world ??= new World()
      const result = readBackup(source, world)
      if (!result) {
        status.textContent = 'Incompatible solo save. Your current progress is unchanged.'
        return
      }
      pendingBackup = result
      saveMenu(result)
    } catch {
      status.textContent = 'Could not open this file. Your current progress is unchanged.'
    } finally {
      pick.disabled = false
    }
  }
}

async function full() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (document.documentElement.requestFullscreen)
      await document.documentElement.requestFullscreen()
    else toast('Fullscreen unavailable in this browser')
  } catch {
    toast('Fullscreen is blocked by this browser', 'TriangleAlert')
  }
}
document.addEventListener('fullscreenchange', utilities)
document.addEventListener('click', (e) => {
  if (!(e.target instanceof Element)) return
  if (e.target === modal && page !== 'death') {
    goBack()
    return
  }
  const target = e.target.closest<HTMLElement>('button[data-action]')
  if (!target || target.hasAttribute('disabled')) return
  const action = target.dataset.action!
  sound.begin()
  sound.click(0.13, 0.74)
  switch (action) {
    case 'back':
      goBack()
      break
    case 'solo':
      void launch(getSave() ? 'resume' : 'fresh')
      break
    case 'restart':
    case 'hard':
      void launch(action === 'hard' ? 'hard' : 'fresh')
      break
    case 'new':
      page = 'reset'
      newLife()
      break
    case 'saves':
    case 'cancel-import':
      if (!session) openSaves()
      break
    case 'export':
      if (page === 'saves') downloadSolo()
      break
    case 'import':
      if (page === 'saves') $('#backup-file')?.click()
      break
    case 'confirm-import':
      if (page !== 'saves' || !pendingBackup) return
      if (write(saveKey, pendingBackup)) {
        goBack()
        toast('Solo world restored', 'Save')
      } else {
        $('#save-status').textContent =
          'Browser storage unavailable. Your current progress is unchanged.'
      }
      break
    case 'online':
      page = 'multiplayer'
      networkMenu()
      break
    case 'join': {
      const name = $<HTMLInputElement>('#callsign')
        .value.trim()
        .replace(/[^\p{L}\p{N} _.-]/gu, '')
      prefs.name = name.slice(0, 20) || 'Survivor'
      const band = $<HTMLInputElement>('#armbands input:checked')?.value
      prefs.band = isArmband(band) ? band : 'Olive'
      savePrefs()
      void launch('online')
      break
    }
    case 'mute':
      prefs.muted = !prefs.muted
      savePrefs()
      sound.refresh(session?.view)
      utilities()
      break
    case 'full':
      void full()
      break
    case 'settings':
      previous = page
      overlay('settings')
      settings()
      break
    case 'reset':
      Object.assign(prefs, defaults, { name: prefs.name, touch: prefs.touch })
      savePrefs()
      sound.refresh(session?.view)
      utilities()
      settings()
      break
    case 'guide':
      previous = page
      overlay('guide')
      guide()
      break
    case 'exit':
      exit()
      break
    case 'resume':
      resume()
      break
    case 'respawn': {
      issue({ type: 'respawn' })
      hud.visible = true
      hud.show(true)
      if (session && !session.online) {
        input.align(session.view.player)
        resume()
        arrivalHint()
      }
      break
    }
    default:
      if (page === 'inventory') packAction(action, target)
      else if (page === 'map' && session) chart?.select(session.view, action)
  }
})
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement
  if (el.id === 'session-voice' && el instanceof HTMLInputElement && session?.voice) {
    session.setVoice(el.checked)
    el.checked = session.voice.active
    $('#touch').classList.toggle('has-voice', el.checked)
    return
  }
  const prop = el.dataset.pref
  if (!prop || !Object.hasOwn(defaults, prop)) return
  let value: unknown = el.value
  if (el instanceof HTMLInputElement) {
    if (el.type === 'checkbox') value = el.checked
    if (el.type === 'range') {
      value = Number(el.value)
      el.nextElementSibling!.textContent = display(prop, Number(value))
    }
  }
  Object.assign(prefs, { [prop]: value })
  savePrefs()
  sound.refresh(session?.view, !!session)
  utilities()
})
document.addEventListener(
  'keydown',
  (e) => {
    if (e.repeat || page === 'game' || page === 'loading' || page === 'menu') return
    if (
      e.key === 'Escape' ||
      (page === 'pause' && e.code === 'KeyP') ||
      (page === 'inventory' && ['Tab', 'KeyI', 'KeyE'].includes(e.code)) ||
      (page === 'map' && e.code === 'KeyM' && !(e.target instanceof HTMLInputElement))
    ) {
      e.preventDefault()
      e.stopImmediatePropagation()
      goBack()
    } else if (page === 'inventory' && e.code === 'KeyT') packAction('take-all', modal)
    else if (page === 'inventory' && e.code === 'KeyB') issue({ type: 'bandage' })
    else if (page === 'multiplayer' && e.key === 'Enter' && document.activeElement?.id === 'callsign')
      $('[data-action="join"]').click()
  },
  true,
)
window.addEventListener('blur', () => {
  session?.voice?.stop()
  if (page === 'game') {
    input.clear()
    showPause()
  }
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && session) {
    session.voice?.stop()
    save()
    if (page === 'game') showPause()
  }
})
window.addEventListener('pagehide', () => {
  session?.voice?.stop()
  if (session) save()
})
