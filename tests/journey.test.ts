import test from 'node:test'
import assert from 'node:assert/strict'
import type { Weapon, Item } from '../src/sim/items.ts'
import type { Command } from '../src/sim/state.ts'
import type { Point } from '../src/sim/math.ts'
import { readBackup } from '../src/client/backup.ts'
import { Game } from '../src/sim/game.ts'
import { World, relay, dropZone } from '../src/sim/world.ts'
import { distance, bearing } from '../src/sim/math.ts'
import { climate, eyePosition } from '../src/sim/state.ts'
import { findTarget } from '../src/sim/interact.ts'
import { isGun, guns } from '../src/sim/items.ts'

// These routes exercise the real 30 Hz world from spawn using known paths.
// The script aims accurately and knows the map. It never moves the character
// directly, grants items, resets vitals, changes the clock or removes threats.
function survivor(hardcore: boolean) {
  const w = new World()
  const g = new Game(w, hardcore, undefined, 974)
  const p = g.join('solo', 'Scout'),
    input = g.inputs.get(p.id)!
  let run = 0

  const command = (c: Command) => g.command(p.id, c)
  const equip = (weapon: Weapon) => command({ type: 'equip', weapon })
  const use = (item: Item) => command({ type: 'use', item })
  const look = (point: Point) => {
    input.yaw = bearing(p, point)
    input.pitch = -0.1
  }
  const interact = (target: string) => command({ type: 'interact', target })
  function tick(dest?: Point) {
    if (p.bleed && p.bag.bandage) command({ type: 'bandage' })
    if (p.sick && p.bag.tablets) use('tablets')
    if (p.hp < 64 && p.bag.medkit) use('medkit')
    if (p.blood < 52 && p.bag.saline) use('saline')
    if (p.thirst < 52 && p.bag.water) use('water')
    if (p.hunger < (hardcore ? 50 : 54))
      for (const food of ['fish', 'beans', 'bar', 'peach'] as const)
        if (p.bag[food]) {
          use(food)
          break
        }
    const gun = p.gun
    let best = isGun(gun) ? 30 : 6,
      hostile
    for (const m of g.mobs) {
      if (m.kind !== 'infected' || m.hp <= 0) continue
      const d = distance(m, p)
      if (d >= best) continue
      if (!w.clear(eyePosition(p), { x: m.x, y: m.y + 1.53, z: m.z }, g.open, g.cars)) continue
      if (!isGun(gun) && d > 2.5 && !['pursue', 'listen', 'strike'].includes(m.mode)) continue
      best = d
      hostile = m
    }
    input.aim = false
    input.sprint = false
    input.forward = 0
    input.side = 0
    if (hostile) {
      look(hostile)
      input.pitch = Math.atan2(hostile.y + 1.58 - eyePosition(p).y, best)
      if (isGun(gun)) {
        input.aim = true
        if (!p.loaded[gun]) {
          if (!p.bag[guns[gun].ammo]) equip('axe')
          else if (!p.reloading) command({ type: 'reload' })
        } else if (!p.attack && !p.reloading && run % 4 === 0) command({ type: 'fire' })
        if (best < (p.reloading ? 9 : 3)) input.forward = -1
      } else {
        if (best < 2.28 && !p.attack && run % 3 === 0) command({ type: 'fire' })
        if (best < 2.52 || p.stamina < 9) input.forward = -1
      }
    } else if (dest) {
      look(dest)
      input.forward = 1
      input.sprint = p.stamina > 16 && distance(p, dest) > 2
    }
    if (isGun(gun) && !hostile && !p.reloading && p.loaded[gun] < 2 && p.bag[guns[gun].ammo])
      command({ type: 'reload' })
    g.tick()
    run++
    g.events.length = 0
    if (p.hp <= 0) throw Error(p.death)
  }
  function walk(x: number, z: number, r = 0.32) {
    const dest = { x, z },
      end = g.time + distance(p, dest) / 2 + 42
    let last = { x: p.x, z: p.z },
      t = g.time
    while (distance(p, dest) > r) {
      tick(dest)
      if (g.time > end) throw Error('timeout to ' + x + ' ' + z)
      if (g.time > t + 4) {
        if (distance(p, last) < 0.09) throw Error('stuck to ' + x + ' ' + z)
        last = { x: p.x, z: p.z }
        t = g.time
      }
    }
  }
  function take(id: number) {
    const crate = g.caches.find((c) => c.id === id)!
    look(crate)
    const target = findTarget(w, g.view(p.id), 'cache:' + id)
    if (!target) throw Error('loot not reachable ' + id)
    command({ type: 'take', id })
  }
  function door(id: number) {
    if (g.open[id]) return
    look(w.doors[id])
    interact('door:' + id)
    if (!g.open[id]) throw Error('door ' + id)
  }
  function path(data: [number, number][]) {
    for (const [x, z] of data) walk(x, z)
  }
  const stop = (seconds: number) => {
    for (let i = 0; i < 30 * seconds; i++) tick()
  }
  return { w, g, p, input, look, interact, tick, walk, take, door, path, equip, command, use, stop }
}

