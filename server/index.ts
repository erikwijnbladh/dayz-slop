import { createServer } from 'node:http'
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { Game } from '../src/sim/game.ts'
import { World } from '../src/sim/world.ts'
import { MAX_PLAYERS, STEP_TIME, idle } from '../src/sim/state.ts'
import type { SavedWorld } from '../src/sim/state.ts'
import { parsePacket, PROTOCOL } from '../src/sim/protocol.ts'
import type { ServerPacket } from '../src/sim/protocol.ts'
import { dist2 } from '../src/sim/math.ts'

const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT ?? 3000)
const host = process.env.HOST || '0.0.0.0'
const root = resolve('dist')
const ephemeral = process.env.EPHEMERAL === '1'
const runtime = resolve('.runtime')
const savePath = resolve(runtime, 'coast.json')
const files: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
}

interface PersistentData {
  game: SavedWorld
  sessions: [string, string][]
}
interface Peer {
  id: string
  ack: number
  lastInput: number
  lastMessage: number
  rate: number
  alive: boolean
}
const peers = new Map<WebSocket, Peer>()
const saved: PersistentData | undefined =
  !ephemeral && existsSync(savePath) ? JSON.parse(readFileSync(savePath, 'utf8')) : undefined
const sessions = new Map<string, string>(saved?.sessions)
const game = new Game(new World(), process.env.HARDCORE === '1', saved?.game)
// A disconnected driver's seat must never remain occupied across a server restart.
for (const id of game.players.keys()) game.leave(id)
function persist() {
  if (ephemeral || !game.players.size) return
  mkdirSync(runtime, { recursive: true, mode: 0o700 })
  const data = JSON.stringify({ game: game.save(), sessions: [...sessions] })
  writeFileSync(savePath + '.new', data, { mode: 0o600 })
  renameSync(savePath + '.new', savePath)
}
const server = createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end()
    return
  }
  let path: string
  try {
    path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
  } catch {
    res.writeHead(400).end()
    return
  }
  if (path === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(
      JSON.stringify({
        version: PROTOCOL,
        players: game.inputs.size,
        limit: MAX_PLAYERS,
        hardcore: game.hardcore,
      }),
    )
    return
  }
  if (vite) {
    vite.middlewares(req, res)
    return
  }
  const file = resolve(root, '.' + (path === '/' ? '/index.html' : path))
  const mime = files[extname(file)]
  if (!file.startsWith(root + sep) || !mime || path.includes('\0')) {
    res.writeHead(404).end()
    return
  }
  res.setHeader('Content-Type', mime)
  res.setHeader(
    'Cache-Control',
    path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  )
  const stream = createReadStream(file)
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(404)
    res.end()
  })
  stream.pipe(res)
})
if (!dev && !existsSync(resolve(root, 'index.html')))
  throw Error('Missing production files. Run npm run build first.')
const vite = dev
  ? await (
      await import('vite')
    ).createServer({
      server: {
        middlewareMode: true,
        hmr: { server },
        fs: { deny: ['.env', '.env.*', '**/.runtime/**', '**/.git/**', '*.{crt,pem}'] },
      },
    })
  : null
