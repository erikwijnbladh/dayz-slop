// Run against the same production server a player will use. All save data lives
// in temporary browser contexts. Neither a graphics card nor a real game server is required.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { SAVE_VERSION } from '../src/sim/state.ts'
import { PROTOCOL } from '../src/sim/protocol.ts'
import { nearbyLanding } from '../src/sim/coast.ts'
import { Game } from '../src/sim/game.ts'
import { World } from '../src/sim/world.ts'
import { WebSocket } from 'ws'

const executablePath =
  process.env.CHROMIUM_PATH ||
  (existsSync(chromium.executablePath())
    ? undefined
    : ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync))
const storage = 'greyhaven.solo.v' + SAVE_VERSION
const errors = []
const server = spawn(process.execPath, ['server/index.ts'], {
  env: { ...process.env, PORT: '0', HOST: '127.0.0.1', EPHEMERAL: '1', HARDCORE: '1' },
})
server.stderr.pipe(process.stderr)
let browser, peer, page
mkdirSync('.test-results', { recursive: true })
const shot = async (label) => page.screenshot({ path: '.test-results/' + label + '.jpg', quality: 94 })
const text = (selector, value) =>
  page.waitForFunction(
    ([selector, value]) => document.querySelector(selector)?.textContent.includes(value),
    [selector, value],
  )
const visible = (selector) => page.locator(selector).first().waitFor({ state: 'visible' })
const hit = (key) => page.keyboard.press(key)
const click = (key) =>
  page
    .locator('[data-action="' + key + '"]:visible')
    .first()
    .click()
const save = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), storage)
const hud = async () => {
  await visible('#hud')
  await visible('#weapon .gun-name')
}
const menu = async () => {
  await visible('#home h1')
  await page.evaluate(() => document.fonts.ready)
}
const pauseAndExit = async () => {
  await hit('p')
  await click('exit')
  await menu()
}
const noOverflow = async () =>
  assert.deepEqual(
    await page.evaluate(() =>
      Array.from(document.querySelectorAll('#front:not([hidden]), #modal:not([hidden]) .panel-body'))
        .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
        .map((el) => [el.className, el.scrollWidth, el.clientWidth]),
    ),
    [],
  )
