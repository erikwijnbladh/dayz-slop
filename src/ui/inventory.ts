import { $, button, escapeText, icon, key } from './icons.ts'
import type { Icon } from './icons.ts'
import { frame } from './menu.ts'
import { STASH_LIMIT } from '../sim/state.ts'
import type { View, Player } from '../sim/state.ts'
import { capacity, itemKeys, items, slots, weight } from '../sim/items.ts'
import type { Item, Weapon } from '../sim/items.ts'
import { distance } from '../sim/math.ts'

const symbols: Partial<Record<Item, Icon>> = {
  knife: 'PocketKnife',
  axe: 'Axe',
  matches: 'Flame',
  fuel: 'Fuel',
  peach: 'Apple',
  bar: 'Cookie',
  water: 'Milk',
  empty: 'Milk',
  rod: 'Spool',
  catch: 'Fish',
  fish: 'Fish',
  beans: 'Utensils',
  coat: 'Shirt',
  pack: 'Backpack',
  armor: 'Shield',
  scope: 'Crosshair',
  tablets: 'Pill',
  saline: 'Syringe',
  wood: 'Trees',
  bandage: 'Bandage',
  medkit: 'Cross',
  cell: 'Battery',
  coil: 'Cable',
  steak: 'Beef',
  raw: 'Beef',
  cloth: 'Box',
}
const silhouettes: Partial<Record<Item, string>> = {
  rifle:
    'M2 28L21 18L25 18L33 13L38 13L38 10L47 10L47 13L74 13L74 15L50 16L38 21L31 21L31 25L26 27L23 24L19 25L6 35Z M24 22L29 21L29 24L26 25Z',
  pistol: 'M14 11H62L63 20L47 21L43 27L32 27L30 37H17L21 21H14Z M34 22L33 25H41L43 21Z',
  carbine:
    'M1 17L11 14L18 15L24 12L27 12L27 8L37 8L37 11L57 11L57 13L76 13L76 16L58 17L57 20L41 20L44 33L35 35L32 22L27 22L24 32L18 32L20 21L14 21L4 29L1 29Z',
}
export function itemIcon(k: Item) {
  const shape = silhouettes[k]
  if (shape)
    return `<svg class="icon weapon-icon" viewBox="0 0 78 44" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="${shape}"/></svg>`
  if (items[k].group === 'Ammo')
    return `<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 19V8l2-4 2 4v11z M10 19V5l2-4 2 4v14z M17 19V8l2-4 2 4v11z M3 20h4v2H3zm7 0h4v2h-4zm7 0h4v2h-4z"/></svg>`
  return icon(symbols[k] ?? 'Package')
}
export const meters: [
  keyof Pick<Player, 'hp' | 'blood' | 'thirst' | 'hunger' | 'heat'>,
  string,
  Icon,
][] = [
  ['hp', 'Health', 'HeartPulse'],
  ['blood', 'Blood', 'Droplets'],
  ['thirst', 'Hydration', 'Droplet'],
  ['hunger', 'Energy', 'Apple'],
  ['heat', 'Warmth', 'Thermometer'],
]
function vitals(p: Player) {
  return meters
    .map(
      ([prop, label, glyph]) => `
    <div title="${label}" class="stat ${p[prop] < 25 ? 'critical' : ''}">
      ${icon(glyph)}<span>${label}</span><b>${Math.ceil(p[prop])}</b><div class="meter"><div style="width:${p[prop]}%"></div></div>
    </div>`,
    )
    .join('')
}
function tile(item: Item, n: number, selected: boolean, equipped: boolean, source: 'cache' | 'pack') {
  const meta = items[item]
  return `<button data-action="inspect" data-key="${item}" data-source="${source}" aria-pressed="${selected}" class="item ${selected ? 'selected' : ''} ${equipped ? 'worn' : ''}">
    <span class="item-badge">${itemIcon(item)}</span>
    <span class="item-title">${meta.name}<small>${meta.group}${equipped ? ' · equipped' : ''}</small></span>
    <b>×${n}</b></button>`
}
export class Inventory {
  container: number | null = null
  selected: Item | null = null
  source: 'cache' | 'pack' = 'pack'
  signature = ''
  lastStats = ''
  open(v: View, id?: number) {
    this.selected = null
    this.source = id === undefined ? 'pack' : 'cache'
    this.container = id ?? null
    this.signature = ''
    this.render(v)
  }
  render(v: View) {
    const p = v.player,
      c = v.caches.find((c) => c.id === this.container && distance(p, c) < 5.4)
    const stash = c?.model === 'stash'
    const keys = itemKeys(p.bag),
      loot = c ? itemKeys(c.bag) : []
    const nearFire = v.fires.some((f) => distance(f, p) < 3.1)
    const stats = meters.map(([k]) => Math.ceil(p[k])).join('/')
    const wet = Math.round(p.wet) + '% wet'
    const sig = JSON.stringify([
      p.bag,
      p.gun,
      c?.id,
      c?.bag,
      this.selected,
      this.source,
      p.loaded,
      nearFire,
      p.bleed,
      p.sick,
      p.indoors,
    ])
    if (this.signature === sig) {
      const exposure = $('#exposure')
      if (exposure && exposure.textContent !== wet) exposure.textContent = wet
      const status = $('#pack-stats')
      if (status && stats !== this.lastStats) {
        status.innerHTML = vitals(p)
        this.lastStats = stats
      }
      return
    }
    this.lastStats = stats
    const lastTop = $('#modal .pack-list')?.scrollTop ?? 0
    const lastLoot = $('#modal .loot-list')?.scrollTop ?? 0
    const scroll = $('#modal .panel-body')?.scrollTop ?? 0
    this.signature = sig
    if (!this.selected || !(this.source === 'cache' ? loot : keys).includes(this.selected)) {
      this.source = loot.length ? 'cache' : 'pack'
      this.selected = loot[0] ?? keys[0] ?? null
    }
    const k = this.selected,
      other = this.source === 'cache'
    const count = k ? ((other ? c?.bag : p.bag)?.[k] ?? 0) : 0
    const carry = weight(p.bag),
      max = capacity(p.bag)
    const actions = () =>
      !k
        ? ''
        : other
          ? button('take', 'Take', 'ArrowDown', 'primary') +
            (count > 1 ? button('take-one', 'Take one') : '')
          : stash
            ? button('store', 'Store', 'Package', 'primary') +
              (count > 1 ? button('store-all', 'Store all') : '')
            : (items[k].group === 'Equipment'
                ? ''
                : button(
                    'use',
                    items[k].action,
                    items[k].group === 'Weapon' ? 'Crosshair' : 'Check',
                    'primary',
                  )) +
              button('drop', 'Drop', 'ArrowDown') +
              (count > 1 ? button('drop-all', 'Drop all') : '')
    const recipes = [
      ['Bandage', '2 cloth + knife', 'make-cloth', (p.bag.cloth ?? 0) >= 2 && p.bag.knife],
      ['Campfire', '2 logs + matches', 'make-fire', (p.bag.wood ?? 0) >= 2 && p.bag.matches],
      ['Wooden stash', '3 logs + 1 cloth', 'make-stash', (p.bag.wood ?? 0) >= 3 && p.bag.cloth],
      ['Fishing rod', '1 log + 1 cloth', 'make-rod', p.bag.wood && p.bag.cloth && !p.bag.rod],
      ['Cook food', 'Venison or fish + fire', 'make-meat', (p.bag.raw || p.bag.catch) && nearFire],
    ] as const
    frame(
      stash ? 'Stash' : c ? 'Search' : 'Inventory',
      stash ? 'Package' : c ? 'Search' : 'Backpack',
      `
      <div id="pack-stats">${vitals(p)}</div>
      <div class="pack-grid ${c ? 'searching' : ''}">
        <section>
          <div class="pack-title"><h4>Backpack</h4><span>${carry.toFixed(1)} / ${max} kg</span></div>
          <div class="meter"><div style="width:${(carry / max) * 100}%"></div></div>
          <div class="pack-list">${keys.map((i) => tile(i, p.bag[i]!, !other && k === i, p.gun === i || items[i].group === 'Equipment', 'pack')).join('') || '<p>Your pack is empty.</p>'}</div>
        </section>
        <section class="secondary">
        <div class="field">
        ${
          c
            ? `
          <div class="pack-title"><h4>${escapeText(c.label)}</h4>${stash ? '<span>' + weight(c.bag).toFixed(1) + ' / ' + STASH_LIMIT + ' kg</span>' : ''}</div>
          <div class="pack-list loot-list">${loot.map((i) => tile(i, c.bag[i]!, other && k === i, false, 'cache')).join('') || '<p>Nothing left here.</p>'}</div>
          ${loot.length ? button('take-all', 'Take all', 'Package', 'small-action', key('T')) : stash ? button('dismantle', 'Dismantle empty stash', 'Wrench', 'small-action') : ''}
          ${stash ? '<p class="note">Select gear on the left to store it. Anyone can open this stash.</p>' : ''}
        `
            : `<div class="pack-title"><h4>Fieldcraft</h4></div>
          <div class="recipes">${recipes.map(([name, req, id, ready]) => `<button class="item" data-action="${id}" ${ready ? '' : 'disabled'}>${icon('Wrench')}<span class="item-title">${name}<small>${req}</small></span>${icon('ChevronRight')}</button>`).join('')}</div>
          <p class="note">${p.bleed ? 'Bleeding · Bandage your wounds.' : p.sick ? 'Infection · Use antibiotics.' : p.indoors ? 'Sheltered from the rain.' : 'Exposure · <span id="exposure">' + wet + '</span>'}</p>
          ${button('guide', 'Field manual', 'BookOpen', 'small-action')}`
        }
        </div>
          <div class="detail">${
            k
              ? `
            <div class="pack-title"><h3>${items[k].name}</h3><span>${Math.round(items[k].weight * 1000)} g</span></div>
            <p>${items[k].description}</p>
            <div class="actions">${actions()}</div>
            `
              : '<p>Scavenge buildings, bags and abandoned vehicles for supplies.</p>'
          }
          </div>
        </section>
      </div>
      <footer class="shortcut-bar"><span>${key('Tab')} Close</span>
      <span>${key('B')} Bandage</span>
      <span class="opt">Double-click to ${other ? 'take' : stash ? 'store' : 'use'}</span>
      ${k && slots.indexOf(k as Weapon) >= 0 ? '<span>Quick slot ' + key(String(slots.indexOf(k as Weapon) + 1)) + '</span>' : ''}
      </footer>
    `,
      'inventory',
    )
    $('#modal .pack-list').scrollTop = lastTop
    $('#modal .panel-body').scrollTop = scroll
    if (c) $('#modal .loot-list').scrollTop = lastLoot
  }
}
