import { traceAttack } from './aim.ts'
import { clamp, dist2, distance, offset, random } from './math.ts'
import type { Point, Vec } from './math.ts'
import { World, relay, dropZone } from './world.ts'
import { addBeachBags, chooseShore } from './coast.ts'
import { spawn } from './terrain.ts'
import {
  change,
  capacity,
  contents,
  fits,
  guns,
  handWeapons,
  isGun,
  isWeapon,
  itemKeys,
  items,
  weight,
  weaponName,
} from './items.ts'
import type { Bag, Item, Weapon } from './items.ts'
import {
  climate,
  eyePosition,
  freshSurvivor,
  idle,
  publicPlayer,
  SAVE_VERSION,
  STEP_TIME,
  RELAY_SECONDS,
  RELAY_RADIUS,
  FLIGHT_SECONDS,
  STASH_LIMIT,
  HOOK_WINDOW,
} from './state.ts'
import type {
  Animal,
  Armband,
  Cache,
  Car,
  Command,
  Control,
  Fire,
  Message,
  Mob,
  Player,
  SavedWorld,
  Signal,
  View,
} from './state.ts'
import { creature, populate, sound, updateMob, separate } from './ai.ts'
import type { Brain } from './ai.ts'
import { blockedByTruck, inTruck } from './vehicles.ts'
import { drive, exitSpot, movePlayer } from './movement.ts'
import { findTarget, castPoint } from './interact.ts'