const ws = new WebSocketServer({ noServer: true, maxPayload: 1536, perMessageDeflate: false })
server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/live') {
    if (!dev) socket.destroy()
    return
  }
  // Only serve the client on this origin. Some reverse proxies forward the original host.
  const allowed = [req.headers.host, req.headers['x-forwarded-host'], process.env.CODEX_PREVIEW_HOST]
  try {
    if (req.headers.origin && !allowed.includes(new URL(req.headers.origin).host)) {
      socket.destroy()
      return
    }
  } catch {
    socket.destroy()
    return
  }
  ws.handleUpgrade(req, socket, head, (connection) => ws.emit('connection', connection, req))
})
function send(socket: WebSocket, data: ServerPacket) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data))
}
function reject(socket: WebSocket, text: string) {
  send(socket, { kind: 'error', text })
  socket.close(1008, text)
}
ws.on('connection', (socket) => {
  if (peers.size >= MAX_PLAYERS * 2) return reject(socket, 'Server full')
  const peer: Peer = {
    id: '',
    ack: 0,
    lastInput: performance.now(),
    lastMessage: -1e4,
    rate: 0,
    alive: true,
  }
  peers.set(socket, peer)
  socket.on('error', () => socket.terminate())
  socket.on('pong', () => (peer.alive = true))
  socket.on('message', (data, binary) => {
    if (++peer.rate > 128 || binary) return reject(socket, 'Invalid traffic')
    const packet = parsePacket(data.toString())
    if (!packet) return reject(socket, 'Unsupported data')
    if (!peer.id) {
      if (packet.kind !== 'join' || packet.version !== PROTOCOL)
        return reject(socket, 'Refresh the game to reconnect')
      if (game.inputs.size >= MAX_PLAYERS) return reject(socket, 'Server full')
      let id = packet.token && sessions.get(packet.token)
      if (id && game.inputs.has(id)) return reject(socket, 'Survivor already connected in another tab')
      const token = id ? packet.token! : randomUUID()
      if (!id) {
        id = randomUUID()
        sessions.set(token, id)
      }
      peer.id = id
      game.join(id, packet.name, packet.band)
      send(socket, { kind: 'welcome', token, version: PROTOCOL })
      return
    }
    if (packet.kind === 'control') {
      peer.lastInput = performance.now()
      peer.ack = packet.seq
      game.inputs.set(peer.id, packet.control)
    } else if (packet.kind === 'action') {
      const c = packet.command
      if (c.type === 'chat') {
        if (performance.now() - peer.lastMessage < 900) return
        peer.lastMessage = performance.now()
      }
      game.command(peer.id, c)
    }
  })
  socket.on('close', () => {
    peers.delete(socket)
    if (peer.id) {
      game.leave(peer.id)
      if (!game.inputs.size) persist()
    }
  })
})

let last = performance.now(),
  accumulator = 0,
  frame = 0
setInterval(() => {
  const now = performance.now()
  accumulator += Math.min(0.2, (now - last) / 1000)
  last = now
  if (!game.inputs.size) {
    accumulator = 0
    return
  }
  while (accumulator >= STEP_TIME) {
    accumulator -= STEP_TIME
    for (const peer of peers.values()) {
      if (peer.id && now - peer.lastInput > 650) {
        const p = game.players.get(peer.id)!
        game.inputs.set(peer.id, { ...idle(p.yaw, p.pitch), stance: p.stance })
      }
    }
    game.tick()
    if (++frame % 2) continue
    for (const [socket, peer] of peers) {
      if (!peer.id || socket.bufferedAmount > 131072) continue
      const view = game.view(peer.id)
      const events = game.events.filter((e) =>
        e.target
          ? e.target === peer.id
          : e.kind === 'chat' || e.kind === 'radio' || dist2(e, view.player) < 240 ** 2,
      )
      send(socket, { kind: 'frame', view, events, ack: peer.ack })
    }
    game.events.length = 0
  }
}, 12)
setInterval(() => {
  const now = performance.now()
  for (const [socket, peer] of peers) {
    peer.rate = 0
    if (!peer.id && now - peer.lastInput > 8000) socket.terminate()
  }
}, 1000)
setInterval(() => {
  if (game.inputs.size) persist()
  for (const [socket, peer] of peers) {
    if (!peer.alive) {
      socket.terminate()
      continue
    }
    peer.alive = false
    socket.ping()
  }
}, 15000)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    persist()
    process.exit(0)
  })
server.listen(port, host, () => {
  const addr = server.address()
  const bound = typeof addr === 'object' && addr ? addr.port : port
  console.log('Greyhaven listening on http://' + host + ':' + bound)
})
