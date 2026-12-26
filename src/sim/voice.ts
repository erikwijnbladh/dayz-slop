import type { Player } from './state.ts'
import { CHAT_RANGE } from './state.ts'
import { dist2 } from './math.ts'

// Forty milliseconds of mono PCM per frame. The server prepends its own ID
// for the speaking survivor. The client never chooses a source or audience.
export const VOICE_HZ = 16000
export const VOICE_SAMPLES = 640
export const VOICE_BYTES = VOICE_SAMPLES * 2
export const SPEAKER_BYTES = 36

export function withinEarshot(from: Player, to: Player) {
  return from.id !== to.id && from.hp > 0 && to.hp > 0 && dist2(from, to) <= CHAT_RANGE ** 2
}
