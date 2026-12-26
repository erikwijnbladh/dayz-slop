import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/sim/game.ts'
import { World } from '../src/sim/world.ts'
import { MAX_BACKUP_BYTES, readBackup } from '../src/client/backup.ts'

const w = new World()
function sample() {
  const g = new Game(w, false, undefined, 321)
  const p = g.join('solo', 'Lou')
  return { g, p }
}
test('a solo backup round trips a driven vehicle, new supplies, an empty stash and a fallen survivor', () => {
  const { g, p } = sample()
  const check = () => {
    const data = JSON.stringify(g.save())
    const restored = readBackup(data, w)
    assert.deepEqual(restored, JSON.parse(data))
    assert.ok(restored)
    const next = new Game(w, false, restored)
    next.join('solo', p.name)
    next.tick()
    assert.equal(next.players.get('solo')!.car, p.car)
  }
  Object.assign(p.bag, { wood: 5, cloth: 1, matches: 1 })
  g.command('solo', { type: 'buildStash' })
  assert.ok(g.caches.some((c) => c.model === 'stash'))
  p.yaw = Math.PI
  g.inputs.get(p.id)!.yaw = Math.PI
  g.command('solo', { type: 'startFire' })
  assert.equal(g.fires.length, 1)
  check()
  Object.assign(p, w.at({ x: g.cars[0].x - 2, z: g.cars[0].z }))
  g.command('solo', { type: 'interact', target: 'truck:0' })
  assert.equal(p.car, 0)
  g.inputs.get(p.id)!.forward = 1
  for (let i = 0; i < 15; i++) g.tick()
  check()
  p.blood = 0
  g.tick()
  assert.equal(p.hp, 0)
  check()
})
test('unreadable, incompatible, invalid or multiplayer worlds cannot replace a solo save', () => {
  const { g } = sample()
  const source = g.save()
  const player = source.players[0]
  assert.equal(readBackup('}', w), null)
  assert.equal(readBackup(' '.repeat(MAX_BACKUP_BYTES + 1), w), null)
  for (const row of [
    { ...source, version: 299 },
    { ...source, players: [] },
    { ...source, players: [player, player] },
    { ...source, players: [{ ...player, id: 'foreign' }] },
    { ...source, players: [{ ...player, band: 'invisible' }] },
    { ...source, players: [{ ...player, car: 2 }] },
    { ...source, players: [{ ...player, gun: 'unknown' }] },
    { ...source, players: [{ ...player, bag: { rifle: 1, coin: 1 } }] },
    { ...source, players: [{ ...player, bag: { rifle: 1, water: -2 } }] },
    { ...source, players: [{ ...player, loaded: { ...player.loaded, rifle: 300 } }] },
    { ...source, time: 'dawn' },
    { ...source, navigation: { notes: [{ label: '', x: 3, z: 55 }] } },
    { ...source, navigation: { notes: [], waypoint: { x: 9999, z: 200 } } },
    { ...source, open: [] },
    { ...source, caches: [...source.caches].reverse() },
    { ...source, cars: source.cars.slice(0, 4) },
    { ...source, mobs: [{ ...source.mobs[0], x: 9999 }] },
    { ...source, fires: [{ id: 404, x: 1, y: 0, z: 30, expires: 100 }] },
    { game: source, sessions: [] },
  ])
    assert.equal(readBackup(JSON.stringify(row), w), null)
})

test('unarmed attacks alternate consistently after a save, reconnect and a cancelled wave', () => {
  const g = new Game(w, true, undefined, 6139)
  const p = g.join('solo', 'Nora')
  const hit = (game: Game) => game.command('solo', { type: 'fire' })
  g.command('solo', { type: 'wave' })
  assert.ok(p.waving)
  hit(g)
  assert.equal(p.waving, 0)
  assert.equal(p.leftJab, true)
  const spent = p.stamina
  hit(g)
  assert.equal(p.leftJab, true)
  assert.equal(p.stamina, spent)
  const saved = readBackup(JSON.stringify(g.save()), w)
  assert.ok(saved)
  const restored = new Game(w, false, saved)
  restored.join('solo', 'Nora')
  restored.leave('solo')
  const after = restored.join('solo', 'Nora')
  const observer = restored.join('two', 'Elias')
  const visible = () => restored.view(observer.id).others.find((o) => o.id === after.id)
  assert.equal(visible()?.leftJab, true)
  for (let n = 0; n < 16; n++) restored.tick()
  hit(restored)
  assert.equal(after.leftJab, false)
  assert.equal(visible()?.leftJab, false)
  for (let n = 0; n < 16; n++) restored.tick()
  after.stamina = 0
  hit(restored)
  assert.equal(visible()?.leftJab, undefined)
  assert.equal(restored.events.at(-1)?.text, 'Too tired to swing')
})