export class Game {
  world: World
  time = 0
  nextId = 10000
  rng: ReturnType<typeof random>
  hardcore: boolean
  signal: Signal = { cell: false, coil: false, end: 0, online: false }
  open: boolean[]
  players = new Map<string, Player>()
  inputs = new Map<string, Control>()
  mobs: Mob[] = []
  caches: Cache[] = []
  cars: Car[] = []
  fires: Fire[] = []
  events: Message[] = []
  constructor(
    world: World,
    hardcore = false,
    save?: SavedWorld,
    seed = Math.floor(Math.random() * 2 ** 31),
  ) {
    this.world = world
    this.rng = random(save?.seed ?? seed)
    this.hardcore = save?.hardcore ?? hardcore
    this.open = world.doors.map(() => false)
    if (save) {
      if (save.version !== SAVE_VERSION || save.open.length !== world.doors.length)
        throw Error('This save needs a different game version.')
      addBeachBags(save, world)
      this.time = save.time
      this.open = save.open
      this.caches = save.caches
      this.cars = save.cars
      this.fires = save.fires
      this.signal = save.signal
      this.mobs = save.mobs
      this.nextId = save.nextId
      for (const player of save.players) this.players.set(player.id, player)
      return
    }
    const rng = this.rng
    for (const c of world.crates) {
      this.caches.push({
        x: c.x,
        y: c.y,
        z: c.z,
        id: c.id,
        label: c.label,
        bag: contents(c.kind, rng),
        expires: 0,
        model: 'static',
      })
    }
    this.mobs = populate(world, rng, this.open, hardcore)
    for (const [x, z, yaw] of [
      [4.8, 446, 0],
      [153, 295, Math.PI / 2],
      [-263, 246, Math.PI / 2],
      [-63, 30, -Math.PI / 2],
      [321, -62, 0],
      [-367, -172, Math.PI / 2],
    ]) {
      const car = world.at({ x, z })
      this.cars.push({
        ...car,
        id: this.cars.length,
        driver: '',
        yaw,
        speed: 0,
        fuel: this.cars.length ? 16 : 47,
      })
    }
  }
  save(): SavedWorld {
    return {
      version: SAVE_VERSION,
      seed: this.rng.state(),
      time: this.time,
      hardcore: this.hardcore,
      open: this.open,
      caches: this.caches,
      cars: this.cars,
      signal: this.signal,
      fires: this.fires,
      players: [...this.players.values()],
      mobs: this.mobs,
      nextId: this.nextId,
    }
  }
  private arrive(id: string, name: string, band?: Armband, coast = false, previous?: Point) {
    const active = Array.from(this.inputs.keys(), (key) => this.players.get(key)!)
    // Friends who connect at the beginning can set off together. Later
    // arrivals and respawns fan out instead of feeding a single spawn point.
    if (
      !coast &&
      !previous &&
      this.time < 45 &&
      active.length < 3 &&
      !this.mobs.some((m) => m.kind === 'infected' && m.hp > 0 && dist2(m, spawn) < 34 ** 2)
    ) {
      const start = active.length
        ? this.world.freeSpot(spawn, this.rng, 9, this.open)
        : this.world.at(spawn)
      if (!blockedByTruck(this.cars, start, 0.5))
        return freshSurvivor(id, name, start, this.hardcore, band)
    }
    const { position, yaw } = chooseShore(
      this.world,
      this.open,
      this.cars,
      this.mobs,
      active,
      this.caches,
      this.rng,
      previous,
    )
    const p = freshSurvivor(id, name, position, this.hardcore, band)
    p.yaw = yaw
    p.pitch = -0.14
    return p
  }
  join(id: string, name: string, band?: Armband, coast = false) {
    let p = this.players.get(id)
    if (!p) {
      p = this.arrive(id, name, band, coast)
      this.players.set(id, p)
    }
    p.name = name
    p.band = band ?? p.band ?? 'Olive'
    this.inputs.set(id, { ...idle(p.yaw, p.pitch), stance: p.stance })
    return p
  }
  leave(id: string) {
    const p = this.players.get(id)
    if (p) {
      this.exit(p, true)
      p.moving = 0
      p.aim = false
      p.waving = 0
      delete p.cast
    }
    this.inputs.delete(id)
  }
  view(id: string): View {
    const p = this.players.get(id)!
    const others: View['others'] = []
    for (const other of this.inputs.keys()) {
      if (other === id) continue
      const peer = this.players.get(other)!
      if (dist2(p, peer) < 320 ** 2) others.push(publicPlayer(peer))
    }
    const animals: Animal[] = []
    for (const m of this.mobs) {
      if (dist2(p, m) > 270 ** 2 || (m.mode === 'dead' && m.timer < 115)) continue
      const { x, y, z, id, mode, kind, yaw, timer, hp, speed, skin, hit } = m
      animals.push({ x, y, z, id, mode, kind, yaw, timer, hp, speed, skin, hit })
    }
    const caches: Cache[] = []
    for (const c of this.caches) {
      // Only nearby players receive an inventory. Supply drops still appear
      // on everyone's map, and parcels remain visible out to their draw range.
      const d = dist2(p, c)
      if (c.model !== 'airdrop' && d >= (c.model === 'static' ? 12 ** 2 : 94 ** 2)) continue
      caches.push(d < 6 ** 2 && (!c.lands || c.lands <= this.time) ? c : { ...c, bag: {} })
    }
    return {
      player: p,
      others,
      animals,
      caches,
      time: this.time,
      open: this.open,
      cars: this.cars,
      fires: this.fires,
      signal: this.signal,
      hardcore: this.hardcore,
      onlineCount: this.inputs.size,
    }
  }
  emit(m: Message) {
    this.events.push(m)
  }
  notice(p: Player, text: string, kind: Message['kind'] = 'notice') {
    this.emit({ kind, x: p.x, z: p.z, target: p.id, text })
  }
  private dropBag(p: Vec, label: string, bag: Bag, model: Cache['model'], ttl = 780) {
    this.caches.push({
      id: this.nextId++,
      label,
      model,
      bag,
      x: p.x,
      // Keep loose gear within reach of swimmers, even in deep water.
      y: Math.max(0, p.y),
      z: p.z,
      expires: this.time + ttl,
    })
  }
  private kill(p: Player, reason: string) {
    if (p.death) return
    this.exit(p, true)
    p.hp = 0
    p.death = reason
    p.moving = 0
    p.reloading = 0
    p.attack = 0
    p.waving = 0
    delete p.cast
    p.swimming = false
    p.light = false
    p.aim = false
    for (const gun of ['rifle', 'pistol', 'carbine'] as const)
      change(p.bag, guns[gun].ammo, p.loaded[gun])
    this.dropBag(p, p.name + '’s belongings', p.bag, 'corpse', 1200)
    p.bag = {}
    p.loaded = { rifle: 0, carbine: 0, pistol: 0 }
    this.emit({ kind: 'notice', x: p.x, z: p.z, text: p.name + ' died · ' + reason })
  }
  private damage(p: Player, damage: number, reason: string, pos: Point, bleed: boolean, head = false) {
    if (p.hp <= 0 || p.safe > 0) return
    const amount = p.bag.armor && !head ? damage * 0.65 : damage
    p.hp = clamp(p.hp - amount, 0, 100)
    p.lastHit = this.time
    delete p.cast
    p.reloading = 0
    p.blood = Math.max(0, p.blood - amount * 0.34)
    if (bleed) p.bleed = Math.min(3, p.bleed + 1)
    this.emit({ kind: 'hurt', target: p.id, x: pos.x, z: pos.z })
    if (p.hp <= 0 || p.blood <= 0) this.kill(p, reason)
  }
  private woundMob(m: Mob, p: Player, damage: number, head = false) {
    if (m.hp <= 0) return
    m.hp -= damage
    m.hit = 0.19
    const dead = m.hp <= 0
    if (dead) {
      m.hp = 0
      m.mode = 'dead'
      m.timer = 120
      m.speed = 0
      if (m.kind === 'deer') {
        this.dropBag(m, 'Deer carcass', { raw: 2 }, 'stag', 114)
      } else {
        p.kills++
        if (this.rng() < 0.45)
          this.dropBag(m, 'Torn pockets', { [this.rng() < 0.6 ? 'cloth' : 'bar']: 1 }, 'parcel', 110)
      }
    } else if (m.kind === 'infected') {
      m.mode = 'pursue'
      m.target = p.id
      m.memory = this.time + 10
      m.goal = { x: p.x, z: p.z }
      m.timer = 0.34
    }
    this.emit({ kind: dead ? 'kill' : 'hit', target: p.id, x: m.x, z: m.z, head })
  }
  private shoot(p: Player) {
    if (p.attack > 0 || p.reloading || p.car >= 0 || p.swimming || p.hp <= 0) return
    p.waving = 0
    delete p.cast
    const gun = p.gun,
      gunShot = isGun(gun)
    const w = gunShot ? guns[gun] : null
    const hand = gunShot ? null : handWeapons[gun]
    let spread = 0
    if (gunShot && w) {
      if (p.loaded[gun] <= 0) {
        p.attack = 0.34
        this.notice(p, 'Empty · R to reload', 'dry')
        return
      }
      p.loaded[gun]--
      spread = w.spread + (p.aim ? 0 : 0.008) + (p.moving > 2 ? 0.015 : 0)
      sound(this.mobs, p, w.report, this.time)
      p.attack = w.delay
    } else if (hand) {
      if (p.stamina < 6) {
        delete p.leftJab
        this.notice(p, 'Too tired to swing')
        p.attack = 0.29
        return
      }
      p.attack = hand.delay
      if (gun === 'hands') p.leftJab = !p.leftJab
      p.stamina -= 6
      sound(this.mobs, p, 5, this.time)
    }
    p.safe = 0
    const range = w?.range ?? hand!.reach
    const targets: (Mob | Player)[] = [...this.mobs]
    for (const id of this.inputs.keys()) if (id !== p.id) targets.push(this.players.get(id)!)
    const { hit, point, head, best, surface } = traceAttack(
      this.world,
      p,
      targets,
      this.open,
      this.cars,
      range,
      gunShot,
      this.inputs.get(p.id)?.third ?? false,
      spread,
      this.rng,
    )
    const origin = eyePosition(p)
    this.emit({
      kind: gunShot ? 'shot' : 'swing',
      x: p.x,
      z: p.z,
      actor: p.id,
      weapon: gun,
      origin,
      point,
    })
    if (hit) {
      const damage = (w?.damage ?? hand!.damage) * (head ? 2.75 : 1)
      if ('kind' in hit) this.woundMob(hit, p, damage, head)
      else if (hit.safe <= 0) {
        this.damage(hit, damage, p.name + ' · ' + weaponName(gun), p, true, head)
        if (hit.hp <= 0) p.pvp++
        this.emit({ kind: hit.hp <= 0 ? 'kill' : 'hit', target: p.id, x: hit.x, z: hit.z, head })
      }
    } else if (best < range)
      this.emit({ kind: 'impact', x: point.x, z: point.z, point, origin, surface, weapon: gun })
  }
  private equip(p: Player, weapon: Weapon) {
    if (!isWeapon(weapon) || (weapon !== 'hands' && !p.bag[weapon])) return
    delete p.cast
    if (p.gun !== weapon) {
      delete p.leftJab
      p.reloading = 0
      p.attack = Math.max(0.31, p.attack)
      p.gun = weapon
      this.notice(p, weaponName(weapon), 'pickup')
    }
  }
  private reload(p: Player) {
    const gun = p.gun
    if (p.reloading || !isGun(gun) || p.car !== -1 || p.swimming) return
    const w = guns[gun]
    if (p.loaded[gun] === w.capacity) return
    if (!p.bag[w.ammo]) {
      this.notice(p, 'No ' + items[w.ammo].name.toLowerCase())
      return
    }
    delete p.cast
    p.reloading = w.reload
    this.emit({ kind: 'reload', x: p.x, z: p.z, actor: p.id })
  }
  private take(p: Player, id: number, item?: Item, one = false) {
    const c = this.caches.find((c) => c.id === id)
    const key = 'cache:' + id
    if (!c || findTarget(this.world, this.view(p.id), key)?.key !== key) return
    let n = 0
    let part = ''
    for (const k of item
      ? [item]
      : itemKeys(c.bag).sort((a, b) => Number(b === 'pack') - Number(a === 'pack'))) {
      const amount = c.bag[k] || 0
      if (!amount) continue
      const count = fits(p.bag, k, one ? 1 : amount)
      if (!count) continue
      change(p.bag, k, count)
      change(c.bag, k, -count)
      n += count
      if (k === 'cell' || k === 'coil') part = items[k].name
    }
    if (n === 0) {
      this.notice(p, 'No space or already equipped')
      return
    }
    p.looted += n
    // A duplicate gun left in a building shouldn't exhaust its supplies forever.
    if (c.model === 'static') c.expires = this.time + 430
    else if (c.model !== 'stash' && !itemKeys(c.bag).length)
      this.caches = this.caches.filter((cache) => cache.id !== c.id)
    if (part) this.notice(p, part + ' recovered · Check the radio log on your map', 'radio')
    else this.notice(p, '+' + n + ' ' + (item ? items[item].name : 'supplies'), 'pickup')
  }
  private buildStash(p: Player) {
    if ((p.bag.wood ?? 0) < 3 || !p.bag.cloth) return this.notice(p, 'Requires three logs and one cloth')
    const pos = this.world.at(offset(p, p.yaw, 0, 1.58))
    if (
      p.car >= 0 ||
      p.swimming ||
      p.jump > 0 ||
      p.indoors ||
      pos.y < 0.85 ||
      Math.abs(pos.y - p.y) > 0.48 ||
      this.world.inside(pos) ||
      this.world.blocked(pos.x, pos.z, pos.y, 0.85, 1.24, this.open) ||
      blockedByTruck(this.cars, pos, 0.86) ||
      !this.world.clear(eyePosition(p), { ...pos, y: pos.y + 0.25 }, this.open, this.cars) ||
      this.caches.some((c) => dist2(pos, c) < 2.1 ** 2) ||
      this.fires.some((f) => dist2(pos, f) < 2.6 ** 2)
    )
      return this.notice(p, 'Find open, dry ground away from other supplies')
    if (this.caches.filter((c) => c.model === 'stash').length >= 96)
      return this.notice(p, 'Stash limit reached · Dismantle an empty stash')
    change(p.bag, 'wood', -3)
    change(p.bag, 'cloth', -1)
    this.caches.push({
      ...pos,
      model: 'stash',
      id: this.nextId++,
      bag: {},
      label: 'Wooden stash',
      expires: 0,
    })
    this.notice(p, 'Stash built · Anyone can open it', 'pickup')
  }
  private nearbyStash(p: Player, id: number) {
    const c = this.caches.find((c) => c.id === id && c.model === 'stash')
    if (!c || findTarget(this.world, this.view(p.id), 'cache:' + id)?.key !== 'cache:' + id) return
    return c
  }
  private dismantle(p: Player, id: number) {
    const c = this.nearbyStash(p, id)
    if (!c) return
    if (itemKeys(c.bag).length) return this.notice(p, 'Empty the stash first')
    this.caches = this.caches.filter((o) => o.id !== id)
    this.dropBag(c, 'Salvaged logs', { wood: 2 }, 'parcel')
    this.notice(p, 'Dismantled · Recover the logs from the ground')
  }
  private drop(p: Player, key: Item, all = false, store?: number) {
    if (!p.bag[key] || p.car >= 0) return
    const amount = all ? p.bag[key] : 1
    if (key === 'pack' && weight(p.bag) - items.pack.weight > 17) {
      this.notice(p, 'Lighten your pack first')
      return
    }
    const stash = store !== undefined ? this.nearbyStash(p, store) : undefined
    if (store !== undefined && !stash) return this.notice(p, 'Move closer to the stash')
    const bag: Bag = { [key]: amount }
    if (isWeapon(key) && isGun(key)) change(bag, guns[key].ammo, p.loaded[key])
    // Capacity includes loaded rounds. Apply the transfer only once its
    // destination is confirmed and the entire selection fits.
    if (stash && weight(stash.bag) + weight(bag) > STASH_LIMIT + 0.0001)
      return this.notice(p, 'Stash full')
    if (key === 'rod') delete p.cast
    if (key === p.gun) this.equip(p, 'hands')
    if (isWeapon(key) && isGun(key)) p.loaded[key] = 0
    change(p.bag, key, -amount)
    if (stash) {
      for (const k of itemKeys(bag)) change(stash.bag, k, bag[k]!)
      this.notice(p, 'Stored ' + amount + ' × ' + items[key].name, 'pickup')
      return
    }
    let pos = this.world.at(offset(p, p.yaw, 0, 1.05))
    if (!this.world.clear(eyePosition(p), { ...pos, y: pos.y + 0.25 }, this.open)) pos = this.world.at(p)
    this.dropBag(pos, items[key].name, bag, 'parcel')
    this.notice(p, 'Dropped ' + items[key].name)
  }