const prepare = async (url, options) => {
  page = await browser.newPage(options)
  page.setDefaultTimeout(28000)
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url())
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.goto(url)
  await menu()
}
const approach = async (name) => {
  await page.keyboard.down('w')
  try {
    await text('#interact', name)
  } finally {
    await page.keyboard.up('w')
  }
  await hit('e')
  await text('#modal', name)
  await visible('[data-action="take-all"]')
}
try {
  const log = await Promise.race([
    once(server.stdout, 'data').then(([data]) => data.toString()),
    once(server, 'exit').then(() => {
      throw Error('Build the production client with npm run build first')
    }),
  ])
  const url = log.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
  assert.ok(url)
  browser = await chromium.launch({
    executablePath,
    args: [
      '--disable-dev-shm-usage',
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      '--ignore-gpu-blocklist',
    ],
  })
  await prepare(url, { viewport: { width: 1280, height: 720 } })
  await shot('home')
  await click('new')
  await text('#modal', 'Hardcore')
  await click('back')
  await menu()
  await click('guide')
  await text('.manual', 'Survive the coast')
  await noOverflow()
  await hit('Escape')
  await click('settings')
  await page.locator('[data-pref="quality"]').selectOption('low')
  await click('back')
  await click('mute')
  await click('full')
  await page.waitForFunction(() => document.fullscreenElement)
  await click('full')
  await page.waitForFunction(() => !document.fullscreenElement)
  await click('solo')
  await hud()
  console.log('Passed desktop menus, audio, fullscreen and solo entry')
  await text('#controls', 'Reload')
  await shot('arrival')
  await hit('6')
  await text('#weapon', 'Bare hands')
  await text('#controls', 'Punch')
  assert.doesNotMatch(await page.locator('#controls').textContent(), /Reload/)
  await hit('1')
  await text('#controls', 'Reload')
  await approach('Travel bag')
  await hit('t')
  await text('.loot-list', 'Nothing left')
  await hit('e')
  await approach('Abandoned sedan')
  await text('.loot-list', '.308 cartridges')
  await shot('scavenge')
  await click('take-all')
  await text('.loot-list', 'Nothing left')
  await hit('Tab')
  await hit('r')
  await text('.ammo', '05/ 03')
  await hit('c')
  await text('#condition', 'crouch')
  await hit('z')
  await text('#condition', 'prone')
  await hit('Space')
  await hit('v')
  await hit('4')
  await text('#weapon', 'axe')
  await text('#controls', 'Strike')
  await hit('1')
  await text('#weapon', 'Pioneer')
  await hit('Tab')
  await visible('#pack-stats')
  await noOverflow()
  const water = page.locator('[data-key="water"][data-source="pack"]')
  const count = async () => Number((await water.locator('b').textContent()).slice(1))
  const before = await count()
  await water.dblclick()
  assert.equal(await count(), before - 1)
  const actions = await page.locator('.detail .actions').boundingBox()
  assert.ok(actions && actions.y + actions.height <= page.viewportSize().height - 20)
  assert.equal(await page.locator('#modal .panel-body').evaluate((el) => el.scrollTop), 0)
  await shot('supplies')
  await click('guide')
  await click('back')
  await text('#modal', 'Backpack')
  await hit('Tab')
  await hit('m')
  await visible('#chart')
  await click('pin-0')
  await text('#map-info', 'Waypoint')
  await shot('mission')
  await noOverflow()
  await click('zoom-in')
  await click('locate')
  await click('clear-pin')
  await page.locator('#chart').click({ position: { x: 120, y: 125 } })
  await text('#map-info', 'Waypoint')
  await click('map-notes')
  await page.locator('#mark-name').pressSequentially('My camp')
  await hit('Enter')
  await text('#marks', 'My camp')
  await click('clear-pin')
  await text('#mark-label', 'Save current location')
  await page.locator('#mark-name').fill('Spare ammunition')
  await hit('Enter')
  await text('#marks', 'Spare ammunition')
  await click('mark-0')
  await noOverflow()
  await shot('journal')
  await click('map-radio')
  await text('#mission', 'Skarn')
  await hit('m')
  await visible('#pin')
  await pauseAndExit()
  const solo = await save()
  const first = solo.players[0]
  assert.ok(first.walked >= 7)
  assert.equal(first.bag.axe, 1)
  assert.equal(first.loaded.rifle, 5)
  assert.equal(first.bag.rounds, 3)
  assert.equal(first.bag.water, before - 1)
  assert.equal(first.bag.empty, 1)
  assert.equal(solo.navigation.notes[0].label, 'My camp')
  assert.equal(solo.navigation.notes[1].x, first.x)
  assert.equal(solo.navigation.waypoint.x, solo.navigation.notes[0].x)
  await click('saves')
  await text('#modal', 'This browser')
  await shot('saves')
  const download = page.waitForEvent('download')
  await click('export')
  const file = await download
  assert.match(file.suggestedFilename(), /^Greyhaven-Day-1-\d+\.json$/)
  const path = await file.path()
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), solo)
  const picker = page.locator('#backup-file')
  await picker.setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await text('#save-status', 'Incompatible')
  assert.deepEqual(await save(), solo)
  await picker.setInputFiles(path)
  await text('#modal', 'Replace save')
  await shot('replace')
  await click('cancel-import')
  assert.deepEqual(await save(), solo)
  const temp = new Game(new World(), true, undefined, 111)
  temp.join('solo', 'New arrival')
  await picker.setInputFiles({
    name: 'other.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(temp.save())),
  })
  await text('#modal', 'New arrival')
  assert.deepEqual(await save(), solo)
  await click('confirm-import')
  await menu()
  assert.equal((await save()).hardcore, true)
  await click('saves')
  await picker.setInputFiles(path)
  await text('#modal', 'Replace save')
  await click('confirm-import')
  await menu()
  assert.deepEqual(await save(), solo)
  console.log('Passed solo file download, rejecting bad data, cancellation and restoring a valid save')
  await page.reload()
  await menu()
  await text('[data-action="solo"]', 'Continue')
  await click('solo')
  await hud()
  await text('.ammo', '05/ 03')
  await visible('#pin')
  await hit('m')
  await click('map-notes')
  await text('#marks', 'My camp')
  await click('erase-0')
  await text('#mark-count', '1 / 8')
  await hit('m')
  await page.locator('#pin').waitFor({ state: 'hidden' })
  assert.equal((await save()).navigation.waypoint, undefined)
  await page.mouse.down({ button: 'right' })
  await page.waitForFunction(() => document.querySelector('#reticle').hidden)
  await page.mouse.up({ button: 'right' })
  await page.mouse.click(640, 360)
  await text('.ammo', '04/ 03')
  await pauseAndExit()
  console.log('Passed walking, searching, reloading, stance, double-click, map, save, resume and firing')

  // Build a stash from the pack and move a stack in both directions. Use a
  // serialized fixture to avoid hunting for randomized crafting loot in CI.
  const camper = new Game(new World(), false, undefined, 111)
  const builder = camper.join('solo', 'Scout')
  Object.assign(builder.bag, { wood: 3, cloth: 1, water: 3 })
  builder.pitch = -0.56
  builder.age = 100
  await page.evaluate(([k, g]) => localStorage.setItem(k, JSON.stringify(g)), [storage, camper.save()])
  await click('solo')
  await hud()
  await hit('Tab')
  await click('make-stash')
  await hit('Tab')
  await text('#interact', 'Wooden stash')
  await shot('stash-ground')
  await hit('e')
  await text('#modal', 'Wooden stash')
  await page.locator('[data-key="water"][data-source="pack"]').click()
  await click('store-all')
  await visible('.loot-list [data-key="water"]')
  await noOverflow()
  await shot('stash')
  await hit('t')
  await text('.loot-list', 'Nothing left')
  await click('dismantle')
  await text('#modal', 'Inventory')
  await hit('Tab')
  await pauseAndExit()
  assert.equal((await save()).players[0].bag.water, 3)
  console.log('Passed stash placement, storage, retrieval and dismantling')

  // Start on the edge of the pier, build with real ingredients and wait
  // for the original game clock. Verify a cooked catch survives quitting.
  const coast = new Game(new World(), false, undefined, 852)
  const fisher = coast.join('solo', 'Scout')
  Object.assign(fisher, coast.world.at({ x: 267, z: 300 }), { yaw: Math.PI / 2, pitch: -0.22, age: 40 })
  Object.assign(fisher.bag, { wood: 1, cloth: 1 })
  coast.fires.push({ ...coast.world.at({ x: 264.83, z: 300 }), id: coast.nextId++, expires: 270 })
  await page.evaluate(([k, g]) => localStorage.setItem(k, JSON.stringify(g)), [storage, coast.save()])
  await click('solo')
  await hud()
  await hit('Tab')
  await click('make-rod')
  await visible('[data-key="rod"]')
  await hit('Tab')
  await text('#interact', 'Cast line')
  await hit('e')
  await text('#weapon', 'Shore fishing')
  await text('#interact', 'Watch the float')
  await shot('fishing')
  await text('#interact', 'Fish on the line')
  await hit('e')
  await text('#alerts', 'Mackerel caught')
  await hit('Tab')
  await click('make-meat')
  await visible('[data-key="fish"]')
  await hit('Tab')
  await pauseAndExit()
  assert.equal((await save()).players[0].bag.fish, 1)
  console.log('Passed rod crafting, waiting, reeling and cooking at the pier')

  // Use the ordinary boarding flow, change to the cab camera, turn on the
  // headlights, drive, stop and leave the truck at night.
  const motorist = new Game(new World(), false, undefined, 321)
  const driver = motorist.join('solo', 'Scout')
  const truck = motorist.cars[0]
  Object.assign(truck, motorist.world.at({ x: 0, z: 512 }))
  Object.assign(driver, motorist.world.at({ x: -2, z: 512 }), { yaw: Math.PI / 2, age: 120 })
  motorist.time = 1817
  await page.evaluate(([k, g]) => localStorage.setItem(k, JSON.stringify(g)), [storage, motorist.save()])
  await click('solo')
  await hud()
  await text('#interact', 'Drive')
  await hit('e')
  await text('#weapon', 'km/h')
  await hit('v')
  await hit('f')
  await text('#condition', 'Headlights on')
  assert.ok(!(await page.locator('#alerts').innerText()).includes('Dismantled'))
  assert.equal(await page.locator('#interact').innerText(), '')
  await visible('#weapon .exit-car')
  await shot('truck-cab')
  await page.keyboard.down('w')
  try {
    await page.waitForFunction(() => parseInt(document.querySelector('#weapon .ammo').textContent) > 15)
  } finally {
    await page.keyboard.up('w')
  }
  await hit('v')
  await page.waitForFunction(() => parseInt(document.querySelector('#weapon .ammo').textContent) === 0)
  await shot('truck-road')
  await hit('e')
  await text('#weapon', 'Pioneer')
  await pauseAndExit()
  const driven = await save()
  assert.equal(driven.players[0].car, -1)
  assert.equal(driven.players[0].light, false)
  assert.ok(driven.cars[0].z < truck.z - 1)
  assert.ok(driven.cars[0].fuel < truck.fuel)
  console.log('Passed night driving, cab and chase cameras, headlights, braking and exiting')

  // Place a real serialized solo survivor at the point of death to exercise both
  // death screen routes, including closing the tab before respawning.
  const game = new Game(new World(), true, undefined, 555)
  const dying = game.join('solo', 'Scout')
  dying.blood = 0.03
  dying.bleed = 2
  dying.safe = 0
  await page.evaluate(
    ([key, data]) => localStorage.setItem(key, JSON.stringify(data)),
    [storage, game.save()],
  )
  await click('solo')
  await text('.death', 'Blood loss')
  await click('exit')
  await text('[data-action="solo"]', 'Respawn')
  await click('solo')
  await hud()
  await text('#weapon', 'Bare hands')
  const beach = nearbyLanding((await save()).players[0])
  assert.ok(beach)
  await text('#location', beach.name)
  await shot('return-to-coast')
  await approach('Shore bag')
  await hit('t')
  await text('.loot-list', 'Nothing left')
  await hit('e')
  await hit('5')
  await text('#weapon', 'Field knife')
  await pauseAndExit()
  const alive = await save()
  assert.equal(alive.players[0].bag.knife, 1)
  assert.equal(alive.players[0].bag.water, 1)
  assert.equal(alive.players[0].hp, 100)
  assert.ok(alive.hardcore)
  assert.ok(alive.caches.some((c) => c.model === 'corpse'))
  console.log('Passed death, coastal respawn, finding a shore bag and equipping its knife')

  await click('online')
  await text('#server-stat', 'Hardcore')
  await page.locator('#callsign').fill('Nora')
  await page.locator('#armbands input[value=Blue]').check()
  await noOverflow()
  await shot('armband')
  await click('join')
  await hud()
  await text('#online', 'Chat')
  peer = new WebSocket(url.replace('http', 'ws') + '/live')
  await once(peer, 'open')
  let band, waved, weapon, heardNearby
  peer.on('message', (data) => {
    const packet = JSON.parse(data.toString())
    if (packet.kind !== 'frame') return
    if (packet.events.some((e) => e.kind === 'chat' && e.nearby && e.text === 'Nora · On my way'))
      heardNearby = true
    const nora = packet.view.others.find((p) => p.name === 'Nora')
    if (nora) {
      band = nora.band
      weapon = nora.gun
      if (nora.waving) waved = true
    }
  })
  peer.send(JSON.stringify({ kind: 'join', name: 'Liv', version: PROTOCOL }))
  await text('#online', '2')
  await hit('g')
  await text('#alerts', 'Waving')
  await shot('third-wave')
  peer.send(JSON.stringify({ kind: 'action', command: { type: 'chat', message: 'Meet at the pier' } }))
  await text('#radio-chat', 'Liv · Meet at the pier')
  await hit('Enter')
  await text('#channel', 'Nearby')
  await page.locator('#chat input').fill('On my way')
  await hit('Enter')
  await text('#radio-chat', 'Nora · On my way')
  await text('#radio-chat .local', 'Nearby')
  await text('#radio-chat .radio', 'Radio')
  assert.equal(band, 'Blue')
  assert.equal(weapon, 'hands')
  assert.ok(waved)
  await shot('shared')
  assert.ok(heardNearby)
  await hit('m')
  await click('map-notes')
  await text('#mark-count', '0 / 8')
  await page.locator('#mark-name').fill('Meet Liv')
  await hit('Enter')
  await text('#marks', 'Meet Liv')
  await hit('m')
  await pauseAndExit()
  assert.deepEqual(await save(), alive)
  assert.ok(await page.evaluate(() => localStorage.getItem('greyhaven.auth')))
  peer.close()
  await page.close()
  console.log('Passed multiplayer and two-way chat with a second WebSocket client')

  await prepare(url, {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  })
  const tap = (key) => page.locator('[data-pad="' + key + '"]').tap()
  await noOverflow()
  await click('solo')
  await hud()
  await visible('#joystick')
  await shot('mobile')
  await visible('.reload-tap')
  await tap('next')
  await text('#weapon', 'Field knife')
  assert.equal(await page.locator('.reload-tap').isVisible(), false)
  await tap('next')
  await text('#weapon', 'Bare hands')
  assert.equal(await page.locator('.reload-tap').isVisible(), false)
  await tap('next')
  await text('#weapon', 'Pioneer')
  await visible('.reload-tap')
  await tap('inventory')
  await text('#modal', 'Backpack')
  await noOverflow()
  await shot('mobile-pack')
  await click('back')
  await tap('map')
  await visible('#chart')
  await noOverflow()
  await shot('mobile-map')
  await page.locator('[data-action="map-notes"]').tap()
  await page.locator('#mark-name').fill('Water pump')
  await page.locator('#write-note button').tap()
  await text('#marks', 'Water pump')
  await noOverflow()
  await shot('mobile-journal')
  await click('back')
  await page.setViewportSize({ width: 844, height: 390 })
  await tap('aim')
  await tap('fire')
  await text('#weapon', '02/ 00')
  await tap('aim')
  await shot('landscape')
  await tap('pause')
  await click('exit')
  await menu()
  await page.setViewportSize({ width: 390, height: 844 })
  await click('online')
  await text('#server-stat', 'Online')
  await page.locator('#callsign').fill('Gale')
  await page.locator('#armbands input[value=Rust]').tap()
  await noOverflow()
  await shot('mobile-armband')
  await click('join')
  await hud()
  await tap('wave')
  await text('#alerts', 'Waving')
  await tap('chat')
  await text('#channel', 'Nearby')
  await page.locator('#channel').tap()
  await text('#channel', 'Radio')
  await page.locator('#chat input').fill('At the fort')
  await shot('mobile-type')
  await hit('Enter')
  await text('#radio-chat', 'Gale · At the fort')
  await shot('mobile-chat')
  assert.ok(
    await page.evaluate(() => {
      const chat = document.querySelector('#radio-chat').getBoundingClientRect()
      const alerts = document.querySelector('#alerts').getBoundingClientRect()
      return (
        chat.top >= alerts.bottom &&
        chat.bottom < document.querySelector('.move-touch').getBoundingClientRect().top
      )
    }),
  )
  await tap('chat')
  await text('#channel', 'Radio')
  await page.locator('#chat [data-action=back]').tap()
  await page.locator('#chat').waitFor({ state: 'detached' })
  await tap('pause')
  await click('exit')
  await menu()
  assert.deepEqual(errors, [])
  console.log('Passed touch controls and mobile layouts without browser errors')
} catch (e) {
  if (page && !page.isClosed()) {
    await shot('failure').catch(() => {})
    console.error(await page.evaluate(() => document.body.innerText.slice(-750)).catch(() => ''), errors)
  }
  throw e
} finally {
  peer?.terminate()
  await browser?.close()
  server.kill()
}
