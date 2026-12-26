import type { RenderConfig } from '../render/scene.ts'
import type { SavedWorld, Armband } from '../sim/state.ts'
import type { Navigation } from './navigation.ts'
import { SAVE_VERSION } from '../sim/state.ts'
export interface Prefs extends RenderConfig {
  sensitivity: number
  invert: boolean
  volume: number
  muted: boolean
  ambience: number
  reticle: boolean
  prompts: boolean
  touch: boolean
  name: string
  band: Armband
}
export const saveKey = 'greyhaven.solo.v' + SAVE_VERSION
const prefKey = 'greyhaven.preferences'
export const joinKey = 'greyhaven.auth'
export function read<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return JSON.parse(raw) as T
  } catch {
    /* Storage may be disabled or a save file may be unreadable. */
  }
}
export function write(key: string, data: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}
export const defaults: Prefs = {
  sensitivity: 1,
  volume: 0.68,
  ambience: 0.48,
  muted: false,
  invert: false,
  reticle: true,
  prompts: true,
  touch: matchMedia('(pointer:coarse)').matches,
  third: false,
  showFps: false,
  quality: matchMedia('(pointer:coarse)').matches ? 'low' : 'medium',
  fov: 71,
  motion: 0.68,
  name: 'Survivor',
  band: 'Olive',
}
export const prefs: Prefs = { ...defaults, ...read<Partial<Prefs>>(prefKey) }
export function savePrefs() {
  write(prefKey, prefs)
}
export type SoloSave = SavedWorld & { navigation?: Navigation }
export function getSave(): SoloSave | undefined {
  const data = read<SoloSave>(saveKey)
  if (
    data?.version === SAVE_VERSION &&
    data.players?.length === 1 &&
    data.mobs?.length &&
    data.open &&
    data.caches?.length
  )
    return data
}