test('walk from the coast to both components, defend Skarn and loot the relief drop', () => {
  const { w, g, p, look, interact, tick, walk, take, door, path, equip, command } = survivor(false)
  // Collect food and an axe near Brannvik. Follow the road east.
  walk(0, 529)
  take(119)
  walk(0, 525)
  take(105)
  equip('axe')
  path([
    [0, 488],
    [0, 452],
    [0, 404],
    [70, 372],
    [117, 353],
    [176, 300],
    [198, 300],
    [198, 287.6],
  ])
  door(11)
  path([
    [198, 284.5],
    [194, 284.8],
  ])
  take(20)
  assert.ok(p.bag.cell && p.bag.pack)
  // Leave the warehouse. Head to the two barracks in Fort Kald.
  path([
    [198, 284.5],
    [198, 300],
    [103, 300],
    [24, 239],
    [-74, 232],
    [-75, 155],
    [-44, 95],
    [-44, 26],
    [-44, -67],
    [-115, -79],
    [-178, -112],
    [-296, -167],
    [-365, -167],
    [-365, -136],
    [-391, -136],
    [-391, -142.5],
  ])
  door(40)
  path([
    [-391, -145.6],
    [-394.7, -145.3],
  ])
  take(73)
  assert.ok(p.bag.carbine)
  equip('carbine')
  command({ type: 'reload' })
  path([
    [-391, -145.6],
    [-391, -142],
    [-365, -134],
    [-365, -167],
    [-336, -167],
    [-336, -182.41],
  ])
  door(42)
  path([
    [-336, -186.5],
    [-339.51, -185.7],
  ])
  take(77)
  assert.ok(p.bag.coil)
  // Approach from the south and hold position until the parachute lands.
  path([
    [-336, -186.51],
    [-336, -167],
    [-296, -167],
    [-178, -112],
    [-115, -79],
    [-44, -67],
    [-17, -148],
    [-24, -241],
    [-24, -303],
    [-6, -304.8],
  ])
  look(relay)
  interact('relay')
  interact('relay')
  if (!g.signal.end) throw Error('relay offline')
  assert.deepEqual(readBackup(JSON.stringify(g.save()), w), JSON.parse(JSON.stringify(g.save())))
  for (let i = 0; i < 30 * 68; i++) tick()
  if (!g.signal.online) throw Error('defence failed')
  walk(dropZone.x, dropZone.z, 1.75)

  const drop = g.caches.find((c) => c.model === 'airdrop')
  assert.ok(drop?.lands && drop.lands < g.time)
  assert.ok(readBackup(JSON.stringify(g.save()), w))
  const before = p.bag.nato ?? 0
  take(drop.id)
  assert.equal(p.bag.nato, before + 60)
  assert.ok(p.hp > 0 && p.kills >= 8)
  assert.ok(p.walked > 2000)
  assert.ok(g.signal.cell && g.signal.coil && !p.bag.cell && !p.bag.coil)
})

test('survive an entire day from an unarmed start without activating the relay', () => {
  const { w, g, p, input, look, interact, tick, walk, take, door, path, equip, command, use, stop } =
    survivor(true)
  assert.equal(p.gun, 'hands')
  walk(0, 529)
  take(119)
  walk(0, 525)
  take(105)
  equip('axe')
  path([
    [0, 487],
    [-7.6, 487],
  ])
  door(0)
  path([
    [-11, 487],
    [-11, 489.2],
  ])
  take(0)
  path([
    [-11, 487],
    [-7.8, 487],
    [0, 487],
    [0, 475],
    [-5.35, 475],
  ])
  look(w.wells[0])
  interact('well:0')
  path([
    [0, 475],
    [0, 526],
    [8.65, 531.6],
  ])
  stop(2)
  for (let i = 0; i < 3; i++) {
    look({ x: 10, z: 532 })
    interact('tree')
    stop(1.13)
  }
  command({ type: 'buildRod' })
  assert.ok(p.bag.rod && p.bag.matches && p.bag.wood === 2)
  // Follow the southern road and aim the rod out to sea.
  path([
    [0, 532],
    [0, 588],
    [-12, 645],
    [-12, 659],
    [-6, 671],
    [0, 683],
    [0, 698],
  ])
  stop(1)
  for (let i = 0; i < 5; i++) {
    input.yaw = Math.PI
    interact('fish')
    if (!p.cast) throw Error('cast')
    while (g.time < p.cast.bite + 0.35) tick()
    interact('fish')
  }
  assert.equal(p.bag.catch, 5)
  walk(0, 690)
  stop(1)
  input.yaw = 0
  command({ type: 'startFire' })
  assert.ok(g.fires[0])
  for (let i = 0; i < 5; i++) use('catch')
  assert.equal(p.bag.fish, 5)
  // Stay at the beach, then retrace the route to refill at the same hand pump.
  stop(1150)
  assert.ok(p.bag.empty)
  path([
    [0, 683],
    [-6, 671],
    [-12, 659],
    [-12, 645],
    [0, 588],
    [0, 532],
    [0, 475],
    [-5.35, 475],
  ])
  look(w.wells[0])
  interact('well:0')
  assert.equal(p.bag.water, 3)
  path([
    [0, 475],
    [0, 487],
    [-11, 487],
  ])
  look(w.doors[0])
  interact('door:0')
  assert.ok(p.indoors && !g.open[0])
  // Close the shop behind us and shelter there until the next morning.
  stop(1710)
  assert.ok(p.hp > 0 && p.walked > 600 && p.age > 2880)
  assert.ok(p.thirst > 0 && p.hunger > 0 && p.heat > 0)
  assert.equal(p.bag.fish, undefined)
  assert.equal(climate(g.time).day, 2)
  assert.ok(readBackup(JSON.stringify(g.save()), w))
  assert.deepEqual(g.signal, { cell: false, coil: false, end: 0, online: false })
})