  private drinkAtPump(p: Player) {
    p.thirst = 100
    const bottles = p.bag.empty ?? 0
    const canFill = Math.min(
      bottles,
      Math.max(
        0,
        Math.floor((capacity(p.bag) - weight(p.bag) + 1e-5) / (items.water.weight - items.empty.weight)),
      ),
    )
    if (canFill) {
      change(p.bag, 'empty', -canFill)
      change(p.bag, 'water', canFill)
    }
    const note = canFill
      ? 'Filled ' + canFill + (canFill === 1 ? ' bottle' : ' bottles')
      : bottles
        ? 'Pack too heavy to refill'
        : 'Hydration restored'
    this.notice(p, 'Clean water · ' + note, 'drink')
  }
  private buildRod(p: Player) {
    if (p.bag.rod) return this.notice(p, 'Already carrying a rod')
    if (!p.bag.wood || !p.bag.cloth) return this.notice(p, 'Requires one log and one cloth')
    change(p.bag, 'wood', -1)
    change(p.bag, 'cloth', -1)
    change(p.bag, 'rod', 1)
    this.notice(p, 'Rod ready · Face the open sea to cast', 'pickup')
  }
  private fish(p: Player) {
    const active = p.cast
    if (active) {
      delete p.cast
      if (this.time < active.bite) return this.notice(p, 'Line reeled in')
      if (this.time > active.bite + HOOK_WINDOW || !p.bag.rod) return this.notice(p, 'The fish got away')
      if (!fits(p.bag, 'catch', 1)) return this.notice(p, 'Pack full · Fish released')
      change(p.bag, 'catch', 1)
      this.notice(p, 'Mackerel caught · Grill at a campfire', 'pickup')
      return
    }
    const dest = castPoint(this.world, p, this.open, this.cars)
    if (!dest) return this.notice(p, 'Face open water from the shore or pier')
    if (p.attack || p.reloading || p.aim || p.moving > 0.3 || p.waving)
      return this.notice(p, 'Stand still and lower your weapon')
    if (!fits(p.bag, 'catch', 1)) return this.notice(p, 'Make room in your pack')
    p.cast = { x: dest.x, z: dest.z, bite: this.time + 5 + this.rng() * 6 }
    this.emit({ kind: 'impact', x: dest.x, z: dest.z, point: dest, surface: 'water' })
    this.notice(p, 'Wait for a bite · Moving cancels the cast')
  }
  private treat(p: Player, key: 'bandage' | 'medkit') {
    p.bleed = 0
    p.hp = Math.min(100, p.hp + (key === 'bandage' ? 8 : 45))
  }

