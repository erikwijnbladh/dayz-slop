import type { Loot } from './world.ts'

function item(
  name: string,
  weight: number,
  group: 'Weapon' | 'Ammo' | 'Provision' | 'Medical' | 'Equipment' | 'Material' | 'Signal',
  description: string,
  action: string = 'Use',
) {
  return { name, weight, group, description, action }
}
export const items = {
  rifle: item(
    'Pioneer .308',
    3.65,
    'Weapon',
    'A five-round bolt-action hunting rifle. Accurate, slow and very loud.',
    'Equip',
  ),
  pistol: item(
    'Kestrel 9',
    0.85,
    'Weapon',
    'A compact 9 mm sidearm. Quieter than a rifle at close range.',
    'Equip',
  ),
  carbine: item(
    'AR-16',
    3.3,
    'Weapon',
    'A select-fire patrol carbine. Hold the trigger for automatic fire.',
    'Equip',
  ),
  axe: item(
    'Camp axe',
    1.2,
    'Weapon',
    'A quiet close-range weapon. Equip and use on a tree to gather wood.',
    'Equip',
  ),
  knife: item(
    'Field knife',
    0.28,
    'Weapon',
    'A short, quick blade. Use it to cut rags from spare cloth.',
    'Equip',
  ),
  rounds: item(
    '.308 cartridges',
    0.025,
    'Ammo',
    'Hunting rounds for the Pioneer. Press R to reload.',
    'Reload',
  ),
  nine: item(
    '9 mm cartridges',
    0.014,
    'Ammo',
    'Pistol ammunition for the Kestrel. Press R to reload.',
    'Reload',
  ),
  nato: item(
    '5.56 mm cartridges',
    0.016,
    'Ammo',
    'Rifle ammunition for the AR-16. Press R to reload.',
    'Reload',
  ),
  water: item(
    'Drinking water',
    0.55,
    'Provision',
    'Restores 46 hydration. Keep the empty bottle for the next water pump.',
    'Drink',
  ),
  empty: item(
    'Empty bottle',
    0.05,
    'Provision',
    'Fill with drinking water at a hand pump. Salt water is unsafe.',
    'Refill',
  ),
  rod: item(
    'Fishing rod',
    0.52,
    'Material',
    'Stand at the shore or pier and face open water. Cast with E, then press E when the float dips.',
    'Cast',
  ),
  catch: item('Fresh mackerel', 0.39, 'Provision', 'Grill the fish beside a campfire.', 'Cook'),
  fish: item(
    'Grilled mackerel',
    0.34,
    'Provision',
    'A hot fish supper. Restores 46 energy and 12 warmth.',
    'Eat',
  ),
  beans: item(
    'Baked beans',
    0.42,
    'Provision',
    'A cold meal. Restores 39 energy and 6 hydration.',
    'Eat',
  ),
  peach: item(
    'Tinned peaches',
    0.35,
    'Provision',
    'Packed in juice. Restores 25 energy and 22 hydration.',
    'Eat',
  ),
  bar: item('Oat bar', 0.09, 'Provision', 'A dry snack. Restores 21 energy.', 'Eat'),
  raw: item('Raw venison', 0.4, 'Provision', 'Cook over a campfire before eating.', 'Cook'),
  steak: item(
    'Grilled venison',
    0.35,
    'Provision',
    'A hearty meal. Restores 62 energy and warms you up.',
    'Eat',
  ),
  bandage: item('Bandage', 0.06, 'Medical', 'Stops bleeding and restores 8 health.', 'Bandage'),
  medkit: item(
    'First aid kit',
    0.65,
    'Medical',
    'Stops bleeding and restores 45 health.',
    'Treat wounds',
  ),
  tablets: item(
    'Antibiotics',
    0.03,
    'Medical',
    'Treats infection from contaminated wounds.',
    'Take dose',
  ),
  saline: item('Saline bag', 0.55, 'Medical', 'Restores 46 blood after heavy bleeding.', 'Infuse'),
  coat: item(
    'Field jacket',
    1.3,
    'Equipment',
    'Water-resistant lining slows cooling. Worn automatically.',
    'Worn',
  ),
  pack: item(
    'Expedition pack',
    1.2,
    'Equipment',
    'Raises carrying capacity from 17 to 30 kg. Worn automatically.',
    'Worn',
  ),
  armor: item(
    'Ballistic vest',
    3.5,
    'Equipment',
    'Reduces torso damage by 35%. Worn automatically.',
    'Worn',
  ),
  scope: item(
    'Hunting optic',
    0.46,
    'Equipment',
    'Adds magnification when aiming the Pioneer rifle.',
    'Fitted',
  ),
  cloth: item(
    'Cloth',
    0.09,
    'Material',
    'Two pieces make a bandage. Carry a field knife to cut them.',
    'Craft',
  ),
  wood: item(
    'Split logs',
    1.1,
    'Material',
    'Use matches with two logs to build a fire outside.',
    'Craft',
  ),
  matches: item('Matchbox', 0.05, 'Material', 'Lights a campfire when combined with two logs.', 'Craft'),
  fuel: item('Fuel can', 2.4, 'Material', 'Adds fuel to a nearby utility truck.', 'Refuel'),
  cell: item(
    '12 V battery',
    2.3,
    'Signal',
    'A backup power supply for the Skarn relay. Found at Havn Pier.',
    'Install',
  ),
  coil: item(
    'Tuning coil',
    0.5,
    'Signal',
    'A spare radio component from the barracks at Fort Kald.',
    'Install',
  ),
}
export type Item = keyof typeof items
export type Bag = Partial<Record<Item, number>>
export type Weapon = 'rifle' | 'pistol' | 'carbine' | 'knife' | 'axe' | 'hands'
export type Gun = 'rifle' | 'pistol' | 'carbine'
export type Ammo = 'rounds' | 'nine' | 'nato'
export const slots: Weapon[] = ['rifle', 'pistol', 'carbine', 'axe', 'knife', 'hands']
export const weaponName = (w: Weapon) => (w === 'hands' ? 'Bare hands' : items[w].name)
export const isWeapon = (w: string): w is Weapon => slots.includes(w as Weapon)
export const isGun = (w: Weapon): w is Gun => w === 'rifle' || w === 'pistol' || w === 'carbine'
export const guns = {
  rifle: {
    ammo: 'rounds',
    capacity: 5,
    delay: 1.04,
    reload: 2.6,
    damage: 93,
    range: 255,
    report: 165,
    spread: 0.0008,
  },
  pistol: {
    ammo: 'nine',
    capacity: 12,
    delay: 0.24,
    reload: 1.48,
    damage: 42,
    range: 98,
    report: 77,
    spread: 0.0042,
  },
  carbine: {
    ammo: 'nato',
    capacity: 25,
    delay: 0.115,
    reload: 2.1,
    damage: 49,
    range: 202,
    report: 125,
    spread: 0.0023,
  },
} as const
export const handWeapons = {
  axe: { delay: 0.84, damage: 69, reach: 2.35 },
  knife: { delay: 0.44, damage: 38, reach: 1.79 },
  hands: { delay: 0.42, damage: 19, reach: 1.6 },
}
export const itemKeys = (bag: Bag) =>
  Object.keys(bag).filter((k) => Object.hasOwn(items, k) && (bag[k as Item] ?? 0) > 0) as Item[]
