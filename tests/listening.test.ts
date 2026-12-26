import test from 'node:test'
import assert from 'node:assert/strict'
import { withinEarshot } from '../src/sim/voice.ts'
import { Game } from '../src/sim/game.ts'
import { World } from '../src/sim/world.ts'
import { offset } from '../src/sim/math.ts'
import { Tracks, spatial, engineSound } from '../src/client/listening.ts'
import type { Footfall } from '../src/client/listening.ts'

const w = new World()
function setup() {
  const g = new Game(w, false, undefined, 132)
  g.mobs = []
  const p = g.join('a', 'Alma')
  const peer = g.join('b', 'Victor')
  Object.assign(peer, w.at({ x: 4, z: p.z }), { moving: 4 })
  const view = () => g.view(p.id)
  return { g, p, peer, view }
}

test('footsteps follow actual movement and stop at rest, behind the wheel and beyond earshot', () => {
  const { g, p, peer, view } = setup()
  const tracks = new Tracks()
  const samples: Footfall[] = []
  const listen = () => tracks.update(view(), w, (s) => samples.push(s))
  listen()
  g.time += 0.16
  peer.z -= 0.56
  listen()
  listen()
  assert.equal(samples.length, 1)
  assert.ok(samples[0].pan > 0.8)
  for (let i = 0; i < 10; i++) {
    g.time += 0.1
    listen()
  }
  assert.equal(samples.length, 1)
  peer.car = 0
  for (let i = 0; i < 10; i++) {
    g.time += 0.1
    peer.z -= 0.6
    listen()
  }
  peer.car = -1
  peer.x = p.x - 12
  peer.stance = 'crouch'
  for (let i = 0; i < 12; i++) {
    g.time += 0.1
    peer.z += 0.41
    listen()
  }
  assert.equal(samples.length, 1)
  peer.stance = 'stand'
  peer.moving = 6.5
  g.time += 0.1
  listen()
  peer.z += 0.65
  g.time += 0.1
  listen()
  assert.equal(samples.length, 2)
  assert.ok(samples[1].pan < -0.8)
  assert.ok(samples[1].volume < samples[0].volume)
})
test('a closed door muffles nearby footsteps and turning around swaps ears', () => {
  const { g, p, view } = setup()
  const d = w.doors[0]
  const yaw = w.houses[0].yaw
  Object.assign(p, w.at(offset(d, yaw, 0, -1.5)), { yaw: yaw - Math.PI / 2 })
  const source = w.at(offset(d, yaw, 0, 1.5))
  source.y += 0.5
  const closed = spatial(view(), w, source, 24)
  g.open[0] = true
  const heard = spatial(view(), w, source, 24)
  assert.ok(heard.gain > closed.gain * 3)
  assert.ok(heard.pan > 0.8)
  p.yaw += Math.PI
  assert.ok(spatial(view(), w, source, 24).pan < -0.8)
  assert.equal(spatial(view(), w, source, 2).gain, 0)
})
test('an occupied truck sounds from its position and changes pitch with speed', () => {
  const { g, p, peer, view } = setup()
  const car = g.cars[0]
  Object.assign(car, w.at({ x: -7, z: p.z }))
  assert.equal(engineSound(view(), w, car), undefined)
  car.driver = peer.id
  const stopped = engineSound(view(), w, car)!
  assert.ok(stopped.pan < -0.8)
  car.speed = 16
  assert.ok(engineSound(view(), w, car)!.frequency > stopped.frequency)
  p.car = car.id
  assert.equal(engineSound(view(), w, car)?.pan, 0)
  p.car = -1
  car.fuel = 0
  assert.equal(engineSound(view(), w, car), undefined)
})

test('proximity voice ends outside the boundary, on death and for the speaker', () => {
  const { p, peer } = setup()
  Object.assign(peer, { x: p.x + 40, z: p.z })
  assert.ok(withinEarshot(p, peer))
  assert.ok(!withinEarshot(p, p))
  peer.x += 0.1
  assert.ok(!withinEarshot(p, peer))
  peer.x = p.x
  peer.hp = 0
  assert.ok(!withinEarshot(p, peer))
  assert.ok(!withinEarshot(peer, p))
})
