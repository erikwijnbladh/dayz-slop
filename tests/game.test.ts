import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/sim/game.ts'
import { World, relay } from '../src/sim/world.ts'
import { roads } from '../src/sim/terrain.ts'
import { distance, offset } from '../src/sim/math.ts'
import { findTarget } from '../src/sim/interact.ts'
import { idle } from '../src/sim/state.ts'
import { parsePacket } from '../src/sim/protocol.ts'
import { capacity, itemKeys, weight } from '../src/sim/items.ts'
import { creature } from '../src/sim/ai.ts'
import { inTruck, trucksOverlap } from '../src/sim/vehicles.ts'

const w = new World()
function setup(full = false) {
  const game = new Game(w, false, undefined, 366)
  if (!full) game.mobs = []
  const p = game.join('one', 'Marta')
  const input = game.inputs.get(p.id)!
  const advance = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 30); i++) game.tick()
  }
  return { game, p, input, advance }
}
test('driving lane free of fixed objects, doors and supply caches accessible', () => {
  const { game, p } = setup()
  for (const path of roads)
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1],
        b = path[k],
        length = distance(a, b)
      for (let d = 0; d < length; d += 0.65) {
        const x = a.x + ((b.x - a.x) * d) / length,
          z = a.z + ((b.z - a.z) * d) / length,
          y = w.ground(x, z)
        assert.ok(!w.blocked(x, z, y, 0.94, 1.71, game.open), 'Road blocked at ' + x + ' ' + z)
      }
    }
  game.open.fill(true)
  for (const house of w.houses) {
    const door = w.doors[house.id]
    for (let i = -1.87; i < 2.1; i += 0.12) {
      const at = w.at(offset(door, house.yaw, 0, i))
      assert.ok(!w.blocked(at.x, at.z, at.y, 0.33, 1.77, game.open), 'Blocked doorway ' + house.id)
    }
  }
  for (const cache of game.caches) {
    let reachable = false
    for (let n = 0; n < 18; n++) {
      p.yaw = (n * Math.PI) / 9
      Object.assign(p, w.at(offset(cache, p.yaw, 0, -1.32)))
      if (
        !w.blocked(p.x, p.z, p.y, 0.34, 1.75, game.open) &&
        findTarget(w, game.view(p.id), 'cache:' + cache.id)
      ) {
        reachable = true
        break
      }
    }
    assert.ok(reachable, 'Unreachable cache ' + cache.id)
  }
})
test('first road interaction, contents, magazine reload and solo save round trip', () => {
  const { game, p, input, advance } = setup()
  input.forward = 1
  advance(1.7)
  const target = findTarget(w, game.view(p.id))
  assert.equal(target?.label, 'Travel bag')
  advance(0.99)
  input.forward = 0
  game.command(p.id, { type: 'take', id: w.crates.find((c) => c.kind === 'starter')!.id })
  assert.equal(p.bag.axe, 1)
  assert.equal(p.bag.rounds, 5)
  game.command(p.id, { type: 'reload' })
  advance(3)
  assert.equal(p.loaded.rifle, 5)
  assert.equal(p.bag.rounds, 3)
  const next = new Game(w, false, JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(next.join(p.id, p.name), p)
  assert.equal(next.time, game.time)
})
test('partly searched supplies refresh after the last visitor leaves, including after a restart', () => {
  const { game, p, input, advance } = setup()
  const id = w.crates.find((c) => c.kind === 'starter')!.id
  const stock = { ...game.caches[id].bag }
  input.forward = 1
  advance(2.69)
  input.forward = 0
  game.command(p.id, { type: 'take', id, item: 'rounds' })
  assert.equal(p.bag.rounds, 5)
  assert.ok(!game.caches[id].bag.rounds && game.caches[id].bag.axe)
  const next = new Game(w, false, JSON.parse(JSON.stringify(game.save())))
  const survivor = next.join(p.id, p.name)
  const visitor = next.join('two', 'John')
  Object.assign(visitor, w.at(survivor))
  Object.assign(survivor, w.at({ x: 0, z: 393 }))
  next.time = 438.99
  next.tick()
  assert.ok(!next.caches[id].bag.rounds)
  next.leave(visitor.id)
  next.time = 439.99
  next.tick()
  assert.deepEqual(next.caches[id].bag, stock)
  assert.equal(next.caches[id].expires, 0)
  assert.equal(survivor.bag.rounds, 5)
})
test('one cache cannot be taken remotely, duplicated or overloaded', () => {
  const { game, p } = setup()
  const c = game.caches.find((c) => c.bag.coil)!
  game.command(p.id, { type: 'take', id: c.id })
  assert.ok(!p.bag.coil)
  const house = w.inside(c)!
  Object.assign(p, w.at(offset(c, house.yaw, -1.1, 0)))
  const other = game.join('two', 'Other')
  Object.assign(other, w.at(p))
  game.command(p.id, { type: 'take', id: c.id })
  game.command(other.id, { type: 'take', id: c.id })
  assert.equal(p.bag.coil, 1)
  assert.ok(!other.bag.coil)
  c.bag = { fuel: 15 }
  game.command(p.id, { type: 'take', id: c.id })
  assert.ok(weight(p.bag) <= capacity(p.bag))
  assert.ok((c.bag.fuel ?? 0) > 0)
})
test('server tracks living and fallen survivors, gear and respawning independently', () => {
  const { game, p, input } = setup()
  const other = game.join('two', 'Other')
  Object.assign(other, w.at({ x: 0, z: p.z - 6 }))
  p.safe = other.safe = 0
  input.aim = true
  input.pitch = Math.atan2(other.y - p.y, 6)
  game.command(p.id, { type: 'fire' })
  assert.equal(other.hp, 0)
  assert.equal(p.pvp, 1)
  const body = game.caches.find((c) => c.model === 'corpse')!
  assert.equal(body.bag.rifle, 1)
  assert.equal(body.bag.rounds, 3)
  assert.equal(itemKeys(other.bag).length, 0)
  game.command(other.id, { type: 'respawn' })
  assert.equal(game.view(other.id).player.hp, 100)
  assert.equal(p.pvp, 1)
})
test('predator notices sound, strikes, can be killed and drops supplies', () => {
  const { game, p, input, advance } = setup()
  const m = creature(w, 452, { x: 0, z: p.z - 8 }, game.rng)
  m.yaw = Math.PI
  m.timer = 0
  game.mobs = [m]
  p.safe = 0
  advance(3.2)
  assert.ok(p.hp < 100)
  input.pitch = -0.12
  input.aim = true
  game.command(p.id, { type: 'fire' })
  assert.equal(m.hp, 0)
  assert.equal(p.kills, 1)
  assert.equal(p.loaded.rifle, 2)
  assert.ok(game.events.some((e) => e.kind === 'attack'))
})
test('closed doors stop shots and movement until opened', () => {
  const { game, p } = setup()
  const b = w.houses[0],
    door = w.doors[b.id]
  Object.assign(p, w.at(offset(door, b.yaw, 0, 1.45)))
  const dest = w.at(offset(door, b.yaw, 0, -1.45))
  const clear = () => w.clear({ ...p, y: p.y + 1.4 }, { ...dest, y: dest.y + 1.4 }, game.open)
  assert.ok(!clear())
  game.command(p.id, { type: 'interact', target: 'door:0' })
  assert.ok(game.open[0])
  assert.ok(clear())
  game.command(p.id, { type: 'interact', target: 'door:0' })
  assert.ok(!clear())
})
test('medical supplies, campfire and crafting consume resources once', () => {
  const { game, p, advance } = setup()
  p.bleed = 2
  p.hp = 44
  advance(5)
  assert.ok(p.blood < 100)
  game.command(p.id, { type: 'bandage' })
  assert.equal(p.bleed, 0)
  assert.equal(p.hp, 52)
  assert.ok(!p.bag.bandage)
  Object.assign(p.bag, { wood: 2, matches: 1, raw: 1, cloth: 2 })
  game.command(p.id, { type: 'startFire' })
  game.command(p.id, { type: 'startFire' })
  assert.equal(game.fires.length, 1)
  game.command(p.id, { type: 'use', item: 'raw' })
  assert.ok(p.bag.steak && !p.bag.raw)
  game.command(p.id, { type: 'use', item: 'cloth' })
  assert.equal(p.bag.bandage, 1)
  assert.ok(!p.bag.cloth)
})
test('ignition, driving, stopping, and exiting a truck', () => {
  const { game, p, input, advance } = setup()
  const car = game.cars[0]
  Object.assign(p, w.at(offset(car, 0, -1.9, 0)))
  const fuel = car.fuel,
    z = car.z
  game.command(p.id, { type: 'interact', target: 'truck:0' })
  input.forward = 1
  advance(2)
  assert.equal(p.car, 0)
  assert.ok(car.fuel < fuel)
  assert.ok(car.z < z - 5)
  advance(0.99)
  input.forward = 0
  advance(2.5)
  game.command(p.id, { type: 'exitCar' })
  assert.equal(p.car, -1)
  assert.equal(car.driver, '')
})
test('two components start a timed relay defence, signal stays active after saving', () => {
  const { game, p, advance } = setup()
  Object.assign(p, w.at({ x: relay.x, z: relay.z + 2.2 }))
  p.bag.cell = 1
  p.bag.coil = 1
  for (let i = 0; i < 2; i++) game.command(p.id, { type: 'interact', target: 'relay' })
  assert.equal(game.signal.end, 45)
  assert.ok(!p.bag.cell && !p.bag.coil)
  assert.equal(game.mobs.length, 8)
  game.mobs = []
  advance(46)
  assert.ok(game.signal.online)
  assert.equal(new Game(w, false, game.save()).signal.online, true)
})
test('inputs from a network client are validated and limited', () => {
  assert.equal(parsePacket('not-json'), null)
  assert.equal(parsePacket('{"kind":"action","command":{"type":"use","item":"junk"}}'), null)
  const ctrl = parsePacket(
    JSON.stringify({ kind: 'control', control: { ...idle(), forward: 500, pitch: 2 }, seq: 12 }),
  )
  assert.equal(ctrl?.kind, 'control')
  if (ctrl?.kind === 'control') {
    assert.equal(ctrl.control.forward, 1)
    assert.ok(ctrl.control.pitch < 1.6)
  }
})

test('looking north along the centre line offers both the bag and sedan before passing them', () => {
  const { game, p, input } = setup()
  input.forward = 1
  const prompts = new Set<string>()
  for (let i = 0; i < 93; i++) {
    game.tick()
    const target = findTarget(w, game.view(p.id))
    if (target?.action === 'Search') {
      prompts.add(target.label)
      game.command(p.id, { type: 'take', id: Number(target.key.split(':')[1]) })
    }
  }
  assert.deepEqual([...prompts], ['Travel bag', 'Abandoned sedan'])
  assert.equal(p.bag.axe, 1)
  assert.equal(p.bag.rounds, 5)
})
test('a relay part from a partially looted cache can return after its carrier disconnects', () => {
  const { game, p } = setup()
  const c = game.caches.find((c) => c.bag.coil)!
  const house = w.inside(c)!
  Object.assign(p, w.at(offset(c, house.yaw, -1.1, 0)))
  game.command(p.id, { type: 'take', id: c.id, item: 'coil' })
  assert.equal(p.bag.coil, 1)
  const loot = { ...c.bag }
  assert.ok(c.bag.armor)
  Object.assign(p, w.at({ x: 0, z: 535 }))
  game.join('other', 'Hugo')
  game.time = 430.99
  game.tick()
  assert.deepEqual(c.bag, loot)
  game.leave(p.id)
  game.time = 522.99
  game.tick()
  assert.deepEqual(c.bag, { ...loot, coil: 1 })
})
test('disconnected players do not obstruct doors and connected survivors do', () => {
  const { game, p } = setup()
  const q = game.join('two', 'Elias'),
    door = w.doors[0]
  Object.assign(p, w.at(offset(door, w.houses[0].yaw, 0, 1.52)))
  Object.assign(q, w.at(door))
  const interact = () => game.command(p.id, { type: 'interact', target: 'door:0' })
  interact()
  assert.ok(game.open[0])
  interact()
  assert.ok(game.open[0])
  game.leave(q.id)
  interact()
  assert.equal(game.open[0], false)
})
test('walk the pier, drop into the sea, swim round the deck and reach the beach', () => {
  const { p, input, advance, game } = setup()
  Object.assign(p, w.at({ x: 220, z: 300 }))
  input.forward = 1
  input.yaw = Math.PI / 2
  advance(9)
  assert.ok(p.x > 253 && p.y > 1.8 && !p.swimming)
  advance(6)
  assert.ok(p.x > 272 && p.swimming)
  input.yaw = -Math.PI / 2
  advance(3)
  assert.ok(p.x > 269 && p.x < 269.1 && p.swimming, 'Swimmers cannot walk through pilings')
  input.yaw = Math.PI
  advance(10)
  input.yaw = -Math.PI / 2
  advance(25)
  assert.ok(p.x < 223 && !p.swimming && p.y > 1)
  for (const [x, z] of [
    [243, 309],
    [262, 291],
    [264, 313],
  ]) {
    assert.ok(w.blocked(x, z, w.ground(x, z), 0.33, 1.77, game.open))
  }
})
test('retrying a transmission does not multiply the horde, even after reloading', () => {
  let { p, game } = setup()
  const at = w.at({ x: relay.x, z: relay.z + 2.2 })
  game.signal.cell = game.signal.coil = true
  for (let i = 0; i < 5; i++) {
    Object.assign(p, at)
    game.command(p.id, { type: 'interact', target: 'relay' })
    assert.ok(game.signal.end)
    assert.equal(game.mobs.filter((m) => m.reinforcement).length, 8)
    Object.assign(p, w.at({ x: -24, z: -246 }))
    game.tick()
    assert.equal(game.signal.end, 0)
    game = new Game(w, false, JSON.parse(JSON.stringify(game.save())))
    p = game.join('one', 'Marta')
  }
  assert.ok(!game.caches.some((c) => c.model === 'airdrop'))
})
test('one shared drop arrives after the relay, survives a restart and cannot be looted in flight', () => {
  const { p, game, advance } = setup()
  const other = game.join('two', 'Elias')
  Object.assign(p, w.at({ x: relay.x, z: relay.z + 2.2 }))
  game.signal.end = 0.5
  game.signal.cell = game.signal.coil = true
  advance(1)
  assert.ok(game.signal.online)
  const [drop] = game.caches.filter((c) => c.model === 'airdrop')
  assert.ok(drop.lands && drop.lands > game.time)
  assert.ok(!w.blocked(drop.x, drop.z, drop.y, 1.3, 25, game.open))
  Object.assign(p, w.at(offset(drop, 0, 0, -1.7)))
  Object.assign(other, w.at(offset(drop, 0, 0.4, -1.8)))
  game.command(p.id, { type: 'take', item: 'carbine', id: drop.id })
  assert.equal(p.bag.carbine, undefined)
  const next = new Game(w, false, JSON.parse(JSON.stringify(game.save())))
  const a = next.join('one', 'Marta'),
    b = next.join('two', 'Elias')
  for (let i = 0; i < 24 * 30; i++) next.tick()
  assert.equal(findTarget(w, next.view(a.id))?.label, 'Relief supplies')
  for (const survivor of [a, b])
    next.command(survivor.id, { type: 'take', item: 'carbine', id: drop.id })
  assert.equal(a.bag.carbine, 1)
  assert.equal(b.bag.carbine, undefined)
  next.command(b.id, { type: 'take', item: 'nato', id: drop.id })
  assert.equal(b.bag.nato, 60)
  assert.equal(next.caches.filter((c) => c.model === 'airdrop').length, 1)
})
test('truck panels cover crouched people, windows allow sight and an infected moves around the cab', () => {
  const { p, game, input } = setup()
  const car = game.cars[0]
  Object.assign(p, w.at({ x: 0, z: 455 }), { safe: 0, stance: 'prone' })
  Object.assign(car, w.at({ x: 0, z: 450 }), { yaw: Math.PI / 2 })
  assert.ok(w.clear(w.at(p, 1.54), w.at({ x: 0, z: 445 }, 1.54), game.open, game.cars))
  assert.ok(!w.clear(w.at(p, 0.66), w.at({ x: 0, z: 445 }, 0.66), game.open, game.cars))
  const m = creature(w, 500, { x: 0, z: 445 }, game.rng)
  Object.assign(m, { target: p.id, mode: 'pursue', memory: 32, goal: { x: 0, z: 455 }, yaw: Math.PI })
  game.mobs = [m]
  input.pitch = 0
  game.command(p.id, { type: 'fire' })
  assert.equal(m.hp, 92)
  assert.ok(game.events.some((e) => e.kind === 'impact'))
  let detour = 0
  for (let i = 0; i < 150; i++) {
    game.tick()
    assert.ok(!inTruck(car, m))
    detour = Math.max(detour, Math.abs(m.x))
  }
  assert.ok(detour > 2.5)
  assert.ok(p.hp < 100)
})
test('vehicles stop before other trucks and pedestrians and allow a safe exit', () => {
  for (const driver of [true, false]) {
    const { input, game, p, advance } = setup()
    const [a, b] = game.cars
    Object.assign(a, w.at({ x: 0, z: 460 }), { yaw: 0 })
    Object.assign(p, w.at({ x: -1.85, z: 460 }))
    const q = game.join('two', 'Other')
    q.safe = 0
    if (driver) Object.assign(b, w.at({ x: 0, z: 436 }), { yaw: Math.PI / 2 })
    else Object.assign(q, w.at({ x: 0, z: 436 }))
    game.command(p.id, { type: 'interact', target: 'truck:0' })
    input.forward = 1
    advance(3)
    assert.ok(a.z > 438 && a.z < 440.25)
    assert.ok(!trucksOverlap(a, b))
    assert.ok(!inTruck(a, q))
    if (!driver) assert.ok(q.hp < 100)
    game.command(p.id, { type: 'exitCar' })
    assert.equal(p.car, -1)
    assert.ok(!game.cars.some((c) => inTruck(c, p)))
  }
})
test('a returning survivor can move clear of a newly parked truck', () => {
  const { game, p, advance, input } = setup()
  const a = game.cars[0]
  Object.assign(p, w.at(a))
  input.side = -1
  advance(0.85)
  assert.ok(!inTruck(a, p))
  input.side = 1
  advance(2)
  assert.ok(!inTruck(a, p))
  assert.ok(p.x < a.x - 1.23)
})
test('pursuing infected can fan out from an overlapping spawn', () => {
  const { game, p, advance } = setup()
  Object.assign(p, w.at({ x: 0, z: 455 }), { safe: 20 })
  game.mobs = Array.from({ length: 6 }, (_, i) => creature(w, i, { x: 0, z: 445 }, game.rng))
  for (const m of game.mobs)
    Object.assign(m, { mode: 'pursue', target: p.id, memory: 30, goal: { x: 0, z: 455 } })
  advance(3.2)
  for (const m of game.mobs) for (const n of game.mobs) if (m !== n) assert.ok(distance(m, n) > 0.39)
})
test('third person converges on a close target while the shooter stays on their side of cover', () => {
  const { p, game, input } = setup()
  Object.assign(p, w.at({ x: 0, z: 455 }), { safe: 0 })
  const m = creature(w, 201, { x: 0.46, z: 449 }, game.rng)
  game.mobs = [m]
  input.third = true
  input.pitch = -0.12
  game.command(p.id, { type: 'fire' })
  assert.equal(m.hp, 0)
  assert.ok(game.events.find((e) => e.kind === 'shot')!.point!.x > 0.3)
  // Place the player behind the opaque rear panel while the right shoulder
  // has a clear line. A visible target is still sheltered from the muzzle.
  const c = game.cars[0]
  Object.assign(c, w.at({ x: -0.62, z: 452.4 }), { yaw: 0 })
  p.attack = 0
  game.mobs = [creature(w, 202, { x: 0.46, z: 449 }, game.rng)]
  game.command(p.id, { type: 'fire' })
  assert.equal(game.mobs[0].hp, 92)
  assert.equal(game.events.at(-1)?.kind, 'impact')
})
test('shooting through a broadside deer neck hits the animal and yields raw meat', () => {
  const { p, game, input } = setup()
  Object.assign(p, w.at({ x: 0, z: 455 }))
  const deer = creature(w, 333, { x: -0.67, z: 450 }, game.rng, 'deer')
  deer.yaw = Math.PI / 2
  game.mobs = [deer]
  input.aim = true
  input.pitch = Math.atan2(1.25 - 1.64, 5)
  game.command(p.id, { type: 'fire' })
  assert.equal(deer.hp, 0)
  assert.equal(game.caches.find((c) => c.model === 'stag')?.bag.raw, 2)
  assert.equal(p.kills, 0)
})
test('stashes accept loaded guns, reject overfilling, survive death and can be found by a different survivor', () => {
  const { game, p, advance } = setup()
  Object.assign(p.bag, { wood: 3, cloth: 1 })
  game.command(p.id, { type: 'buildStash' })
  const stash = game.caches.find((c) => c.model === 'stash')!
  assert.ok(stash)
  assert.ok(!p.bag.wood && !p.bag.cloth)
  assert.equal(findTarget(w, game.view(p.id))?.label, 'Wooden stash')
  const store = { type: 'store', id: stash.id, item: 'rifle' } as const
  stash.bag.fuel = 14
  game.command(p.id, store)
  assert.equal(p.loaded.rifle, 3)
  assert.equal(p.bag.rifle, 1)
  delete stash.bag.fuel
  game.command(p.id, store)
  assert.deepEqual(stash.bag, { rifle: 1, rounds: 3 })
  assert.equal(p.loaded.rifle, 0)
  assert.equal(p.gun, 'hands')
  game.command(p.id, { type: 'dismantle', id: stash.id })
  assert.ok(game.caches.includes(stash))
  p.blood = 0
  advance(0.1)
  assert.equal(p.hp, 0)
  const loaded = new Game(w, false, JSON.parse(JSON.stringify(game.save())))
  const q = loaded.join('two', 'Morgan')
  q.bag = {}
  Object.assign(q, w.at({ x: 0, z: 445 }))
  const distant = loaded.view(q.id).caches.find((c) => c.id === stash.id)
  assert.ok(distant)
  assert.deepEqual(distant.bag, {})
  loaded.command(q.id, { type: 'take', id: stash.id })
  assert.ok(!q.bag.rifle)
  Object.assign(q, w.at(offset(stash, 0, 0, -1.7)))
  loaded.command(q.id, { type: 'take', id: stash.id })
  assert.deepEqual(q.bag, { rifle: 1, rounds: 3 })
  assert.ok(loaded.caches.some((c) => c.id === stash.id))
  loaded.command(q.id, { type: 'dismantle', id: stash.id })
  assert.ok(!loaded.caches.some((c) => c.id === stash.id))
  assert.equal(loaded.caches.find((c) => c.label === 'Salvaged logs')?.bag.wood, 2)
})
test('only the driver steers and the passenger takes the wheel when the driver leaves', () => {
  const { game, p, input, advance } = setup()
  const car = game.cars[0]
  const passenger = game.join('two', 'Elias'),
    third = game.join('three', 'Ivar')
  for (const [who, x] of [
    [p, -1.86],
    [passenger, 1.86],
    [third, -2.61],
  ] as const) {
    Object.assign(who, w.at(offset(car, 0, x, 0)))
    game.command(who.id, { type: 'interact', target: 'truck:0' })
  }
  assert.equal(car.driver, p.id)
  assert.equal(car.passenger, passenger.id)
  assert.equal(third.car, -1)
  game.inputs.get(p.id)!.aim = true
  game.command(passenger.id, { type: 'light' })
  assert.equal(passenger.light, false)
  game.command(p.id, { type: 'light' })
  assert.equal(p.light, true)
  assert.equal(p.aim, false)
  assert.ok(game.view(passenger.id).others.find((o) => o.id === p.id)?.light)
  const next = game.inputs.get(passenger.id)!
  next.forward = next.side = 1
  advance(0.35)
  assert.equal(car.speed, 0)
  assert.equal(car.yaw, 0)
  input.forward = 1
  advance(1.7)
  assert.ok(car.speed > 4)
  assert.ok(distance(p, passenger) < 1)
  assert.ok(distance(p, passenger) > 0.76)
  assert.equal(p.yaw, 0)
  game.command(passenger.id, { type: 'exitCar' })
  assert.equal(passenger.car, car.id)
  game.leave(p.id)
  assert.equal(car.driver, passenger.id)
  assert.equal(p.light, false)
  assert.equal(car.speed, 0)
  assert.ok(!car.passenger)
  next.side = 0
  advance(1)
  assert.ok(car.speed > 0)
  game.leave(passenger.id)
  assert.equal(car.driver, '')
  assert.equal(car.speed, 0)
})

test('a saved island resumes the same AI and loot sequence as uninterrupted play', () => {
  const { game, p, advance } = setup(true)
  advance(6.7)
  const copy = JSON.parse(JSON.stringify(game.save()))
  const resumed = new Game(w, false, copy)
  resumed.join(p.id, p.name)
  for (const g of [game, resumed]) {
    const cache = g.caches.find((c) => w.crates[c.id]?.kind === 'medical')!
    cache.bag = {}
    cache.expires = g.time + 0.5
    for (let i = 0; i < 30 * 10; i++) g.tick()
    assert.ok(itemKeys(cache.bag).length)
  }
  assert.deepEqual(JSON.parse(JSON.stringify(resumed.save())), JSON.parse(JSON.stringify(game.save())))
})
test('using a relay component in a parked truck never ejects the driver', () => {
  const { game, p } = setup()
  const c = game.cars[0]
  Object.assign(p, w.at(offset(c, c.yaw, -1.7, 0)))
  p.bag.cell = 1
  game.command(p.id, { type: 'interact', target: 'truck:0' })
  game.command(p.id, { type: 'use', item: 'cell' })
  assert.equal(p.car, c.id)
  assert.equal(c.driver, p.id)
  assert.equal(p.bag.cell, 1)
  assert.ok(!game.signal.cell)
})

test('shots emit surface-specific impacts at ground level, glass and open water remain distinct', () => {
  const { game, p, input } = setup()
  const down = { x: 0, y: -1, z: 0 }
  const ground = w.ground(p.x, p.z)
  const origin = { x: p.x, y: ground + 1.79, z: p.z }
  for (const length of [1.8, 2.1, 50]) {
    const contact: import('../src/sim/world.ts').Contact = {}
    const hit = w.ray(origin, down, length, game.open, true, game.cars, contact)
    assert.ok(Math.abs(hit - 1.79) < 0.002)
    assert.equal(contact.surface, 'stone')
  }
  // Fire from the pier at the bay through the normal command path.
  Object.assign(p, w.at({ x: 268, z: 300 }))
  input.yaw = Math.PI / 2
  input.pitch = -0.63
  input.aim = true
  game.command(p.id, { type: 'fire' })
  const hit = game.events.find((e) => e.kind === 'impact')
  assert.ok(hit?.point && hit.origin)
  assert.equal(hit.surface, 'water')
  assert.ok(Math.abs(hit.point.y) < 0.002)
  assert.ok(hit.point.x > 269)
  for (const [x, z, expected] of [
    [-8, 531, 'wood'],
    [0, 536, 'stone'],
    [7, 528, 'soil'],
    [236, 300, 'wood'],
    [269.3, 300, 'water'],
    [4.8, 446, 'metal'],
  ] as const) {
    const contact: import('../src/sim/world.ts').Contact = {}
    const hit = w.ray(
      { x, z, y: Math.max(0, w.ground(x, z)) + 24 },
      down,
      29,
      game.open,
      true,
      game.cars,
      contact,
    )
    assert.ok(hit < 29)
    assert.equal(contact.surface, expected)
  }
})

test('a survivor can stop another player bleeding only when in reach and in sight', () => {
  const { game, p, input } = setup()
  const patient = game.join('5d0cfc51-aa92-4ea6-9e2d-da1ea9610618', 'Nora', 'Blue')
  patient.hp = 41
  patient.bleed = 2
  p.bag.medkit = 1
  const target = 'aid:' + patient.id
  const help = () => game.command(p.id, { type: 'interact', target })
  assert.ok(parsePacket(JSON.stringify({ kind: 'action', command: { type: 'interact', target } })))
  const door = w.doors[0],
    yaw = w.houses[0].yaw
  Object.assign(p, w.at(offset(door, yaw, 0, 1.05)))
  input.yaw = p.yaw = yaw + Math.PI
  Object.assign(patient, w.at(offset(door, yaw, 0, -1.05)))
  help()
  assert.equal(patient.bleed, 2)
  assert.equal(p.bag.bandage, 1)
  game.open[0] = true
  Object.assign(patient, w.at(offset(door, yaw, 0, -2.05)))
  help()
  assert.equal(patient.bleed, 2)
  Object.assign(patient, w.at(offset(door, yaw, 0, -1.05)))
  assert.equal(findTarget(w, game.view(p.id))?.key, target)
  help()
  help()
  assert.equal(patient.bleed, 0)
  assert.equal(patient.hp, 49)
  assert.equal(patient.bag.bandage, 1)
  assert.ok(!p.bag.bandage)
  assert.equal(p.bag.medkit, 1)
  assert.ok(game.events.some((m) => m.target === patient.id && m.kind === 'heal'))
  patient.bleed = 1
  help()
  assert.equal(patient.hp, 94)
  assert.ok(!p.bag.medkit)
  patient.bleed = 3
  help()
  assert.equal(patient.bleed, 3)
})
test('armbands, protective gear and gestures are public and inventory stays private', () => {
  const { game, p, input, advance } = setup()
  const peer = game.join('two', 'Rolf', 'Rust')
  const seen = () => game.view(p.id).others[0]
  Object.assign(peer.bag, { armor: 1, pack: 1 })
  assert.equal(seen().band, 'Rust')
  assert.ok(seen().vest && seen().pack && !('bag' in seen()))
  game.command(peer.id, { type: 'wave' })
  assert.ok(seen().waving)
  advance(2.4)
  assert.ok(!seen().waving)
  game.command(peer.id, { type: 'wave' })
  game.command(peer.id, { type: 'fire' })
  assert.ok(!seen().waving)
  game.leave(peer.id)
  game.join(peer.id, 'Rolf')
  assert.equal(seen().band, 'Rust')
  game.command(peer.id, { type: 'wave' })
  Object.assign(peer, w.at({ x: p.x, z: p.z - 6 }), { safe: 0, hp: 3 })
  input.aim = true
  input.pitch = Math.atan2(peer.y - p.y, 6)
  game.command(p.id, { type: 'fire' })
  assert.equal(peer.hp, 0)
  assert.ok(!seen().waving)
  game.command(peer.id, { type: 'respawn' })
  // Move the observer over to the reborn survivor's stretch of coast.
  const next = game.view(peer.id).player
  Object.assign(p, w.at(offset(next, next.yaw, 0, 2)))
  assert.equal(seen().band, 'Rust')
  assert.ok(!seen().vest && !seen().pack)
  const bad = parsePacket(JSON.stringify({ kind: 'join', name: 'Other', band: '__proto__' }))
  assert.ok(bad?.kind === 'join' && bad.band === undefined)
})
test('equipment floats and remains recoverable in deep water', () => {
  const { game, p, advance } = setup()
  Object.assign(p, w.at({ x: 704, z: 704 }))
  advance(1)
  assert.ok(p.swimming && w.ground(p.x, p.z) < -4)
  game.command(p.id, { type: 'drop', item: 'knife' })
  assert.ok(!p.bag.knife)
  const parcel = game.caches.find((c) => c.model === 'parcel')!
  assert.equal(parcel.y, 0)
  assert.equal(findTarget(w, game.view(p.id))?.key, 'cache:' + parcel.id)
  game.command(p.id, { type: 'take', id: parcel.id })
  assert.equal(p.bag.knife, 1)
  p.blood = 0.01
  p.bleed = 2
  p.safe = 0
  advance(1)
  assert.equal(game.caches.find((c) => c.model === 'corpse')?.y, 0)
})

test('pump refills only available bottles, respecting carrying capacity', () => {
  const { game, p } = setup()
  const drink = () => game.command(p.id, { type: 'use', item: 'water' })
  const pump = () => game.command(p.id, { type: 'interact', target: 'well:0' })
  p.thirst = 12
  drink()
  assert.equal(p.thirst, 58)
  assert.equal(p.bag.empty, 1)
  assert.ok(!p.bag.water)
  pump()
  assert.equal(p.thirst, 58)
  Object.assign(p, w.at(offset(w.wells[0], 0, 1.35, 0)))
  p.bag = { empty: 2, water: 29, bandage: 4 }
  p.gun = 'hands'
  pump()
  assert.equal(p.thirst, 100)
  assert.equal(p.bag.empty, 1)
  assert.equal(p.bag.water, 30)
  assert.ok(weight(p.bag) <= capacity(p.bag))
  pump()
  assert.equal(p.bag.water, 30)
  drink()
  game.command(p.id, { type: 'use', item: 'empty' })
  assert.equal(p.bag.water, 30)
  assert.equal(p.bag.empty, 1)
})
test('shore fishing checks open water, timing, early pulls and interrupted casts', () => {
  const { game, p, input, advance } = setup()
  const cast = () => game.command(p.id, { type: 'interact', target: 'fish' })
  const getCast = () => p.cast
  const side = game.join('two', 'Other')
  Object.assign(p.bag, { wood: 1, cloth: 1 })
  game.command(p.id, { type: 'buildRod' })
  assert.ok(!p.bag.wood && !p.bag.cloth && p.bag.rod)
  cast()
  assert.ok(!getCast())
  Object.assign(p, w.at({ x: 267, z: 300 }))
  Object.assign(side, w.at({ x: 260, z: 299 }))
  input.yaw = p.yaw = Math.PI / 2
  cast()
  assert.ok(getCast() && game.view(side.id).others[0].cast)
  cast()
  assert.ok(!getCast() && !p.bag.catch)
  cast()
  input.forward = -1
  advance(0.13)
  input.forward = 0
  advance(0.1)
  assert.ok(!getCast())
  cast()
  advance(16)
  assert.ok(!getCast() && !p.bag.catch)
  cast()
  const bite = getCast()!.bite
  while (game.time < bite + 0.1) game.tick()
  assert.equal(findTarget(w, game.view(p.id))?.action, 'Reel in')
  cast()
  assert.equal(p.bag.catch, 1)
  game.command(p.id, { type: 'use', item: 'catch' })
  assert.ok(!p.bag.fish)
  cast()
  game.command(p.id, { type: 'drop', item: 'rod' })
  assert.ok(!getCast())
  assert.equal(p.bag.catch, 1)
})
