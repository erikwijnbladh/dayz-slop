// Coordinates are in metres. The pier sits above the terrain mesh. These
// footprints drive collision, chart markings and the visible deck.
export const deckHeight = 1.92
export const pier = [
  { x: 240, z: 300, width: 34, depth: 11 },
  { x: 263, z: 298.5, width: 12, depth: 35 },
]
export const cargo = [
  { x: 211, z: 289, color: 0x9a4534, stack: 1 },
  { x: 211, z: 285, color: 0x395c63, stack: 2 },
  { x: 210, z: 311, color: 0x965736, stack: 1 },
  { x: 262, z: 285, color: 0x47604b, stack: 1 },
  { x: 264, z: 313, color: 0xa8482e, stack: 1 },
]
export const crane = { x: 262, z: 291 }
export const cutter = { x: 243, z: 308.6 }
export function onPier(x: number, z: number) {
  if (x < 223 || x > 269) return false
  return (x <= 257 && Math.abs(z - 300) <= 5.5) || (x >= 257 && Math.abs(z - 298.5) <= 17.5)
}
