// Run the real microphone worklet with generated test audio. The browser
// receives no microphone permission and no real capture device is touched.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { PROTOCOL } from '../src/sim/protocol.ts'
import { SPEAKER_BYTES, VOICE_BYTES } from '../src/sim/voice.ts'
const executablePath =
  process.env.CHROMIUM_PATH ||
  (existsSync(chromium.executablePath())
    ? undefined
    : ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync))
const server = spawn(process.execPath, ['server/index.ts'], {
  env: { ...process.env, PORT: '0', HOST: '127.0.0.1', EPHEMERAL: '1' },
})
server.stderr.pipe(process.stderr)
let browser, peer, page
const errors = []
const shot = (name) => page.screenshot({ path: '.test-results/voice-' + name + '.jpg', quality: 92 })
mkdirSync('.test-results', { recursive: true })
try {
  const line = await Promise.race([
    once(server.stdout, 'data').then(([data]) => data.toString()),
    once(server, 'exit').then(() => {
      throw Error('Run npm run build first')
    }),
  ])
  const url = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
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
  page = await browser.newPage({ viewport: { width: 1280, height: 720 }, hasTouch: true })
  page.setDefaultTimeout(36000)
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addInitScript(() => {
    window.inputTracks = []
    window.waitPermission = false
    window.denyPermission = false
    window.voiceBuffers = 0
    // Supply a synthetic streamed test signal in place of getUserMedia.
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        if (window.denyPermission) throw new DOMException('Denied', 'NotAllowedError')
        const ctx = new AudioContext(),
          oscillator = ctx.createOscillator(),
          amp = ctx.createGain(),
          sink = ctx.createMediaStreamDestination()
        amp.gain.value = 0.1
        oscillator.frequency.value = 290
        oscillator.connect(amp).connect(sink)
        oscillator.start()
        const track = sink.stream.getAudioTracks()[0]
        window.inputTracks.push(track)
        if (window.waitPermission)
          await new Promise((resolve) => {
            window.allow = resolve
          })
        return sink.stream
      },
    })
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.sampleRate === 16000 && this.buffer?.length === 640) window.voiceBuffers++
      return start.apply(this, args)
    }
    localStorage.setItem('greyhaven.preferences', JSON.stringify({ quality: 'low', touch: false }))
  })
  const click = (name) =>
    page
      .locator('[data-action="' + name + '"]:visible')
      .first()
      .click()
  const key = (name) => page.keyboard.press(name)
  const status = (value) =>
    page.waitForFunction((t) => document.querySelector('#voice-status').textContent.includes(t), value)
  const tracks = () => page.evaluate(() => window.inputTracks.map((t) => t.readyState))
  const allStopped = () =>
    page.waitForFunction(() => window.inputTracks.every((t) => t.readyState === 'ended'))
  const join = async () => {
    await click('online')
    await page.waitForSelector('#server-stat .connected')
    assert.ok(!(await page.locator('#join-voice').isChecked()))
    await page.locator('#callsign').fill('Nora')
    await page.locator('#join-voice').check()
    await shot('menu')
    await click('join')
    await page.waitForSelector('#weapon .gun-name')
    await page.waitForFunction(() => document.querySelector('#online').textContent.includes('Talk'))
  }
  await page.goto(url)
  await join()
  peer = new WebSocket(url.replace('http', 'ws') + '/live')
  await once(peer, 'open')
  const frames = []
  let speaker = ''
  peer.on('message', (buf, binary) => {
    if (binary) return frames.push(buf)
    const f = JSON.parse(buf.toString())
    if (f.kind === 'frame') speaker = f.view.others.find((p) => p.name === 'Nora')?.id || ''
  })
  peer.send(JSON.stringify({ kind: 'join', version: PROTOCOL, voice: true, name: 'June' }))
  await page.waitForFunction(() => document.querySelector('#online').textContent.includes('2'))
  assert.deepEqual(await tracks(), [])
  await page.keyboard.down('q')
  await status('Mic live')
  await shot('live')
  for (let n = 0; n < 40 && frames.length < 4; n++) await delay(60)
  await page.keyboard.up('q')
  await allStopped()
  assert.ok(frames.length >= 4)
  assert.ok(
    frames.every(
      (b) =>
        b.byteLength === SPEAKER_BYTES + VOICE_BYTES &&
        b.subarray(0, SPEAKER_BYTES).toString() === speaker,
    ),
  )
  assert.ok(frames.some((b) => b.subarray(SPEAKER_BYTES).some((x) => x > 0)))
  console.log('Passed opt-in, live capture, sample framing, identity, release and microphone shutdown')
  // Play a few captured test frames back from the other survivor.
  const interval = setInterval(() => peer.send(frames[frames.length - 1].subarray(SPEAKER_BYTES)), 55)
  try {
    await status('June')
    await page.waitForFunction(() => window.voiceBuffers > 1)
    await shot('received')
  } finally {
    clearInterval(interval)
  }
  await page.evaluate(() => (window.waitPermission = true))
  await page.keyboard.down('q')
  await page.waitForFunction(() => typeof window.allow === 'function')
  await page.keyboard.up('q')
  const sent = frames.length
  await page.evaluate(() => {
    window.allow()
    window.waitPermission = false
  })
  await allStopped()
  await delay(240)
  assert.equal(frames.length, sent)
  await page.evaluate(() => (window.denyPermission = true))
  await key('q')
  await page.waitForFunction(() =>
    document.querySelector('#alerts').textContent.includes('Microphone unavailable'),
  )
  await page.evaluate(() => (window.denyPermission = false))
  assert.equal(frames.length, sent)
  console.log('Passed incoming audio playback, late permission cancellation and permission denial')
  await page.keyboard.down('q')
  await status('Mic live')
  await key('p')
  await allStopped()
  await page.keyboard.up('q')
  await page.locator('#session-voice').uncheck()
  await click('resume')
  const count = (await tracks()).length
  await key('q')
  await page.waitForFunction(() =>
    document.querySelector('#alerts').textContent.includes('enable nearby voice'),
  )
  assert.equal((await tracks()).length, count)
  await key('p')
  await page.locator('#session-voice').check()
  await click('resume')
  await page.keyboard.down('q')
  await status('Mic live')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await allStopped()
  await page.keyboard.up('q')
  await click('settings')
  await page.locator('label:has([data-pref="touch"])').click()
  await page.getByText('Done', { exact: true }).click()
  await page.setViewportSize({ width: 844, height: 390 })
  await click('resume')
  const mic = page.locator('[data-pad="talk"]')
  await mic.waitFor({ state: 'visible' })
  const touch = await page.context().newCDPSession(page)
  const { x, y, width, height } = await mic.boundingBox()
  const touchPoints = [{ x: x + width / 2, y: y + height / 2 }]
  for (const type of ['touchEnd', 'touchCancel']) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
    await status('Mic live')
    if (type === 'touchEnd') await shot('touch')
    await touch.send('Input.dispatchTouchEvent', { type, touchPoints: [] })
    await allStopped()
  }
  console.log('Passed touchscreen push-to-talk, finger release and cancelled touch')
  await page.locator('[data-pad="pause"]').tap()
  await click('exit')
  await click('online')
  assert.ok(!(await page.locator('#join-voice').isChecked()))
  assert.deepEqual(errors, [])
  console.log('Passed pause, disabling voice, losing focus and clearing consent between sessions')
} catch (error) {
  if (page && !page.isClosed()) {
    await shot('failure').catch(() => {})
    console.error(await page.evaluate(() => document.body.innerText.slice(-700)).catch(() => ''), errors)
  }
  throw error
} finally {
  peer?.terminate()
  await browser?.close()
  server.kill()
}
