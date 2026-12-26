import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { WebSocket } from 'ws'
import { Game } from '../src/sim/game.ts'
import { World } from '../src/sim/world.ts'
import { idle, MAX_PLAYERS } from '../src/sim/state.ts'
import { PROTOCOL } from '../src/sim/protocol.ts'
import { SPEAKER_BYTES, VOICE_BYTES } from '../src/sim/voice.ts'
import type { ServerPacket, ClientPacket } from '../src/sim/protocol.ts'
import { distance } from '../src/sim/math.ts'

type Frame = Extract<ServerPacket, { kind: 'frame' }>
test(
  'a shared coast persists gear and seat changes through a full server restart at capacity',
  { timeout: 35000 },
  async (t) => {
    // Isolate both the saved data and the server's working directory. The test
    // never reads or writes a real survivor or the developer's running coast.
    const cwd = mkdtempSync(join(tmpdir(), 'greyhaven-coast-'))
    const savePath = join(cwd, '.runtime', 'coast.json')
    mkdirSync(join(cwd, '.runtime'))
    mkdirSync(join(cwd, 'dist'))
    writeFileSync(join(cwd, 'dist', 'index.html'), '<!DOCTYPE html><title>Test</title>')
    const world = new World()
    const game = new Game(world, false, undefined, 1234)
    const a = game.join('one', 'Mo'),
      b = game.join('two', 'Alma')
    Object.assign(game.cars[0], world.at({ x: 0, z: 458 }))
    Object.assign(a, world.at({ x: -2.6, z: 458 }), { safe: 150 })
    Object.assign(b, world.at({ x: 2.5, z: 458 }), { safe: 150 })
    Object.assign(a.bag, { wood: 3, cloth: 1 })
    game.mobs = game.mobs.filter((m) => distance(m, a) > 120)
    const sessions = [
      ['player-one', 'one'],
      ['player-two', 'two'],
    ]
    writeFileSync(savePath, JSON.stringify({ game: game.save(), sessions }))
    const sockets: WebSocket[] = []
    const start = async () => {
      const child = spawn(process.execPath, [resolve('server/index.ts')], {
        cwd,
        env: { ...process.env, PORT: '0', HOST: '127.0.0.1', EPHEMERAL: '0', HARDCORE: '1' },
      })
      child.stderr.pipe(process.stderr)
      processes.add(child)
      child.on('exit', () => processes.delete(child))
      const line = await Promise.race([
        once(child.stdout, 'data').then(([buf]) => buf.toString()),
        once(child, 'exit').then(() => {
          throw Error('Server did not start')
        }),
      ])
      const url = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
      assert.ok(url)
      return {
        url,
        async stop() {
          const exit = once(child, 'exit')
          child.kill('SIGTERM')
          await exit
        },
      }
    }
    const processes = new Set<ReturnType<typeof spawn>>()
    t.after(async () => {
      sockets.forEach((s) => s.terminate())
      await Promise.all(
        [...processes].map((child) => {
          const exit = once(child, 'exit')
          child.kill('SIGTERM')
          return exit
        }),
      )
      rmSync(cwd, { recursive: true, force: true })
    })
    let server = await start()
    async function connect(name: string, token?: string) {
      const sock = new WebSocket(server.url.replace('http', 'ws') + '/live', { origin: server.url })
      sockets.push(sock)
      let latest: Frame | undefined, error: string | undefined
      const chat: string[] = []
      const voice: Buffer[] = []
      const send = (packet: ClientPacket) => sock.send(JSON.stringify(packet))
      sock.on('message', (raw, binary) => {
        if (binary) {
          if (Buffer.isBuffer(raw)) voice.push(raw)
          return
        }
        const packet: ServerPacket = JSON.parse(raw.toString())
        if (packet.kind === 'frame') {
          latest = packet
          for (const e of packet.events) if (e.kind === 'chat' && e.text) chat.push(e.text)
        }
        if (packet.kind === 'error') error = packet.text
      })
      await once(sock, 'open')
      send({ kind: 'join', version: PROTOCOL, name, token })
      const frame = async (predicate: (f: Frame) => boolean = () => true) => {
        while (!latest || !predicate(latest)) {
          if (error) throw Error(error)
          await once(sock, 'message')
        }
        return latest
      }
      await frame()
      return { sock, send, frame, chat, voice }
    }
    const driver = await connect('Mo', 'player-one')
    const rider = await connect('Alma', 'player-two')
    driver.send({ kind: 'action', command: { type: 'buildStash' } })
    const built = await driver.frame((f) => f.view.caches.some((c) => c.model === 'stash'))
    const id = built.view.caches.find((c) => c.model === 'stash')!.id
    driver.send({ kind: 'action', command: { type: 'store', id, item: 'water' } })
    await rider.frame((f) => f.view.caches.some((c) => c.id === id && c.bag.water === 1))
    assert.ok(!(await driver.frame((f) => !f.view.player.bag.water)).view.player.bag.water)
    const enter = { kind: 'action', command: { type: 'interact', target: 'truck:0' } } as const
    driver.send(enter)
    await rider.frame((f) => f.view.cars[0].driver === 'one')
    rider.send(enter)
    await driver.frame((f) => f.view.cars[0].passenger === 'two')
    const peers = await Promise.all(
      Array.from({ length: MAX_PLAYERS - 2 }, (_, i) => connect('Guest ' + i)),
    )
    await rider.frame((f) => f.view.onlineCount === MAX_PLAYERS)
    await assert.rejects(connect('Extra'), /Server full/)
    // Mo and Alma are in the same cab. All remaining players are down the coast.
    assert.ok(distance((await peers[0].frame()).view.player, a) > 40)
    driver.send({ kind: 'action', command: { type: 'chat', message: 'Get in', nearby: true } })
    const heard = await rider.frame((f) => f.events.some((e) => e.nearby))
    await peers[0].frame((f) => f.view.time > heard.view.time)
    assert.deepEqual(rider.chat, ['Mo · Get in'])
    assert.deepEqual(peers[0].chat, [])
    rider.send({ kind: 'action', command: { type: 'chat', message: 'Heading north', nearby: false } })
    await peers[0].frame((f) => f.events.some((e) => e.kind === 'chat'))
    assert.deepEqual(peers[0].chat, ['Alma · Heading north'])
    // A microphone frame has no self-chosen source or destination. Send
    // fixed data only, before and after each party has opted in.
    const samples = Buffer.alloc(VOICE_BYTES, 0x23)
    async function flush() {
      const elapsed = (await driver.frame()).view.time
      await rider.frame((f) => f.view.time > elapsed + 0.2)
    }
    rider.send({ kind: 'voice', enabled: true })
    peers[0].send({ kind: 'voice', enabled: true })
    await flush()
    driver.sock.send(samples)
    await flush()
    assert.equal(rider.voice.length, 0)
    driver.send({ kind: 'voice', enabled: true })
    driver.sock.send(samples.subarray(0, 20))
    driver.sock.send(samples)
    await flush()
    assert.equal(rider.voice.length, 1)
    assert.equal(rider.voice[0].subarray(0, SPEAKER_BYTES).toString().replace(/\0+$/, ''), 'one')
    assert.deepEqual(rider.voice[0].subarray(SPEAKER_BYTES), samples)
    assert.equal(driver.voice.length, 0)
    assert.equal(peers[0].voice.length, 0)
    rider.send({ kind: 'voice', enabled: false })
    await flush()
    driver.sock.send(samples)
    await flush()
    assert.equal(rider.voice.length, 1)
    driver.send({ kind: 'control', control: { ...idle(), forward: 1 }, seq: 2 })
    const moving = await rider.frame((f) => f.view.cars[0].speed > 3)
    assert.ok(distance(moving.view.player, moving.view.cars[0]) < 0.6)
    assert.equal(
      (await peers[0].frame((f) => f.view.onlineCount === MAX_PLAYERS)).view.onlineCount,
      MAX_PLAYERS,
    )
    driver.sock.close()
    await rider.frame((f) => f.view.cars[0].driver === 'two' && f.view.cars[0].speed === 0)
    await server.stop()
    const saved = JSON.parse(readFileSync(savePath, 'utf8'))
    assert.equal(saved.game.cars[0].driver, 'two')
    server = await start()
    const back = await connect('Mo', 'player-one')
    const other = await connect('Alma', 'player-two')
    const restored = (await back.frame((f) => f.view.onlineCount === 2)).view
    // The host's preference for new games must not overwrite an existing coast.
    assert.equal(restored.hardcore, false)
    assert.equal(restored.player.id, 'one')
    assert.equal(restored.player.car, -1)
    assert.equal(restored.cars[0].driver, '')
    assert.ok(!restored.cars[0].passenger)
    assert.equal(restored.caches.find((c) => c.id === id)?.bag.water, 1)
    assert.ok(!restored.player.bag.water)
    assert.equal((await other.frame()).view.player.car, -1)
  },
)
