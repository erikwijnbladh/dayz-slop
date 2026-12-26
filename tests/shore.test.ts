import test from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/sim/world.ts'
import { Game } from '../src/sim/game.ts'
import { landings, nearbyLanding, chooseShore } from '../src/sim/coast.ts'
import { distance, offset, random } from '../src/sim/math.ts'
import { findTarget } from '../src/sim/interact.ts'
import { spawn } from '../src/sim/terrain.ts'
import { readBackup } from '../src/client/backup.ts'
import { creature } from '../src/sim/ai.ts'
import { inTruck } from '../src/sim/vehicles.ts'

const w = new World()

test('all eight beaches have a dry, walkable route to a shared supply bag', () => {
  const visited = new Set<string>()
  for (let seed = 0; seed < 256 && visited.size < landings.length; seed++) {
    const game = new Game(w, true, undefined, seed)
    const p = game.join('solo', 'Nora', undefined, true)
    const site = nearbyLanding(p)
    assert.ok(site && p.y > 0.3)
    if (visited.has(site.name)) continue
    visited.add(site.name)
    assert.deepEqual({ ...p.bag }, { bandage: 1 })
    const input = game.inputs.get(p.id)!
    input.forward = 1
    for (let i = 0; i < 34; i++) game.tick()
    assert.ok(p.walked > 4 && !p.swimming && p.hp === 100, site.name)
    const loot = findTarget(w, game.view(p.id))
    assert.ok(loot && loot.label === 'Shore bag', site.name)
    game.command(p.id, { type: 'take', id: Number(loot.key.split(':')[1]) })
    assert.equal(p.bag.knife, 1)
    assert.equal(p.bag.water, 1)
    for (let i = 0; i < 80; i++) game.tick()
    assert.ok(p.walked > 13 && !p.swimming && p.hp === 100, site.name)
    assert.ok(w.blocked(site.boat.x, site.boat.z, w.at(site.boat).y, 0.33, 1.8, game.open))
    assert.ok(w.ground(site.x, site.z) > 0)
    const water = offset(site, site.yaw, 0, -55)
    assert.ok(w.ground(water.x, water.z) < -0.8, site.name)
    const data = JSON.stringify(game.save())
    assert.deepEqual(readBackup(data, w), JSON.parse(data))
  }
  assert.equal(visited.size, 8)
})

test('an old world gains the beach bags while existing loot, survivors, dynamic gear and the random sequence stay intact', () => {
  const g = new Game(w, false, undefined, 71)
  const p = g.join('solo', 'Hal')
  g.command(p.id, { type: 'drop', item: 'bar' })
  g.caches[0].bag = { cloth: 1 }
  g.caches[0].expires = 35
  const data = JSON.parse(JSON.stringify(g.save()))
  const earlier = structuredClone(data)
  earlier.caches.splice(120, landings.length)
  assert.ok(earlier.caches.at(-1).model === 'parcel')
  assert.deepEqual(readBackup(JSON.stringify(earlier), w), data)
  const restored = new Game(w, false, earlier)
  assert.deepEqual(restored.save(), data)
  const damaged = structuredClone(earlier)
  damaged.caches.splice(118, 1)
  assert.equal(readBackup(JSON.stringify(damaged), w), null)
})

test('a new life starts away from the body and keeps a chosen armband and the island', () => {
  const g = new Game(w, true, undefined, 88)
  let p = g.join('solo', 'Kari', 'Red')
  assert.equal(distance(p, spawn), 0)
  for (let n = 0; n < 16; n++) {
    p.blood = 0
    g.tick()
    assert.equal(p.hp, 0)
    g.command(p.id, { type: 'respawn' })
    const next = g.view(p.id).player
    assert.ok(nearbyLanding(next))
    assert.equal(next.band, 'Red')
    assert.ok(distance(next, p) > 150)
    assert.equal(next.hp, 100)
    assert.deepEqual(next.bag, { bandage: 1 })
    assert.equal(g.inputs.get(p.id)?.yaw, next.yaw)
    g.tick()
    assert.equal(g.caches.filter((c) => c.model === 'corpse').length, n + 1)
    p = next
  }
})

test('spread late arrivals over unoccupied shores and avoid infected and trucks', () => {
  const g = new Game(w, false, undefined, 302)
  g.time = 90
  const occupied = new Set<string>()
  const first = g.join('one', 'Marta')
  const near = nearbyLanding(first)!
  assert.ok(near)
  occupied.add(near.name)
  for (let i = 0; i < 7; i++) {
    const q = g.join('guest' + i, 'Robin')
    const site = nearbyLanding(q)!
    assert.ok(site && !occupied.has(site.name))
    occupied.add(site.name)
  }
  assert.equal(occupied.size, 8)
  g.leave(first.id)
  const position = structuredClone(first)
  g.time += 24
  assert.deepEqual(g.join(first.id, 'Marta'), position)
  const infected = landings.slice(1).map((site, i) => creature(w, i, site, random(3)))
  const car = g.cars[0]
  Object.assign(car, w.at(landings[0]))
  const safe = chooseShore(w, g.open, [car], infected, [], [], random(73))
  assert.equal(nearbyLanding(safe.position), landings[0])
  assert.ok(!inTruck(car, safe.position, 0.35))
})
