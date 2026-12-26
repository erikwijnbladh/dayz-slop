import { $, button, escapeText, icon, key } from './icons.ts'
import type { Icon } from './icons.ts'
import { armbands, CHAT_RANGE, climate, elapsed } from '../sim/state.ts'
import type { SavedWorld, View } from '../sim/state.ts'
import { getSave, prefs } from '../client/preferences.ts'
import { localDistrict } from '../sim/terrain.ts'
import { nearbyLanding } from '../sim/coast.ts'
import { standalone } from '../client/assets.ts'
import { supportsVoice } from '../client/voice.ts'

const nav = (id: string, label: string, glyph: Icon, primary = false) =>
  button(id, label, glyph, 'nav-item' + (primary ? ' primary' : ''), primary ? icon('ChevronRight') : '')
export function showHome() {
  const data = getSave(),
    exists = data && data.players[0].hp > 0
  const p = data?.players[0]
  const weather = climate(data?.time ?? 0)
  const resume =
    exists && p
      ? `<div class="save-hint">${icon('MapPin')} ${nearbyLanding(p)?.name ?? localDistrict(p.x, p.z)?.name ?? 'Wilderness'} <em>·</em> ${elapsed(p.age)}</div>`
      : ''
  $('#home').hidden = false
  $('#front').hidden = false
  $('#load').hidden = true
  $('#front').innerHTML = `
    <div class="identity">
      <div class="wordmark"><h1>GREYHAVEN</h1></div>
      <div class="tagline"><i></i> OPEN WORLD SURVIVAL <i></i></div>
    </div>
    <nav id="main-nav" aria-label="Main menu">
      ${nav('solo', exists ? 'Continue' : data ? 'Respawn' : 'Play solo', 'Play', true)}
      ${resume}
      ${standalone ? '' : nav('online', 'Multiplayer', 'Users')}
      ${data ? nav('new', 'New survivor', 'Plus') : nav('new', 'Difficulty', 'Skull')}
      ${nav('guide', 'Field manual', 'BookOpen')}
      ${nav('settings', 'Settings', 'Settings')}
    </nav>
    <div class="build"><b></b> <span>BUILD 0.1.0</span> <em>/</em> ${standalone ? 'OFFLINE' : 'ALPHA'}</div>
    <div class="telemetry"><div class="region">${icon('MapPin')} <b>Brannvik</b> <i></i> South coast</div>
      <div class="weather">${icon(weather.rain > 0.12 ? 'CloudRain' : 'Cloud')} ${weather.air}°C <em>/</em> ${weather.clock} <em>/</em> Day ${weather.day.toString().padStart(2, '0')}</div>
    </div>
    <div id="utility"></div>`
  utilities()
}
export function utilities() {
  const u = $('#utility')
  if (!u) return
  u.innerHTML = `
  <button class="icon-button" data-action="saves" title="Solo saves" aria-label="Solo saves">${icon('Save')}</button>
  <button class="icon-button" data-action="mute" title="${prefs.muted ? 'Unmute' : 'Mute'}" aria-label="${prefs.muted ? 'Unmute' : 'Mute'}">${icon(prefs.muted ? 'VolumeX' : 'Volume2')}</button>
  <button class="icon-button" data-action="full" title="Toggle fullscreen" aria-label="Toggle fullscreen">${icon(document.fullscreenElement ? 'Minimize' : 'Maximize')}</button>`
}
export function loading(progress: number, line: string) {
  $('#load').hidden = false
  $('#front').hidden = true
  $('#load').innerHTML = `<div class="load-region">
    <div class="eyebrow">${icon('RadioTower')} GREYHAVEN</div>
    <h2>${escapeText(line)}</h2>
    <div class="meter"><div style="width:${Math.round(progress * 100)}%"></div></div>
    <p>Gunshots carry across the valley. Keep a blade close.</p>
    </div>`
}
export function frame(title: string, glyph: Icon, content: string, extra = '', close = true) {
  const modal = $('#modal')
  modal.hidden = false
  modal.className = extra
  modal.innerHTML = `<section class="panel" role="dialog" aria-modal="true" aria-label="${title}">
      <header><span class="headline">${icon(glyph)} <h2>${title}</h2></span>
       ${close ? `<button class="icon-button" aria-label="Close" data-action="back">${icon('X')}</button>` : ''}</header>
      <div class="panel-body">${content}</div>
    </section>`
}
function describeSave(source: string, data?: SavedWorld) {
  if (!data)
    return `<div class="session-box"><div class="eyebrow">${source}</div>
    <h3>No solo survivor</h3><p>Start a new game or load a backup.</p></div>`
  const p = data.players[0]
  const date = climate(data.time)
  return `<div class="session-box">
    <div class="eyebrow">${source} · ${data.hardcore ? 'Hardcore' : 'Standard'}</div>
    <h3>${nearbyLanding(p)?.name ?? localDistrict(p.x, p.z)?.name ?? 'Wilderness'} · Day ${date.day}</h3>
    <p>${escapeText(p.name)} · ${p.hp > 0 ? Math.ceil(p.hp) + '% health' : 'Fallen'} · ${elapsed(p.age)}</p>
    </div>`
}
export function saveMenu(incoming?: SavedWorld) {
  const local = getSave()
  const review = incoming ? describeSave('From file', incoming) : ''
  frame(
    incoming ? 'Restore save' : 'Solo saves',
    'Save',
    describeSave('This browser', local) +
      review +
      (incoming
        ? `<p>${local ? 'Restoring replaces the current solo world in this browser.' : 'Restore this solo world in this browser?'} Multiplayer progress is separate.</p>
          <div class="actions">${button('confirm-import', local ? 'Replace save' : 'Restore', 'Upload', 'primary')}${button('cancel-import', 'Cancel')}</div>`
        : `<p>Move your solo world between devices or keep a backup. Your settings and multiplayer access stay here.</p>
          <div class="actions">${local ? button('export', 'Download', 'Download', 'primary') : ''}${button('import', 'Choose file', 'Upload', local ? '' : 'primary')}</div>
          <input type="file" id="backup-file" accept=".json,application/json" hidden>`) +
      '<p class="note" role="status" id="save-status"></p>',
    'compact save-menu' + (incoming ? ' compare' : ''),
  )
}
export function networkMenu() {
  frame(
    'Multiplayer',
    'Users',
    `
    <div class="session-box">
      <div class="server-stat" id="server-stat"><i></i> Checking connection</div>
      <h3>Greyhaven Coast</h3>
      <p>Shared survival with friendly fire and permanent death. Other players on this server can help you or take your gear.</p>
    </div>
    <label class="text-field">Survivor name
      <input id="callsign" maxlength="20" spellcheck="false" autocomplete="off" value="${escapeText(prefs.name)}" placeholder="Survivor">
    </label>
    <fieldset id="armbands">
      <legend>Armband</legend>
      <div>${Object.entries(armbands)
        .map(
          ([name, color]) =>
            `<label class="band-choice" title="${name}" style="--band:${color}"><input type="radio" name="armband" value="${name}" aria-label="${name}" ${prefs.band === name ? 'checked' : ''}><i></i><span>${name}</span></label>`,
        )
        .join('')}</div>
    </fieldset>
    ${supportsVoice() ? `<label class="game-opt"><input type="checkbox" id="join-voice"><span>Nearby voice · ${CHAT_RANGE} m</span>${icon('Mic')}</label><p class="note">Listen and hold ${prefs.touch ? 'the mic button' : 'Q'} to talk. The server relays live audio.</p>` : '<p class="note">Voice requires microphone support on HTTPS or localhost. Text chat is available.</p>'}
    <p class="note">Progress stays on this server. Use the same browser to reconnect.</p>
    <div class="actions">${button('join', 'Join server', 'RadioTower', 'primary')}${button('back', 'Back')}</div>
  `,
    'compact shared-coast',
  )
  const stat = $('#server-stat')
  fetch('/status', { signal: AbortSignal.timeout(4900) })
    .then((r) => r.json())
    .then((data) => {
      if (typeof data.limit !== 'number') throw Error()
      stat.innerHTML =
        '<i class="connected"></i> Online · ' +
        Number(data.players) +
        ' / ' +
        Number(data.limit) +
        ' players · ' +
        (data.hardcore ? 'Hardcore' : 'Standard')
    })
    .catch(() => (stat.textContent = 'Server unreachable · Solo still available'))
}
export function newLife() {
  frame(
    getSave() ? 'New survivor' : 'Difficulty',
    getSave() ? 'RefreshCw' : 'Skull',
    `
    <p>${getSave() ? 'Starting again replaces your solo save, including any gear left on the coast.' : 'Start on the road to Brannvik or choose a random beach.'}</p>
    <label class="game-opt"><input type="checkbox" id="shore-start"><span>Random beach</span>${icon('Compass')}</label>
    <div class="choice">
      ${button('restart', 'Standard', 'Crosshair', '', icon('ChevronRight'))}
      <p>Start with a hunting rifle, three rounds and basic supplies.</p>
    </div>
    <div class="choice">
      ${button('hard', 'Hardcore', 'Skull', '', icon('ChevronRight'))}
      <p>One bandage, no weapon. More infected and harsher conditions.</p>
    </div>
    <div class="actions">${button('back', 'Cancel', 'ArrowLeft')}</div>
  `,
    'compact',
  )
}
export function pauseMenu(online: boolean, voice = false) {
  frame(
    online ? 'In session' : 'Paused',
    'Pause',
    `
    ${online ? '<p class="note">The online world keeps running while the menu is open.</p>' : ''}
    ${online && supportsVoice() ? `<label class="game-opt"><input type="checkbox" id="session-voice" ${voice ? 'checked' : ''}><span>Nearby voice · Hold ${prefs.touch ? 'mic' : 'Q'}</span>${icon('Mic')}</label>` : ''}
    <div class="vertical">
    ${nav('resume', 'Resume', 'Play', true)}
    ${nav('guide', 'Field manual', 'BookOpen')}
    ${nav('settings', 'Settings', 'Settings')}
    ${nav('full', 'Fullscreen', 'Maximize')}
    ${nav('exit', online ? 'Disconnect' : 'Save & exit', 'LogOut')}
    </div>
  `,
    'compact pause',
  )
}
export function deathMenu(v: View) {
  const p = v.player
  frame(
    'You died',
    'Skull',
    `<div class="death-stats">
      <h3>${escapeText(p.death)}</h3>
      <p>Your gear stays where you fell for 20 minutes. Your next survivor starts on another stretch of coast.</p>
      <dl>
        <div><dt>Survived</dt><dd>${elapsed(p.age)}</dd></div>
        <div><dt>Infected killed</dt><dd>${p.kills}</dd></div>
        <div><dt>Survivor kills</dt><dd>${p.pvp}</dd></div>
        <div><dt>Distance on foot</dt><dd>${Math.round(p.walked)} m</dd></div>
      </dl></div>
      <div class="actions">${button('respawn', 'Respawn', 'RefreshCw', 'primary')}${button('exit', 'Main menu')}</div>
    `,
    'compact death',
    false,
  )
}
function slider(id: keyof typeof prefs, label: string, min: number, max: number, step: number) {
  const value = Number(prefs[id])
  return `<label class="setting-row"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" data-pref="${id}" value="${value}"><output>${display(id, value)}</output></label>`
}
export function display(id: string, value: number) {
  if (id === 'fov') return value + '°'
  if (id === 'sensitivity') return value.toFixed(2)
  return Math.round(value * 100) + '%'
}
function toggle(id: keyof typeof prefs, label: string) {
  return `<label class="setting-row toggle"><span>${label}</span><input type="checkbox" data-pref="${id}" ${prefs[id] ? 'checked' : ''}><i></i></label>`
}
export function settings() {
  frame(
    'Settings',
    'Settings',
    `
    <div class="setting-group">
      <h4>Display</h4>
      <label class="setting-row">Graphics quality<select data-pref="quality">${['low', 'medium', 'high'].map((s) => `<option value="${s}" ${prefs.quality === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></label>
      ${slider('fov', 'Field of view', 55, 96, 1)}
      ${slider('motion', 'Camera motion', 0, 1, 0.05)}
      ${toggle('reticle', 'Crosshair')}${toggle('showFps', 'Frame rate')}${toggle('prompts', 'Control hints')}
      <h4>Controls</h4>
      ${slider('sensitivity', 'Look sensitivity', 0.15, 3, 0.05)}
      ${toggle('invert', 'Invert vertical look')}${toggle('third', 'Third-person view')}${toggle('touch', 'Touch controls')}
      <h4>Audio</h4>
      ${slider('volume', 'Master volume', 0, 1, 0.05)}${slider('ambience', 'Wind and rain', 0, 1, 0.05)}${toggle('muted', 'Mute all sounds')}
    </div>
    <div class="actions">${button('back', 'Done', 'Check', 'primary')}${button('reset', 'Reset defaults')}</div>`,
    'settings',
  )
}
const controlGroups = [
  [
    'Movement',
    ['W A S D', 'Move'],
    ['Shift', 'Sprint'],
    ['Space', 'Jump'],
    ['C / Z', 'Crouch / prone'],
    ['V', 'Change view'],
  ],
  [
    'Survival',
    ['E', 'Interact or exit truck'],
    ['Tab / I', 'Inventory'],
    ['M', 'Map and radio log'],
    ['F', 'Flashlight or headlights'],
    ['B', 'Bandage'],
  ],
  [
    'Combat',
    ['Mouse 1', 'Fire or strike'],
    ['Mouse 2', 'Aim down sights'],
    ['R', 'Reload'],
    ['1 – 5', 'Select weapon'],
    ['6', 'Empty hands'],
  ],
  [
    'Field',
    ['Scroll', 'Cycle weapons'],
    ['T', 'Take all while looting'],
    ['Enter', 'Online chat'],
    ['G', 'Wave'],
    ['Esc / P', 'Pause or close'],
    ['H', 'Hide HUD'],
  ],
] as const
export function guide() {
  frame(
    'Field manual',
    'BookOpen',
    `
    <div class="guide-lead">
      <h3>Survive the coast</h3>
      <p>On a beach, search the bag by the boat and follow the sign inland. On the road into Brannvik, search the bag and red sedan. Loot the market on the left and clinic on the right. Drink at a water pump to refill your empty bottles.</p>
    </div>
    <div class="control-grid">${controlGroups
      .map(
        ([title, ...rows]) => `
      <section><h4>${title}</h4>
      ${rows.map(([shortcut, action]) => `<div class="binding"><span>${action}</span>${key(shortcut)}</div>`).join('')}</section>`,
      )
      .join('')}</div>
    <div class="guide-text">
      <h4>Noise and wounds</h4>
      <p>Listen for footsteps and engines. Crouch to slip past infected. Shots attract them, and running gives you away. Stop bleeding with a bandage, treat infection with antibiotics and keep fed, warm and hydrated to recover.</p>
      ${standalone ? '' : '<h4>Other survivors</h4><p>Choose an armband colour before joining. Press G to wave, or Enter to chat. Nearby reaches anyone within ' + CHAT_RANGE + ' metres. Select Nearby to switch to the island-wide radio. With nearby voice enabled, hold Q or the mic button to talk. Release to stop. Anyone can wear any colour. Friendly fire is on. Face a bleeding survivor and press E to give them a bandage or medkit.</p>'}
      <h4>Navigation</h4>
      <p>Press M to open the island map. Pick a spot and use My notes to save a landmark, or clear the pin and save your current position. Select a saved note to follow it on your compass. Notes stay private.</p>
      <h4>On the road</h4>
      <p>Green utility trucks seat two. A second survivor can ride along when stopped. Press E near one, use W and S for throttle and braking, A and D to steer. V changes the cab view and F toggles the headlights. Slow down before exiting. Use a fuel can from your pack beside the truck.</p>
      <h4>Fieldcraft</h4>
      <p>With an axe equipped, press E at a tree for logs. Combine two logs and matches outside for a fire. Cook raw venison nearby. A knife and two pieces of cloth make a bandage. Build a 35 kg stash with three logs and one cloth. It survives death and anyone can open it.</p>
      <h4>Shore fishing</h4>
      <p>Find a fishing rod at a lodge or craft one with a log and a piece of cloth. Stand at the water’s edge facing the sea. Press E to cast, wait for the float to dip and press E again to reel in. Moving breaks the cast. Grill mackerel by a fire.</p>
      <h4>The last relay · Optional</h4>
      <p>Survive for as long as you can. For extra supplies, find the battery in the port warehouse and the tuning coil in the fort barracks. Install both at Skarn. Stay on foot within 45 m for 45 seconds. Watch for a parachute above the drop zone. Anyone can loot the relief supplies.</p>
      <h4>Saving</h4>
      <p>Solo play saves to this browser. Use the disk icon on the title screen to download a backup or restore a save. ${standalone ? 'Keep the game file in the same folder to preserve your save.' : 'Multiplayer saves on the host.'} Dying leaves your equipment where you fell. Fresh supplies return to unattended containers after seven minutes. Stashes keep only what you leave inside.</p>
    </div>
    <div class="actions">${button('back', 'Back', 'ArrowLeft')}</div>`,
    'manual',
  )
}