  private use(p: Player, key: Item): void {
    if (!p.bag[key]) return
    if (isWeapon(key)) return this.equip(p, key)
    if (items[key].group === 'Ammo') return this.reload(p)
    const boost = (stat: 'hunger' | 'thirst' | 'hp' | 'blood' | 'heat', amount: number) =>
      (p[stat] = clamp(p[stat] + amount, 0, 100))
    switch (key) {
      case 'empty': {
        const well = this.world.wells.findIndex((o) => distance(o, p) <= 2.5)
        if (well < 0 || p.car >= 0) return this.notice(p, 'Move closer to a water pump')
        return this.activate(p, 'well:' + well)
      }
      case 'rod':
        return this.fish(p)
      case 'fish':
        boost('hunger', 46)
        boost('heat', 12)
        break
      case 'water':
        change(p.bag, 'empty', 1)
        boost('thirst', 46)
        break
      case 'beans':
        boost('hunger', 39)
        boost('thirst', 6)
        break
      case 'peach':
        boost('hunger', 25)
        boost('thirst', 22)
        break
      case 'bar':
        boost('hunger', 21)
        break
      case 'steak':
        boost('hunger', 62)
        boost('heat', 22)
        break
      case 'bandage':
      case 'medkit':
        if (!p.bleed && p.hp >= 100) return this.notice(p, 'No open wounds')
        this.treat(p, key)
        break
      case 'tablets':
        if (!p.sick) return this.notice(p, 'No infection')
        p.sick = false
        break
      case 'saline':
        if (p.blood >= 100) return this.notice(p, 'Blood level full')
        boost('blood', 46)
        break
      case 'cloth':
        if (!p.bag.knife || (p.bag.cloth ?? 0) < 2)
          return this.notice(p, 'Requires a knife and two pieces of cloth')
        change(p.bag, 'cloth', -2)
        change(p.bag, 'bandage', 1)
        return this.notice(p, 'Crafted a bandage', 'pickup')
      case 'catch':
      case 'raw':
        if (!this.fires.some((f) => distance(f, p) < 3.1)) return this.notice(p, 'Move closer to a fire')
        change(p.bag, key, -1)
        const cooked = key === 'catch' ? 'fish' : 'steak'
        change(p.bag, cooked, 1)
        return this.notice(p, items[cooked].name, 'pickup')
      case 'wood':
      case 'matches':
        return this.startFire(p)
      case 'fuel': {
        const car = this.cars.find((c) => distance(c, p) < 4.4)
        if (!car) return this.notice(p, 'Move closer to a utility truck')
        if (car.fuel >= 99) return this.notice(p, 'Tank full')
        car.fuel = Math.min(100, car.fuel + 55)
        break
      }
      case 'cell':
      case 'coil':
        if (p.car >= 0) return this.notice(p, 'Leave the truck to install components')
        return this.activate(p, 'relay')
      default:
        return this.notice(p, 'Already fitted')
    }
    change(p.bag, key, -1)
    this.notice(p, items[key].name + ' used', items[key].group === 'Medical' ? 'heal' : 'drink')
  }
  private startFire(p: Player) {
    if (!p.bag.matches || (p.bag.wood ?? 0) < 2) return this.notice(p, 'Requires matches and two logs')
    const pos = this.world.at(offset(p, p.yaw, 0, 1.58))
    if (
      p.car >= 0 ||
      p.swimming ||
      p.jump > 0 ||
      p.indoors ||
      pos.y < 0.8 ||
      Math.abs(pos.y - p.y) > 0.48 ||
      blockedByTruck(this.cars, pos, 0.62) ||
      this.caches.some((c) => c.model === 'stash' && distance(c, pos) < 1.55) ||
      this.world.blocked(pos.x, pos.z, pos.y, 0.7, 1.85, this.open) ||
      this.world.inside(pos) ||
      this.fires.some((f) => distance(f, pos) < 2.5)
    )
      return this.notice(p, 'Find open, dry ground')
    change(p.bag, 'matches', -1)
    change(p.bag, 'wood', -2)
    this.fires.push({ ...pos, id: this.nextId++, expires: this.time + 270 })
    this.notice(p, 'Campfire lit · Stay close to warm up', 'light')
  }
  private exit(p: Player, force = false) {
    const c = this.cars[p.car]
    if (!c) return
    if (!force && Math.abs(c.speed) > 4) return this.notice(p, 'Slow down to exit')
    const dest = exitSpot(this.world, c, this.open, this.cars)
    if (!dest && !force) return this.notice(p, 'Both doors blocked')
    Object.assign(p, dest ?? this.world.freeSpot(c, this.rng, 6, this.open))
    if (c.passenger === p.id) {
      c.passenger = ''
    } else if (c.driver === p.id) {
      c.driver = c.passenger ?? ''
      c.passenger = ''
      c.speed = 0
      if (c.driver) {
        const next = this.players.get(c.driver)!
        this.notice(next, 'You have the wheel · W / S drive', 'engine')
        this.seat(next, c)
      }
    }
    p.car = -1
    p.light = false
    p.moving = 0
    delete p.leftJab
    p.attack = 0.2
    this.emit({ kind: 'door', x: c.x, z: c.z, actor: p.id })
  }
  private seat(p: Player, c: Car) {
    const seat = offset(c, c.yaw, c.driver === p.id ? -0.41 : 0.41, 0.21)
    p.x = seat.x
    p.z = seat.z
    p.y = c.y - 0.14
    p.yaw = c.yaw
    p.moving = Math.abs(c.speed)
  }
  private activate(p: Player, key: string): void {
    if (p.car >= 0) return this.exit(p)
    if (findTarget(this.world, this.view(p.id), key)?.key !== key) return this.notice(p, 'Move closer')
    const [type, str] = key.split(':'),
      id = Number(str)
    if (type === 'fish') return this.fish(p)
    if (type === 'aid') {
      // findTarget checks the recipient's current wound, range and line of sight.
      const patient = this.players.get(str)!
      const item = p.bag.bandage ? 'bandage' : 'medkit'
      this.treat(patient, item)
      change(p.bag, item, -1)
      this.notice(p, 'Treated ' + patient.name, 'heal')
      this.notice(patient, p.name + ' stopped your bleeding', 'heal')
    } else if (type === 'door') {
      const d = this.world.doors[id]
      if (
        this.open[id] &&
        [...Array.from(this.inputs.keys(), (key) => this.players.get(key)!), ...this.mobs].some(
          (v) => v.hp > 0 && distance(v, d) < 0.76,
        )
      ) {
        this.notice(p, 'Door blocked')
        return
      }
      this.open[id] = !this.open[id]
      this.emit({ kind: 'door', x: d.x, z: d.z, actor: p.id })
      sound(this.mobs, d, 6, this.time)
    } else if (type === 'well') {
      this.drinkAtPump(p)
    } else if (type === 'fire') {
      if (p.bag.raw) this.use(p, 'raw')
      else if (p.bag.catch) this.use(p, 'catch')
      else {
        p.heat = Math.min(100, p.heat + 14)
        this.notice(p, 'Warming up', 'light')
      }
    } else if (type === 'truck') {
      const c = this.cars[id]
      if (c.passenger) return this.notice(p, 'Both seats occupied')
      if (Math.abs(c.speed) > 3) return this.notice(p, 'Wait for the truck to stop')
      if (!c.driver && c.fuel < 1)
        return p.bag.fuel ? this.use(p, 'fuel') : this.notice(p, 'Find a fuel can in a shed or depot')
      if (c.driver) c.passenger = p.id
      else c.driver = p.id
      p.car = c.id
      p.jump = 0
      p.vy = 0
      p.reloading = 0
      p.light = false
      p.aim = false
      p.waving = 0
      p.swimming = false
      this.seat(p, c)
      p.stance = 'stand'
      this.notice(
        p,
        c.passenger === p.id
          ? 'Passenger · E to exit at low speed'
          : 'W / S throttle · A / D steer · E exit',
        'engine',
      )
    } else if (type === 'tree') {
      if (p.attack || p.stamina < 8) return
      const amount = fits(p.bag, 'wood', 1)
      if (!amount) return this.notice(p, 'Pack full')
      p.attack = 1
      p.stamina -= 8
      change(p.bag, 'wood', 1)
      this.emit({ kind: 'swing', x: p.x, z: p.z, actor: p.id })
      sound(this.mobs, p, 15, this.time)
      this.notice(p, '+1 split log', 'pickup')
    } else if (type === 'relay') {
      const s = this.signal
      if (s.end || s.online)
        return this.notice(p, s.online ? 'Link restored' : 'Maintain the transmission')
      let installed = false
      for (const k of ['cell', 'coil'] as const) {
        if (!s[k] && p.bag[k]) {
          s[k] = true
          change(p.bag, k, -1)
          installed = true
        }
      }
      if (installed)
        return this.notice(
          p,
          'Installed · ' + (s.cell && s.coil ? 'Relay ready' : s.cell ? 'Battery' : 'Tuning coil'),
          'radio',
        )
      if (!s.cell || !s.coil) return this.notice(p, 'Missing ' + (!s.cell ? 'battery' : 'tuning coil'))
      s.end = this.time + RELAY_SECONDS
      this.emit({
        kind: 'radio',
        x: p.x,
        z: p.z,
        text: 'Distress call · Stay on foot within ' + RELAY_RADIUS + ' m of the relay',
      })
      // Keep any surviving attackers in place on a retry. The signal can only
      // attract eight extra infected at a time, even across a saved session.
      this.mobs = this.mobs.filter((m) => !m.reinforcement || m.hp > 0)
      const wave = this.mobs.filter((m) => m.reinforcement).length
      for (let i = wave; i < 8; i++) {
        const point = this.world.freeSpot(
          offset(p, (i * Math.PI) / 4, 0, 34 + i * 3),
          this.rng,
          4,
          this.open,
        )
        this.mobs.push({ ...creature(this.world, this.nextId++, point, this.rng), reinforcement: true })
      }
      sound(this.mobs, p, 171, this.time)
    }
  }
  command(id: string, c: Command) {
    const p = this.players.get(id)
    if (!p || !this.inputs.has(id)) return
    if (c.type === 'chat') {
      const msg = c.message
        .trim()
        .replace(/[\u0000-\u001f]/g, '')
        .slice(0, 120)
      if (msg)
        this.emit({
          kind: 'chat',
          actor: p.id,
          nearby: c.nearby,
          text: p.name + ' · ' + msg,
          x: p.x,
          z: p.z,
        })
      return
    }
    if (c.type === 'respawn') {
      if (p.hp > 0) return
      const next = this.arrive(id, p.name, p.band, true, p)
      this.players.set(id, next)
      this.inputs.set(id, idle(next.yaw, next.pitch))
      return
    }
    if (p.hp <= 0) return
    const input = this.inputs.get(id)!
    if (p.car < 0) {
      p.yaw = input.yaw
      p.pitch = input.pitch
    }
    p.aim = input.aim && p.car < 0 && !p.swimming
    switch (c.type) {
      case 'equip':
        this.equip(p, c.weapon)
        break
      case 'jump':
        if (!p.jump && !p.swimming && p.stance === 'stand' && p.stamina > 16 && p.car < 0) {
          p.vy = 4.98
          p.stamina -= 16
        }
        break
      case 'fire':
        this.shoot(p)
        break
      case 'reload':
        this.reload(p)
        break
      case 'wave': {
        if (p.cast) return
        if (
          p.car >= 0 ||
          p.swimming ||
          p.stance === 'prone' ||
          input.aim ||
          input.fire ||
          p.reloading ||
          p.attack ||
          p.waving
        )
          return
        p.waving = 2.2
        this.notice(p, 'Waving')
        break
      }
      case 'light': {
        if (p.car >= 0 && this.cars[p.car].driver !== p.id)
          return this.notice(p, 'Only the driver controls the headlights')
        p.light = !p.light
        const label = p.car >= 0 ? 'Headlights' : 'Light'
        this.notice(p, label + (p.light ? ' on' : ' off'), 'light')
        break
      }
      case 'store':
        this.drop(p, c.item, c.all, c.id)
        break
      case 'dismantle':
        this.dismantle(p, c.id)
        break
      case 'buildRod':
        this.buildRod(p)
        break
      case 'buildStash':
        this.buildStash(p)
        break
      case 'drop':
        this.drop(p, c.item, c.all)
        break
      case 'use':
        this.use(p, c.item)
        break
      case 'startFire':
        this.startFire(p)
        break
      case 'bandage':
        if (!p.bag.bandage && !p.bag.medkit) return this.notice(p, 'No medical supplies')
        this.use(p, p.bag.bandage ? 'bandage' : 'medkit')
        break
      case 'interact':
        this.activate(p, c.target)
        break
      case 'exitCar':
        this.exit(p)
        break
      case 'take':
        this.take(p, c.id, c.item, c.one)
        break
    }
  }
  private vitals(p: Player, dt: number, rain: number, air: number) {
    const rate = (p.moving > 4 && p.car < 0 ? 1.52 : 1) * (this.hardcore ? 1.45 : 1)
    p.thirst = Math.max(0, p.thirst - dt * rate * 0.074)
    p.hunger = Math.max(0, p.hunger - dt * rate * 0.052)
    p.indoors = p.car >= 0 || !!this.world.inside(p)
    const warm = this.fires.some((f) => distance(p, f) < 5)
    p.wet = clamp(
      p.wet +
        dt *
          (p.swimming
            ? 13
            : warm
              ? -9
              : p.indoors
                ? -1.35
                : rain > 0.1
                  ? rain * (p.bag.coat ? 0.048 : 0.24)
                  : -0.32),
      0,
      100,
    )
    p.heat = clamp(
      p.heat +
        dt *
          (warm
            ? 5
            : p.swimming
              ? -2.45
              : p.indoors
                ? 0.55
                : 0.004 * (air - 4) +
                  (p.bag.coat ? 0.085 : 0) +
                  (p.moving > 4 ? 0.056 : 0) -
                  p.wet * 0.0023),
      0,
      100,
    )
    if (p.bleed) p.blood = Math.max(0, p.blood - dt * 0.42 * p.bleed)
    if (!p.hunger || !p.thirst || !p.heat || p.sick || p.blood < 24) {
      p.hp = Math.max(
        0,
        p.hp -
          dt *
            ((!p.hunger ? 0.25 : 0) +
              (!p.thirst ? 0.42 : 0) +
              (!p.heat ? 0.75 : 0) +
              (p.sick ? 0.13 : 0) +
              (p.blood < 24 ? 0.53 : 0)),
      )
    } else if (!p.bleed && p.hunger > 40 && p.thirst > 40 && p.heat > 35 && this.time - p.lastHit > 15) {
      p.hp = clamp(p.hp + dt * 0.142, 0, 100)
      p.blood = clamp(p.blood + dt * 0.16, 0, 100)
    }
    if (!p.hp || !p.blood)
      this.kill(
        p,
        p.blood < 24
          ? 'Blood loss'
          : !p.heat
            ? 'Hypothermia'
            : !p.thirst
              ? 'Dehydration'
              : p.sick
                ? 'Infection'
                : 'Starvation',
      )
  }
  tick(dt = STEP_TIME) {
    this.time += dt
    const players: Player[] = []
    const { rain, air, light } = climate(this.time)
    for (const [id, input] of this.inputs) {
      const p = this.players.get(id)!
      if (p.hp <= 0) continue
      p.age += dt
      p.safe = Math.max(0, p.safe - dt)
      p.attack = Math.max(0, p.attack - dt)
      if (p.waving)
        p.waving =
          p.car >= 0 || p.stance === 'prone' || input.aim || p.swimming || p.reloading || p.attack
            ? 0
            : Math.max(0, p.waving - dt)
      if (p.reloading) {
        p.reloading = Math.max(0, p.reloading - dt)
        if (p.reloading === 0 && isGun(p.gun)) {
          const w = guns[p.gun],
            amount = Math.min(w.capacity - p.loaded[p.gun], p.bag[w.ammo] ?? 0)
          p.loaded[p.gun] += amount
          change(p.bag, w.ammo, -amount)
        }
      }
      if (p.car >= 0) {
        const c = this.cars[p.car]
        if (c.driver === p.id) {
          const pedestrians = Array.from(this.inputs.keys(), (key) => this.players.get(key)!).filter(
            (other) => other.car < 0 && other.hp > 0,
          )
          const { impact, pedestrian } = drive(
            this.world,
            c,
            input,
            dt,
            this.open,
            this.cars,
            pedestrians,
          )
          if (pedestrian && impact > 4) {
            const wasAlive = pedestrian.hp > 0
            this.damage(pedestrian, impact * 4.8, p.name + ' · Utility truck', c, true)
            if (wasAlive && pedestrian.hp <= 0) p.pvp++
          }
          this.seat(p, c)
          if (c.passenger) {
            const rider = this.players.get(c.passenger)!
            this.seat(rider, c)
            if (impact > 11) this.damage(rider, (impact - 10) * 2.5, 'Vehicle crash', p, false)
          }
          if (impact > 11) this.damage(p, (impact - 10) * 2.5, 'Vehicle crash', p, false)
          if (p.hp <= 0) continue
          if (p.moving > 4) {
            for (const m of this.mobs) if (m.hp > 0 && inTruck(c, m, 0.28)) this.woundMob(m, p, 125)
            if (Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2))
              sound(this.mobs, c, 58, this.time)
          }
        }
      } else {
        movePlayer(this.world, p, input, dt, this.open, this.cars)
        if (input.fire && (p.gun === 'carbine' || !isGun(p.gun))) this.shoot(p)
      }
      if (p.cast) {
        const { x, z, bite } = p.cast
        if (
          !p.bag.rod ||
          p.car >= 0 ||
          p.moving > 0.1 ||
          p.swimming ||
          p.jump ||
          p.stance === 'prone' ||
          input.aim ||
          input.fire
        ) {
          delete p.cast
          this.notice(p, 'Line reeled in')
        } else if (this.time > bite + HOOK_WINDOW) {
          delete p.cast
          this.notice(p, 'The fish got away')
        } else if (this.time >= bite && this.time - dt < bite) {
          this.emit({ kind: 'impact', x, z, point: { x, y: 0.03, z }, surface: 'water' })
          this.notice(p, 'Bite! Reel in now', 'light')
        }
      }
      this.vitals(p, dt, rain, air)
      if (p.hp > 0) players.push(p)
    }
    const brain: Brain = {
      world: this.world,
      time: this.time,
      open: this.open,
      players,
      cars: this.cars,
      light,
      rng: this.rng,
      emit: (m) => this.emit(m),
      hurt: (p, m) => {
        if (p.hp <= 0 || p.safe > 0) return
        this.damage(
          p,
          (13 + this.rng() * 6) * (this.hardcore ? 1.35 : 1),
          'Infected attack',
          m,
          this.rng() < 0.38,
        )
        if (this.rng() < 0.085) p.sick = true
      },
    }
    const active: Mob[] = []
    for (const m of this.mobs) {
      if (m.hp <= 0) updateMob(m, brain, dt)
      else if (players.some((p) => dist2(p, m) < 165 ** 2)) {
        updateMob(m, brain, dt)
        active.push(m)
      }
    }
    separate(active, brain)
    if (this.signal.end) {
      if (!players.some((p) => p.hp > 0 && p.car < 0 && distance(p, relay) < RELAY_RADIUS)) {
        this.signal.end = 0
        this.emit({ kind: 'radio', ...relay, text: 'Signal lost · Return to the transmitter' })
      } else if (this.signal.end <= this.time) {
        this.signal.end = 0
        this.signal.online = true
        this.caches.push({
          ...this.world.at(dropZone),
          id: this.nextId++,
          model: 'airdrop',
          label: 'Relief supplies',
          lands: this.time + FLIGHT_SECONDS,
          expires: this.time + 1200,
          bag: {
            medkit: 3,
            saline: 2,
            tablets: 2,
            water: 4,
            beans: 4,
            armor: 1,
            carbine: 1,
            nato: 60,
            rounds: 20,
            scope: 1,
          },
        })
        this.emit({ kind: 'radio', ...relay, text: 'Signal received · Supply drop inbound at Skarn' })
      }
    }
    if (Math.floor(this.time) !== Math.floor(this.time - dt)) {
      this.fires = this.fires.filter((f) => f.expires > this.time)
      this.mobs = this.mobs.filter(
        (m) =>
          !m.reinforcement || (m.hp > 0 ? players.some((p) => dist2(p, m) < 210 ** 2) : m.timer >= 115),
      )
      const landed = this.caches.find(
        (c) => c.lands && Math.floor(c.lands) === Math.floor(this.time - 1),
      )
      if (landed)
        this.emit({
          kind: 'radio',
          x: landed.x,
          z: landed.z,
          text: 'Relief supplies on the ground · Check your map',
        })
      this.caches = this.caches.filter((c) => {
        if (!c.expires || c.expires > this.time) return true
        if (c.model !== 'static') return false
        if (players.some((p) => dist2(p, c) < 45 ** 2)) return true
        const kind = this.world.crates[c.id].kind
        const part = kind === 'cell' || kind === 'coil' ? kind : null
        c.bag = contents(kind, this.rng)
        c.expires = 0
        // Keep a part obtainable if its carrier dies or disconnects. Only
        // check again while it is in transit, never after installation.
        if (part && (this.signal[part] || players.some((p) => p.bag[part]))) {
          delete c.bag[part]
          if (!this.signal[part]) c.expires = this.time + 90
        }
        return true
      })
    }
  }
}
