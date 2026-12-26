import type { Point } from '../sim/math.ts'
import { EXTENT } from '../sim/terrain.ts'

export const PIN_LIMIT = 8
export const PIN_LENGTH = 24
export interface Note extends Point {
  label: string
}
export interface Navigation {
  waypoint?: Point
  notes: Note[]
}
// Multiplayer notes are browser-local. Never include marks in another player's
// view or chat. Solo notes travel with the rest of the solo world.
export function isNavigation(value: unknown): value is Navigation {
  if (!value || typeof value !== 'object') return false
  const chart = value as Navigation
  const valid = (p: Point) =>
    p &&
    Number.isFinite(p.x) &&
    Math.abs(p.x) <= EXTENT &&
    Number.isFinite(p.z) &&
    Math.abs(p.z) <= EXTENT
  return (
    (chart.waypoint === undefined || valid(chart.waypoint)) &&
    Array.isArray(chart.notes) &&
    chart.notes.length <= PIN_LIMIT &&
    chart.notes.every(
      (n) => valid(n) && typeof n.label === 'string' && n.label.trim() && n.label.length <= PIN_LENGTH,
    )
  )
}
export function chartPoint(point: Point) {
  return {
    x: Math.max(-EXTENT, Math.min(EXTENT, point.x)),
    z: Math.max(-EXTENT, Math.min(EXTENT, point.z)),
  }
}
