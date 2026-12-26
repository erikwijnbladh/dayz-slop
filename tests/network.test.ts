import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { WebSocket } from 'ws'
import type { ClientPacket, ServerPacket } from '../src/sim/protocol.ts'
import { PROTOCOL } from '../src/sim/protocol.ts'
import { idle } from '../src/sim/state.ts'
import { distance } from '../src/sim/math.ts'

async function localPort() {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  assert.ok(addr && typeof addr !== 'string')
  const port = addr.port
  server.close()
  await once(server, 'close')
  return port
}

test(
  'online server synchronizes two independent clients and restores a returning survivor',
  { timeout: 18000 },
  async (t) => {
    const port = await localPort()
    const child = spawn(process.execPath, ['server/index.ts', '--dev'], {
      env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', EPHEMERAL: '1', HARDCORE: '0' },
    })
    child.stderr.pipe(process.stderr)
    const sockets: WebSocket[] = []
    t.after(() => {
      for (const socket of sockets) socket.terminate()
      child.kill()
    })
    await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => {
        throw Error('Server did not start')
      }),
    ])
    async function connect(name: string, token?: string) {
      const ws = new WebSocket('ws://127.0.0.1:' + port + '/live')
      sockets.push(ws)
      const send = (packet: ClientPacket) => ws.send(JSON.stringify(packet))
      const messages: ServerPacket[] = []
      ws.on('message', (buf) => messages.push(JSON.parse(buf.toString())))
      async function until<T extends ServerPacket['kind']>(
        kind: T,
        condition: (msg: Extract<ServerPacket, { kind: T }>) => boolean = () => true,
      ) {
        while (true) {
          for (const m of messages.splice(0)) {
            if (m.kind === kind && condition(m as Extract<ServerPacket, { kind: T }>))
              return m as Extract<ServerPacket, { kind: T }>
            if (m.kind === 'error') throw Error(m.text)
          }
          await once(ws, 'message')
        }
      }
      await once(ws, 'open')
      send({ kind: 'join', version: PROTOCOL, name, token, band: 'Blue' })
      const welcome = await until('welcome')
      const first = await until('frame')
      return { ws, send, until, first, token: welcome.token }
    }
    const a = await connect('Anne')
    const b = await connect('Vince')
    const pair = await a.until('frame', (f) => f.view.onlineCount === 2)
    assert.equal(pair.view.others[0].name, 'Vince')
    assert.ok(!('bag' in pair.view.others[0]))
    assert.ok(!JSON.stringify(pair).includes(b.token))
    assert.equal(pair.view.others[0].band, 'Blue')
    b.send({ kind: 'action', command: { type: 'wave' } })
    await a.until('frame', (f) => !!f.view.others[0]?.waving)
    const bpos = b.first.view.player
    b.send({ kind: 'control', seq: 7, control: { ...idle(), forward: 1, sprint: true } })
    const moved = await a.until('frame', (f) => distance(f.view.others[0], bpos) > 0.32)
    assert.ok(moved.view.others[0].moving > 0)
    a.send({ kind: 'action', command: { type: 'chat', message: 'Northbound' } })
    await b.until('frame', (f) =>
      f.events.some((e) => e.kind === 'chat' && e.text === 'Anne · Northbound'),
    )
    a.send({ kind: 'action', command: { type: 'fire' } })
    const shot = await b.until('frame', (f) => f.events.some((e) => e.kind === 'shot'))
    assert.ok(shot.view.others.some((p) => p.id === pair.view.player.id))
    a.ws.close()
    await b.until('frame', (f) => f.view.onlineCount === 1)
    const resumed = await connect('Anne', a.token)
    assert.equal(resumed.first.view.player.id, pair.view.player.id)
    assert.equal(resumed.first.view.player.loaded.rifle, 2)
    const status = await fetch('http://127.0.0.1:' + port + '/status')
    const stats = await status.json()
    assert.equal(stats.players, 2)
    assert.equal(stats.hardcore, false)
  },
)
