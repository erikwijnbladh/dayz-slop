import type { Car, Control, Player } from './state.ts'
import type { Vec } from './math.ts'
import { clamp, dir, distance, mix, offset, TAU } from './math.ts'
import type { World } from './world.ts'
import { EXTENT, roadDistance } from './terrain.ts'
import { onPier } from './harbour.ts'
import { eyes } from './state.ts'
import { blockedByTruck, inTruck, trucksOverlap } from './vehicles.ts'

export function move(
  world: World,
  p: Vec,
  open: boolean[],
  dx: number,
  dz: number,
  r: number,
  height: number,
  allowWater = true,
  lift = 0,
  cars: readonly Car[] = [],
) {
  // Separate axes let a person slide along the wall. Limit the step so a low tick
  // rate cannot tunnel through a wall or vehicle barrier.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / Math.max(0.24, r * 0.8)))
  const limit = EXTENT - 10
  for (let i = 0; i < steps; i++) {
    const x = clamp(p.x + dx / steps, -limit, limit),
      z = clamp(p.z + dz / steps, -limit, limit)
    const allowed = (a: number, b: number) => {
      const h = world.ground(a, b)
      if (onPier(a, b) && h > p.y + 0.53) return false
      if (cars.length && blockedByTruck(cars, { x: a, z: b }, r, p)) return false
      return (allowWater || h > 0.05) && !world.blocked(a, b, Math.max(h, -1.23) + lift, r, height, open)
    }
    if (dx && allowed(x, p.z)) p.x = x
    if (dz && allowed(p.x, z)) p.z = z
  }
  p.y = Math.max(world.ground(p.x, p.z), -1.23) + lift
}
export function movePlayer(
  world: World,
  p: Player,
  input: Control,
  dt: number,
  open: boolean[],
  vehicles: Car[],
) {
  p.yaw = input.yaw
  p.pitch = input.pitch
  if (p.car >= 0) return
  const wet = world.ground(p.x, p.z) < -0.95
  p.swimming = wet
  p.stance = wet ? 'stand' : input.stance
  const sprint =
    input.sprint &&
    input.forward > 0 &&
    p.stance === 'stand' &&
    !p.exhausted &&
    !input.aim &&
    !p.reloading &&
    !wet
  p.aim = input.aim && !wet
  const speed =
    (wet ? 1.84 : p.stance === 'prone' ? 1.04 : p.stance === 'crouch' ? 2.04 : sprint ? 6.85 : 3.72) *
    (p.aim ? 0.58 : 1) *
    (p.hp < 22 ? 0.74 : 1) *
    (input.forward < 0 ? 0.77 : 1)
  const moving = Math.hypot(input.forward, input.side)
  const mult = (dt * speed) / Math.max(1, moving)
  const origin = { x: p.x, z: p.z }
  const dest = offset(origin, p.yaw, mult * input.side, mult * input.forward)
  if (p.jump > 0 || p.vy > 0) {
    p.vy -= 11.5 * dt
    p.jump = Math.max(0, p.jump + p.vy * dt)
    if (p.jump === 0) p.vy = 0
  }
  move(world, p, open, dest.x - p.x, dest.z - p.z, 0.33, eyes(p) + 0.13, true, p.jump, vehicles)
  const amount = distance(origin, p)
  p.walked += amount
  p.moving = amount / Math.max(0.001, dt)
  if (sprint && p.moving > 2) p.stamina = clamp(p.stamina - 7.9 * dt, 0, 100)
  else if (!p.jump) p.stamina = clamp(p.stamina + dt * (moving ? 7 : 13), 0, 100)
  if (p.stamina < 1) p.exhausted = true
  if (p.stamina > 21) p.exhausted = false
}
export function drive(
  world: World,
  car: Car,
  input: Control,
  dt: number,
  open: boolean[],
  vehicles: Car[],
  pedestrians: Player[],
) {
  const onRoad = roadDistance(car.x, car.z) < 4
  const accel = car.fuel > 0 ? input.forward : 0
  const top = onRoad ? 22 : 12.5
  const braking = Math.sign(accel) * Math.sign(car.speed) < 0
  car.speed = mix(
    car.speed,
    accel > 0 ? top : accel < 0 ? -7 : 0,
    1 - Math.exp(-dt * (braking ? 1.72 : accel ? 0.6 : 1.55)),
  )
  if (Math.abs(car.speed) < 0.04) car.speed = 0
  const yaw = car.yaw + input.side * dt * 1.52 * clamp(car.speed / 3, -1, 1)
  const v = dir(yaw, 0)
  const ahead = car.speed * dt + Math.sign(car.speed) * 1.48
  const x = car.x + v.x * ahead,
    z = car.z + v.z * ahead
  const y = world.ground(x, z)
  const proposed = { ...car, yaw, x: car.x + v.x * car.speed * dt, z: car.z + v.z * car.speed * dt }
  const obstacle = vehicles.some((other) => other.id !== car.id && trucksOverlap(proposed, other))
  const pedestrian = pedestrians.find(
    (person) => inTruck(proposed, person, 0.32) && !inTruck(car, person, 0.32),
  )
  let impact = 0
  if (
    obstacle ||
    pedestrian ||
    y < 0.3 ||
    Math.abs(y - car.y) > 1.5 ||
    world.blocked(x, z, y, 0.99, 1.8, open)
  ) {
    impact = Math.abs(car.speed)
    car.speed = 0
  } else {
    car.yaw = yaw % TAU
    car.x = proposed.x
    car.z = proposed.z
    car.y = world.ground(car.x, car.z)
    car.fuel = clamp(car.fuel - dt * (0.09 + Math.abs(car.speed) * 0.029), 0, 100)
  }
  return { impact, pedestrian }
}
export function exitSpot(world: World, car: Car, open: boolean[], vehicles: Car[]) {
  for (const [x, z] of [
    [-1.8, 0],
    [1.8, 0],
    [0, -3.3],
    [0, 3.3],
    [-2.65, -2.8],
    [2.65, 2.8],
  ]) {
    const p = world.at(offset(car, car.yaw, x, z))
    if (
      p.y > -0.6 &&
      !blockedByTruck(vehicles, p, 0.35) &&
      !world.blocked(p.x, p.z, p.y, 0.41, 1.82, open) &&
      world.clear({ ...car, y: car.y + 1.26 }, { ...p, y: p.y + 1.35 }, open)
    )
      return p
  }
  return null
}