export function weight(bag: Bag) {
  return itemKeys(bag).reduce((sum, k) => sum + items[k].weight * (bag[k] || 0), 0)
}
export const capacity = (bag: Bag) => (bag.pack ? 30 : 17)
export function change(bag: Bag, key: Item, n: number) {
  const count = (bag[key] ?? 0) + n
  if (count < 0) return false
  if (count) bag[key] = count
  else delete bag[key]
  return true
}
export function fits(bag: Bag, k: Item, n: number) {
  const singleton =
    k === 'rod' || items[k].group === 'Equipment' || isWeapon(k) || items[k].group === 'Signal'
  if (singleton && bag[k]) return 0
  return Math.max(
    0,
    Math.min(
      n,
      singleton ? 1 : Infinity,
      Math.floor(((k === 'pack' ? 30 : capacity(bag)) - weight(bag) + 0.0001) / items[k].weight),
    ),
  )
}

export function contents(type: Loot, rng: () => number): Bag {
  const result: Bag = {}
  const pick = (a: Item[]) => a[Math.floor(rng() * a.length)]
  const add = (key: Item, n = 1) => change(result, key, n)
  const chance = (n: number, key: Item, count = 1) => {
    if (rng() < n) add(key, count)
  }
  switch (type) {
    case 'shore':
      return { water: 1, knife: 1, cloth: 1 }
    case 'starter':
      return { rounds: 5, water: 1, bandage: 1, axe: 1 }
    case 'cell':
      return { cell: 1, pack: 1, matches: 1, water: 1 }
    case 'coil':
      return { coil: 1, armor: 1, medkit: 1, nato: 14 }
    case 'medical':
      add('bandage', 2)
      add(pick(['medkit', 'saline', 'tablets']))
      chance(0.5, 'tablets')
      chance(0.4, 'medkit')
      break
    case 'barracks':
      add(pick(['carbine', 'carbine', 'pistol', 'rifle']))
      add('nato', 25)
      chance(0.56, 'armor')
      chance(0.55, 'scope')
      break
    case 'lodge':
      add('rod')
      add('rifle')
      add('rounds', 7)
      chance(0.61, 'scope')
      chance(0.6, 'coat')
      chance(0.33, 'axe')
      break
    case 'store':
      add('water', 2)
      add('beans')
      add('matches')
      chance(0.55, 'pack')
      add('cloth', 2)
      break
    case 'rations':
      add(pick(['peach', 'water', 'bar', 'beans']))
      add(pick(['peach', 'water', 'bar', 'cloth', 'bandage']))
      chance(0.25, 'matches')
      break
    case 'car':
      add(pick(['fuel', 'water', 'bar', 'knife', 'bandage', 'matches']))
      chance(0.25, 'pistol')
      chance(0.47, 'nine', 9)
      break
    case 'shed':
    case 'depot':
      add('fuel')
      add('wood', 2)
      add(pick(['matches', 'axe', 'knife', 'cloth']))
      chance(0.48, 'coat')
      chance(0.33, 'pack')
      break
    case 'radio':
    case 'arms':
      add(pick(['nato', 'rounds', 'nine']), 12)
      chance(0.45, 'bandage')
      chance(0.22, 'pistol')
      chance(0.32, 'scope')
      break
    default:
      add(pick(['bar', 'cloth', 'matches', 'knife', 'water', 'coat', 'pack']))
      add(pick(['beans', 'peach', 'bandage', 'water', 'cloth']))
      chance(0.2, 'pistol')
      chance(0.33, 'nine', 8)
  }
  return result
}
