import { chromium } from 'playwright'
import { existsSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { nearbyLanding } from '../src/sim/coast.ts'
import { SAVE_VERSION } from '../src/sim/state.ts'
const path = 'portable/Greyhaven.html'
assert.ok(existsSync(path), 'Run npm run standalone to create the offline build.')
const executablePath =
  process.env.CHROMIUM_PATH ||
  (existsSync(chromium.executablePath())
    ? undefined
    : ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync))
const browser = await chromium.launch({
  executablePath,
  args: [
    '--disable-dev-shm-usage',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--ignore-gpu-blocklist',
  ],
})
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1176, height: 672 } })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(-300))
  })
  // A test origin allows the same storage checks on managed browsers that
  // disallow file navigation. Only the single document is served from memory.
  const url =
    process.env.TEST_FILE_URL === '1' ? pathToFileURL(path).href : 'http://127.0.0.1:3019/Greyhaven.html'
  if (url.startsWith('http:'))
    await page.route(url, (r) => r.fulfill({ path, contentType: 'text/html; charset=utf-8' }))
  page.on('request', (req) => {
    if (!req.url().startsWith('data:') && !req.url().startsWith('blob:') && req.url() !== url)
      errors.push('External resource ' + req.url().slice(0, 200))
  })
  const click = (name) =>
    page
      .locator('[data-action="' + name + '"]:visible')
      .first()
      .click()
  const wait = (selector) => page.locator(selector).first().waitFor({ state: 'visible' })
  const hit = (key) => page.keyboard.press(key)
  const shot = (label) =>
    page.screenshot({ path: '.test-results/offline-' + label + '.jpg', type: 'jpeg', quality: 90 })
  const save = () =>
    page.evaluate((k) => JSON.parse(localStorage.getItem('greyhaven.solo.v' + k)), SAVE_VERSION)
  mkdirSync('.test-results', { recursive: true })
  await page.goto(url)
  await wait('#front nav')
  await page.evaluate(async () => {
    await document.fonts.ready
    const bg = getComputedStyle(document.querySelector('#splash')).backgroundImage
    if (!bg.includes('data:image/png')) throw Error('Missing cover art')
    const img = new Image()
    img.src = bg.slice(5, -2)
    await img.decode()
  })
  await shot('menu')
  assert.equal(await page.locator('[data-action="online"]').count(), 0)
  assert.equal(await page.locator('#third-party-notices').count(), 1)
  await click('settings')
  await page.locator('[data-pref="quality"]').selectOption('low')
  await click('back')
  await click('solo')
  await wait('#weapon .gun-name')
  await shot('spawn')
  await hit('f')
  await page.waitForFunction(() => document.querySelector('#condition').textContent.includes('Light on'))
  await hit('p')
  await click('exit')
  const first = await save()
  assert.ok(first.players[0].light)
  await click('saves')
  const downloaded = page.waitForEvent('download')
  await click('export')
  const file = await downloaded
  await page.evaluate((k) => localStorage.removeItem('greyhaven.solo.v' + k), SAVE_VERSION)
  await page.reload()
  await wait('#front nav')
  await click('saves')
  await page.locator('#backup-file').setInputFiles(await file.path())
  await wait('[data-action="confirm-import"]')
  await click('confirm-import')
  assert.deepEqual(await save(), first)
  await page.reload()
  await wait('#front nav')
  assert.match(await page.locator('[data-action="solo"]').textContent(), /Continue/)
  await click('solo')
  await wait('#weapon .gun-name')
  await page.waitForFunction(() => document.querySelector('#condition').textContent.includes('Light on'))
  await hit('p')
  await click('exit')
  await click('new')
  await page.locator('#shore-start').check()
  await click('hard')
  await wait('#weapon .gun-name')
  const newLife = (await save()).players[0]
  assert.equal(newLife.gun, 'hands')
  assert.deepEqual(newLife.bag, { bandage: 1 })
  assert.ok(nearbyLanding(newLife))
  assert.deepEqual(errors, [])
  console.log(
    'Offline launch, graphics, save, backup, restore, reload, hardcore and file isolation passed',
  )
} finally {
  await browser.close()
}
