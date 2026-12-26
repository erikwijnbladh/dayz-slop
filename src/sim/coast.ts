import type { Cache, Car, Mob, Player, SavedWorld } from './state.ts'
import type { World } from './world.ts'
import type { Point } from './math.ts'
import { bearing, distance, dist2, offset } from './math.ts'
import { places } from './terrain.ts'
import { blockedByTruck } from './vehicles.ts'
import { contents } from './items.ts'

// Each landing faces a named place. The beach, sign and bag retain the
// same relationship whichever way the coastline bends.
function landing(name: string, x: number, z: number, inland: string) {
  const target = places.find((p) => p.name === inland)!
  const base = { x, z },
    yaw = bearing(base, target)
  return {
    ...base,
    name,
    yaw,
    target,
    range: Math.round(distance(base, target)),
    boat: offset(base, yaw, 2.85, 6),
    bag: offset(base, yaw, 0.34, 5.25),
    sign: offset(base, yaw, -2.18, 7.8),
  }
}
export const landings = [
  landing('West Strand', -688, -87, 'Moss Glen'),
  landing('Tern Beach', -642, 215, 'Larch Farm'),
  landing('Seal Point', -177, -660, 'Nyland'),
  landing('North Sands', 255, -621, 'Northwatch'),
  landing('Lantern Bay', 636, 114, 'Lowlight'),
  landing('Iron Beach', 335, 175, 'Holt Works'),
  landing('South Quay', 232, 396, 'Havn Pier'),
  landing('Gull Spit', 78, 704, 'Brannvik'),
]
export const nearbyLanding = (p: Point) => landings.find((l) => dist2(p, l) < 28 ** 2)

// Beach bags were appended to the fixed caches after the first version.
// Only expand an intact earlier layout, leaving all existing IDs, loot,
// dynamic items and the saved random sequence untouched.
export function addBeachBags(data: SavedWorld, w: World) {
  const first = w.crates.findIndex((c) => c.kind === 'shore')
  if (first < 0 || data.caches.length < first || data.caches[first]?.model === 'static') return
  const extra = w.crates.slice(first).map((c): Cache => ({
    id: c.id,
    x: c.x,
    y: c.y,
    z: c.z,
    label: c.label,
    model: 'static',
    expires: 0,
    bag: contents('shore', () => 0),
  }))
  data.caches.splice(first, 0, ...extra)
}

// A parked truck can occupy the normal spot. Try open sand on either side
// and penalise recent deaths, nearby infected, and other living survivors.
// Retain a little variety when the island has several equally safe beaches.
export function chooseShore(
  w: World,
  open: boolean[],
  cars: Car[],
  mobs: Mob[],
  players: Player[],
  caches: Cache[],
  rng: () => number,
  previous?: Point,
) {
  let best = -Infinity
  let chosen = landings[0],
    position = w.at(chosen)
  const bodies = caches.filter((c) => c.model === 'corpse')
  for (const site of landings) {
    const variety = rng() * 12
    for (const side of [0, -1.7, 1.7, -3.6, 3.6]) {
      const p = w.at(offset(site, site.yaw, side, 0))
      if (p.y < 0.24 || w.blocked(p.x, p.z, p.y, 0.5, 2, open) || blockedByTruck(cars, p, 0.65)) continue
      let score = variety - Math.abs(side) * 1.5
      if (previous && dist2(previous, p) < 155 ** 2) score -= 1500
      for (const q of players) if (q.hp > 0) score -= Math.max(0, 125 - distance(q, p)) * 2
      for (const b of bodies) score -= Math.max(0, 85 - distance(b, p))
      for (const m of mobs)
        if (m.kind === 'infected' && m.hp > 0) score -= Math.max(0, 48 - distance(m, p)) * 5
      if (score > best) {
        best = score
        chosen = site
        position = p
      }
    }
  }
  return { position, yaw: bearing(position, chosen.bag) }
}
