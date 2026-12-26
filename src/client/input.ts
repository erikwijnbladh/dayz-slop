import type { Control, Player, Stance } from '../sim/state.ts'
import { idle } from '../sim/state.ts'
import { clamp, TAU } from '../sim/math.ts'
import { prefs } from './preferences.ts'
import { $, icon } from '../ui/icons.ts'
import type { Icon } from '../ui/icons.ts'

export class Input {
  view = $<HTMLCanvasElement>('#view')
  down = new Set<string>()
  yaw = 0
  pitch = -0.105
  stance: Stance = 'stand'
  firing = false
  aiming = false
  stickX = 0
  stickY = 0
  active = false
  unlocked = false
  private captured = false
  pointer?: number
  mouseDown?: { x: number; y: number; drag: boolean }
  onButton: (command: string) => void
  sensitivityScale = 1
  constructor(onButton: (command: string) => void) {
    this.onButton = onButton
    document.addEventListener('keydown', (e) => {
      if (!this.active) return
      if (e.metaKey || e.altKey || e.ctrlKey) return
      if (
        [
          'Tab',
          'Space',
          'Enter',
          'KeyM',
          'KeyF',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
        ].includes(e.code)
      )
        e.preventDefault()
      this.down.add(e.code)
      if (!e.repeat) this.press(e.code)
    })
    document.addEventListener('keyup', (e) => {
      this.down.delete(e.code)
      if (e.code === 'KeyQ') this.onButton('silence')
    })
    this.view.addEventListener('contextmenu', (e) => e.preventDefault())
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === this.view) {
        this.captured = this.active && !prefs.touch
        if (!this.captured) document.exitPointerLock()
        else this.unlocked = false
        return
      }
      const escaped = this.captured
      this.captured = false
      if (escaped && this.active && !prefs.touch) this.onButton('pause')
    })
    document.addEventListener('pointerlockerror', () => {
      this.unlocked = true
    })
    this.view.addEventListener('mousedown', (e) => {
      if (!this.active || prefs.touch) return
      if (e.button === 2) {
        this.aiming = true
        this.capture()
        return
      }
      if (e.button !== 0) return
      if (document.pointerLockElement !== this.view) {
        this.mouseDown = { x: e.clientX, y: e.clientY, drag: false }
        return
      }
      this.firing = true
      this.onButton('fire')
    })
    document.addEventListener('mousemove', (e) => {
      if (!this.active || prefs.touch) return
      if (document.pointerLockElement === this.view) this.look(e.movementX, e.movementY)
      else if (this.mouseDown) {
        const dx = e.clientX - this.mouseDown.x,
          dy = e.clientY - this.mouseDown.y
        if (this.mouseDown.drag || Math.abs(dx) + Math.abs(dy) > 2) {
          this.mouseDown = { x: e.clientX, y: e.clientY, drag: true }
          this.look(dx * 1.6, dy * 1.6)
        }
      }
    })
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.firing = false
        if (this.active && this.mouseDown && !this.mouseDown.drag) {
          this.onButton('fire')
          this.capture()
        }
        this.mouseDown = undefined
      }
      if (e.button === 2) this.aiming = false
    })
    this.view.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return
        e.preventDefault()
        this.onButton(e.deltaY > 0 ? 'next' : 'prev')
      },
      { passive: false },
    )
    this.touchSetup()
  }
  private press(key: string) {
    switch (key) {
      case 'KeyC':
        this.stance = this.stance === 'crouch' ? 'stand' : 'crouch'
        break
      case 'KeyZ':
        this.stance = this.stance === 'prone' ? 'stand' : 'prone'
        break
      case 'Space':
        if (this.stance === 'stand') this.onButton('jump')
        else this.stance = 'stand'
        break
      case 'KeyP':
      case 'Escape':
        this.onButton('pause')
        break
      case 'KeyI':
      case 'Tab':
        this.onButton('inventory')
        break
      case 'KeyH':
        this.onButton('hud')
        break
      case 'KeyM':
        this.onButton('map')
        break
      case 'KeyV':
        this.onButton('camera')
        break
      case 'KeyE':
        this.onButton('interact')
        break
      case 'KeyB':
        this.onButton('bandage')
        break
      case 'KeyR':
        this.onButton('reload')
        break
      case 'KeyQ':
        this.onButton('talk')
        break
      case 'KeyG':
        this.onButton('wave')
        break
      case 'KeyF':
        this.onButton('light')
        break
      case 'Enter':
        this.onButton('chat')
        break
      case 'Digit1':
      case 'Digit2':
      case 'Digit3':
      case 'Digit4':
      case 'Digit5':
      case 'Digit6':
        this.onButton(key)
        break
    }
  }
  private look(dx: number, dy: number) {
    const s = prefs.sensitivity * 0.00245 * this.sensitivityScale * (this.aiming ? 0.64 : 1)
    this.yaw = (this.yaw + dx * s) % TAU
    this.pitch = clamp(this.pitch + (prefs.invert ? 1 : -1) * dy * s, -1.46, 1.46)
  }
  align(p: Player) {
    this.yaw = p.yaw
    this.pitch = p.pitch
    this.stance = p.stance
  }
  capture() {
    if (prefs.touch || !this.active || document.pointerLockElement === this.view) return
    if (!this.view.requestPointerLock) {
      this.unlocked = true
      return
    }
    try {
      this.view.requestPointerLock()?.catch(() => {
        this.unlocked = true
      })
    } catch {
      this.unlocked = true
    }
  }
  clear() {
    this.down.clear()
    this.firing = false
    this.aiming = false
    this.stickX = this.stickY = 0
    this.mouseDown = undefined
    this.pointer = undefined
    const joy = $('#joystick b')
    if (joy) joy.style.transform = ''
    $('.aim-hold')?.classList.remove('active')
  }
  suspend() {
    this.active = false
    this.captured = false
    if (document.pointerLockElement === this.view) document.exitPointerLock()
    $('#touch').hidden = true
    this.clear()
  }
  resume() {
    this.active = true
    this.unlocked = false
    $('#touch').hidden = !prefs.touch
    this.view.focus({ preventScroll: true })
    this.capture()
  }
  state(): Control {
    if (!this.active) return { ...idle(this.yaw, this.pitch), stance: this.stance }
    const k = (code: string) => Number(this.down.has(code))
    return {
      yaw: this.yaw,
      pitch: this.pitch,
      stance: this.stance,
      aim: this.aiming,
      third: prefs.third,
      forward: clamp(k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') + this.stickY, -1, 1),
      side: clamp(k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft') + this.stickX, -1, 1),
      sprint: !!(k('ShiftLeft') || k('ShiftRight') || this.stickY > 0.89),
      fire: this.firing,
    }
  }
  private touchSetup() {
    const root = $('#touch')
    const pad = (action: string, label: string, glyph: Icon, style = '') =>
      `<button class="pad ${style}" data-pad="${action}" aria-label="${label}">${icon(glyph)}</button>`
    root.innerHTML = `
      <div id="joystick"><b></b></div>
      <div class="top-touch">${pad('camera', 'Camera', 'Eye')}${pad('light', 'Flashlight', 'Flashlight')}${pad('map', 'Map', 'Map')}${pad('inventory', 'Inventory', 'Backpack')}${pad('pause', 'Pause', 'Pause')}</div>
      <div class="social-touch">${pad('talk', 'Hold to talk', 'Mic')}${pad('chat', 'Chat', 'MessageCircle')}${pad('wave', 'Wave', 'Hand')}</div>
      <div class="move-touch">${pad('KeyC', 'Crouch', 'PersonStanding')}${pad('Space', 'Jump', 'ArrowUpRight')}</div>
      ${pad('aim', 'Aim', 'Crosshair', 'aim-hold')}${pad('fire', 'Attack', 'Target', 'fire-hold')}
      ${pad('interact', 'Interact', 'Hand', 'hand-tap')}${pad('reload', 'Reload', 'RefreshCw', 'reload-tap')}${pad('next', 'Cycle weapons', 'ChevronsRight', 'cycle-tap')}`
    const joy = $('#joystick')
    let stickId: number | undefined
    function stickCenter() {
      const r = joy.getBoundingClientRect()
      return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5, r: r.width * 0.41 }
    }
    const updateStick = (e: PointerEvent) => {
      const { x, y, r } = stickCenter(),
        dx = e.clientX - x,
        dy = e.clientY - y
      const d = Math.max(r, Math.hypot(dx, dy))
      this.stickX = dx / d
      this.stickY = -dy / d
      $('#joystick b').style.transform =
        'translate(' + this.stickX * r + 'px,' + -this.stickY * r + 'px)'
    }
    joy.onpointerdown = (e) => {
      stickId = e.pointerId
      joy.setPointerCapture(stickId)
      updateStick(e)
    }
    joy.onpointermove = (e) => {
      if (stickId === e.pointerId) updateStick(e)
    }
    joy.onlostpointercapture = () => {
      stickId = undefined
      this.stickX = this.stickY = 0
      $('#joystick b').style.transform = ''
    }
    let lastX = 0,
      lastY = 0
    this.view.addEventListener('pointerdown', (e) => {
      if (!prefs.touch || !this.active) return
      this.view.setPointerCapture(e.pointerId)
      this.pointer = e.pointerId
      lastX = e.clientX
      lastY = e.clientY
    })
    this.view.addEventListener('pointermove', (e) => {
      if (!prefs.touch || e.pointerId !== this.pointer) return
      this.look((e.clientX - lastX) * 2.6, (e.clientY - lastY) * 2.6)
      lastX = e.clientX
      lastY = e.clientY
    })
    this.view.onlostpointercapture = () => {
      this.pointer = undefined
    }
    root.querySelectorAll<HTMLButtonElement>('[data-pad]').forEach((pad) => {
      const cmd = pad.dataset.pad!
      // Changing overlays on pointerdown lets the compatibility click land on
      // the new UI (for instance the backdrop can close pause immediately).
      if (['inventory', 'map', 'pause', 'chat', 'interact'].includes(cmd)) {
        pad.onclick = () => {
          if (this.active) this.onButton(cmd)
        }
        return
      }
      pad.onpointerdown = (e) => {
        e.preventDefault()
        if (!this.active) return
        pad.setPointerCapture(e.pointerId)
        if (cmd === 'aim') {
          this.aiming = !this.aiming
          pad.classList.toggle('active', this.aiming)
          return
        }
        if (cmd === 'fire') this.firing = true
        if (cmd === 'KeyC' || cmd === 'Space') this.press(cmd)
        else this.onButton(cmd)
      }
      pad.onlostpointercapture = () => {
        if (cmd === 'fire') this.firing = false
        if (cmd === 'talk') this.onButton('silence')
      }
      if (cmd === 'talk') pad.onpointerup = pad.onpointercancel = () => this.onButton('silence')
    })
  }
}
