import './style.css'
import { startArena } from './arena/game.js'
import { initTelemetry, trackEvent } from './analytics-client.js'
import { Multiplayer } from './multiplayer.js'
import { Display } from './display.js'
import { loadSurfaceTextures } from './surface-materials.js'
import { createClub, clubPlaces } from './club.js'
import { fiveLift } from './club-floor.js'
import { clubReach, fiveDuration, nextDropBeat, onDanceFloor, socialDistance } from '../shared/club.js'
import { createCity, streetPlaces } from './city.js'
import { Soundtrack } from './sound.js'
import { loadout } from './arcade.js'
import { EDGE, district, floorHeight, isWater, pierHeight, roadRoute } from './city-layout.js'
import { Interface, dances, dollars } from './interface.js'
import { deal, play } from './cards.js'
import { clamp, approach, angleDelta } from './random.js'

const STORAGE = 'nightshift.afterhours.v1'
const portEntrance = streetPlaces.find(p => p.id === 'port')
const get = (id) => document.getElementById(id)
function read() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE) || '{}') || {}
  } catch {
    return {}
  }
}
class Game {
  constructor() {
    const state = read()
    this.cash = Number.isFinite(state.cash) ? Math.max(0, state.cash) : 2500
    this.round = state.round?.hands && Array.isArray(state.round.deck) ? state.round : null
    this.seen = { ...(state.seen || {}) }
    this.job = ['pickup', 'drop'].includes(state.job) ? state.job : ''
    this.audioPref = state.sound !== false
    this.music = new Soundtrack([0, 1, 2].includes(state.track) ? state.track : 0)
    this.music.volume = clamp(Number.isFinite(state.volume) ? state.volume : 0.52, 0, 1)
    this.show = ['orbit', 'rush', 'drift'].includes(state.show) ? state.show : 'orbit'
    this.display = new Display(get('world'))
    this.club = createClub()
    this.city = null
    this.area = 'club'
    this.keys = new Set()
    this.stick = { x: 0, y: 0 }
    this.yaw = 0
    this.pitch = -0.036
    this.zoom = 3.52
    this.speed = 0
    this.vx = 0
    this.vz = 0
    this.jump = 0
    this.up = 0
    this.time = 0
    this.hudElapsed = 0
    this.cityClock = 0
    this.dancing = false
    this.clubSocial = null
    this.danceStyle = 0
    this.tipBeat = 0
    this.heat = 0
    this.weapon = Number.isInteger(state.weapon) && loadout[state.weapon] ? state.weapon : 0
    this.tags = Number.isSafeInteger(state.tags) ? Math.max(0, state.tags) : 0
    this.energy = 100
    this.nextShot = 0
    this.lastShot = -100
    this.route = null
    this.lastNoise = -100
    this.noiseCount = 0
    this.noiseCooldown = 0
    this.lastFine = -100
    this.touchRun = false
    this.touchBrake = false
    this.brakeUntil = 0
    this.fastUntil = 0
    this.tipsUntil = 0
    this.driving = false
    this.riding = false
    this.paused = false
    this.waypoint = this.job ? { area: 'street', id: 'delivery' } : null
    this.travelling = false
    this.drag = null
    this.visibilityPause = false
    this.net = new Multiplayer(this)
    this.ui = new Interface(this)
    this.inputs()
    this.camera(1, true)
    this.last = performance.now()
    this.display.frameIndex = 0
    this.loop = this.loop.bind(this)
    this.update(0.016)
    this.display.draw(this.world)
    requestAnimationFrame(this.loop)
  }
  get world() {
    return this.area === 'club' ? this.club : this.city
  }
  save() {
    if (this.net?.code) {
      try {
        localStorage.setItem(
          STORAGE,
          JSON.stringify({ ...read(), sound: this.audioPref, volume: this.music.volume })
        )
      } catch {}
      return
    }
    try {
      localStorage.setItem(
        STORAGE,
        JSON.stringify({
          cash: this.cash,
          weapon: this.weapon,
          tags: this.tags,
          round: this.round,
          seen: this.seen,
          job: this.job,
          track: this.music.index,
          sound: this.audioPref,
          volume: this.music.volume,
          show: this.show
        })
      )
    } catch {
      /* Private browsing can disable persistence. */
    }
  }
  unlock() {
    if (this.audioPref && !this.music.enabled) this.music.enable(true)
  }
  toggleAudio() {
    this.audioPref = !this.music.enabled
    this.music.enable(this.audioPref)
    this.save()
    this.ui.hud()
  }
  inputs() {
    const canvas = get('world')
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (this.ui.key(e)) return
      if (this.travelling) return
      if (e.target instanceof HTMLButtonElement && ['Enter', 'Space'].includes(e.code)) return
      const codes = [
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'KeyE',
        'KeyT',
        'KeyR',
        'KeyH',
        'KeyM',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Space',
        'ShiftLeft',
        'ShiftRight',
        'Slash',
        'KeyQ',
        'KeyF',
        'Digit1',
        'Digit2',
        'Digit3',
        'Digit4'
      ]
      if (!codes.includes(e.code)) return
      e.preventDefault()
      this.unlock()
      this.keys.add(e.code)
      if (e.repeat) return
      if (e.code === 'KeyQ') this.ui.open('loadout')
      else if (/^Digit[1-4]$/.test(e.code)) this.equip(Number(e.code.slice(-1)) - 1)
      else if (e.code === 'KeyF') this.fire()
      else if (e.code === 'KeyE') this.interact()
      else if (e.code === 'KeyT') this.talk()
      else if (e.code === 'KeyM') this.ui.open('map')
      else if (e.code === 'KeyR') this.ui.open('radio')
      else if (e.code === 'Space' && !this.driving) this.secondary()
      else if (e.code === 'KeyH') this.noise()
      else if (e.code === 'Slash') this.ui.open('help')
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    canvas.addEventListener('pointerdown', (e) => {
      if (this.ui.mode || this.travelling) return
      this.unlock()
      canvas.focus({ preventScroll: true })
      const rect = canvas.getBoundingClientRect()
      this.drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        travel: 0,
        started: this.time,
        shoot: e.button === 0,
        aimX: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        aimY: 1 - ((e.clientY - rect.top) / rect.height) * 2
      }
      canvas.setPointerCapture(e.pointerId)
      canvas.classList.add('dragging')
    })
    canvas.addEventListener('pointermove', (e) => {
      if (!this.drag || e.pointerId !== this.drag.id) return
      this.drag.travel += Math.abs(e.clientX - this.drag.x) + Math.abs(e.clientY - this.drag.y)
      this.yaw -= (e.clientX - this.drag.x) * 0.0054
      this.pitch = clamp(this.pitch + (e.clientY - this.drag.y) * 0.0037, -0.63, 0.53)
      this.drag.x = e.clientX
      this.drag.y = e.clientY
    })
    const release = (e) => {
      if (this.drag?.id === e.pointerId) {
        if (e.type === 'pointerup' && this.drag.shoot && this.drag.travel < 6 && this.area === 'club') {
          const person = this.club.personAt(this.display.camera, this.drag.aimX, this.drag.aimY)
          if (person) this.talk(person)
        }
        if (
          e.type === 'pointerup' &&
          this.drag?.shoot &&
          !this.drag.repeated &&
          this.drag.travel < 6 &&
          this.weapon &&
          this.area === 'street' &&
          !this.driving
        ) {
          this.fire(this.drag.aimX, this.drag.aimY)
        }
        this.drag = null
        canvas.classList.remove('dragging')
      }
    }
    canvas.addEventListener('pointerup', release)
    canvas.addEventListener('pointercancel', release)
    canvas.addEventListener('lostpointercapture', release)
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.zoom = clamp(this.zoom + e.deltaY * 0.003, 2.15, 5.15)
      },
      { passive: false }
    )
    const stick = get('stick')
    let finger = null
    const joystick = (e) => {
      const rect = stick.getBoundingClientRect(),
        dx = (e.clientX - rect.left - rect.width / 2) / (rect.width * 0.4),
        dy = (e.clientY - rect.top - rect.height / 2) / (rect.height * 0.4),
        l = Math.max(1, Math.hypot(dx, dy))
      this.stick.x = dx / l
      this.stick.y = dy / l
      stick.firstElementChild.style.transform =
        'translate(' + (dx / l) * 19 + 'px,' + (dy / l) * 19 + 'px)'
    }
    stick.addEventListener('pointerdown', (e) => {
      this.unlock()
      finger = e.pointerId
      stick.setPointerCapture(finger)
      joystick(e)
    })
    stick.addEventListener('pointermove', (e) => {
      if (finger === e.pointerId) joystick(e)
    })
    const up = (e) => {
      if (finger === e.pointerId) {
        finger = null
        this.stick = { x: 0, y: 0 }
        stick.firstElementChild.style.transform = ''
      }
    }
    stick.addEventListener('pointerup', up)
    stick.addEventListener('pointercancel', up)
    const brakeButton = document.querySelector('#touch [data-act="run"]')
    brakeButton.addEventListener('pointerdown', (e) => {
      if (!this.driving) return
      brakeButton.setPointerCapture(e.pointerId)
      this.touchBrake = true
    })
    const releaseBrake = () => {
      this.touchBrake = false
    }
    brakeButton.addEventListener('pointerup', releaseBrake)
    brakeButton.addEventListener('pointercancel', releaseBrake)
    brakeButton.addEventListener('lostpointercapture', releaseBrake)
    const fireButton = get('touch-fire')
    fireButton.addEventListener('pointerdown', (e) => {
      if (this.weapon !== 2) return
      fireButton.setPointerCapture(e.pointerId)
      this.touchFireAt = this.time
    })
    const releaseFire = () => {
      this.touchFireAt = null
    }
    fireButton.addEventListener('pointerup', releaseFire)
    fireButton.addEventListener('pointercancel', releaseFire)
    fireButton.addEventListener('lostpointercapture', releaseFire)
    window.addEventListener('resize', () => {
      this.display.resize()
      this.ui.hud()
    })
    window.addEventListener('blur', () => this.clearKeys())
    document.addEventListener('visibilitychange', () => {
      this.clearKeys()
      this.visibilityPause = document.hidden
      this.music.setPaused(this.paused || document.hidden)
      this.last = performance.now()
    })
  }
  clearKeys() {
    this.touchBrake = false
    this.brakeUntil = 0
    this.keys.clear()
    this.stick = { x: 0, y: 0 }
    this.drag = null
    this.touchFireAt = null
    get('world').classList.remove('dragging')
    get('stick').firstElementChild.style.transform = ''
  }
  pause(on) {
    this.paused = on
    this.music.setPaused(on || document.hidden)
    this.clearKeys()
  }
  places(area) {
    if (area === 'club') return clubPlaces
    return this.job ? [...streetPlaces, this.deliveryPlace()] : streetPlaces
  }
  deliveryPlace() {
    return this.job === 'pickup'
      ? {
          id: 'delivery',
          name: 'Satellite Records',
          category: 'Collect the record crate',
          icon: 'parcel',
          color: '#dcff75',
          x: 9.7,
          z: -31.7,
          arrival: [9.12, -31.5, -Math.PI / 2]
        }
      : {
          id: 'delivery',
          name: 'Mile Diner',
          category: 'Deliver the record crate',
          icon: 'parcel',
          color: '#dcff75',
          x: 9.7,
          z: 21.2,
          arrival: [9.12, 21.1, -Math.PI / 2]
        }
  }
  locationOf(place) {
    if (place.id === 'car' && this.city) return this.city.car.root.position
    if (place.id === 'police' && this.city) return this.city.police.root.position
    return place
  }
  dist(x, z) {
    const v = this.inCar ? this.city.car.root.position : this.world.hero.root.position
    return Math.hypot(x - v.x, z - v.z)
  }
  nearestPerson(range = 2.1) {
    let best = null,
      score = Infinity
    for (const a of this.world.people.actors) {
      if (a === this.world.hero) continue
      const p = a.root.position, club = this.area === 'club'
      const d = club ? socialDistance(a, this.position, p) : this.dist(p.x, p.z)
      if (d > range) continue
      // When shoulders overlap, looking at a guest breaks the proximity tie.
      const facing = club ? ((this.position.x - p.x) * Math.sin(this.yaw) +
        (this.position.z - p.z) * Math.cos(this.yaw)) / (this.dist(p.x, p.z) || 1) : 0
      const rank = d - 0.4 * facing
      if (rank < score) {
        best = a
        score = rank
      }
    }
    return best
  }
  get inCar() {
    return this.driving || this.riding
  }
  get position() {
    return this.inCar ? this.city.car.root.position : this.world.hero.root.position
  }
  get district() {
    return this.area === 'club' ? 'Club Eclipse' : district(this.position.x, this.position.z)
  }
  ground(x, z) {
    return this.area === 'club' ? 0 : Math.max(floorHeight(x, z), pierHeight(x, z))
  }
  guidance() {
    if (!this.waypoint || this.area !== 'street' || this.waypoint.area !== 'street') return null
    const place = this.places('street').find((p) => p.id === this.waypoint.id)
    if (!place) return null
    const a = this.position,
      b = this.locationOf(place),
      last = this.route
    if (
      !last ||
      last.id !== place.id ||
      Math.hypot(a.x - last.x, a.z - last.z) > 35 ||
      Math.hypot(b.x - last.ex, b.z - last.ez) > 25
    ) {
      this.route = {
        id: place.id,
        x: a.x,
        z: a.z,
        ex: b.x,
        ez: b.z,
        path: roadRoute({ x: a.x, z: a.z }, { x: b.x, z: b.z })
      }
    }
    return this.route.path
  }
  equip(index) {
    if (!Number.isInteger(index) || !loadout[index]) return
    if (this.net.code) this.net.action('equip', { index })
    this.weapon = index
    this.city?.arcade.equip(this.area === 'street' && !this.inCar ? index : 0)
    if (this.city) this.city.hero.armed = this.area === 'street' && !this.inCar && index > 0
    this.save()
    this.ui.controls()
    this.ui.hud()
    this.ui.toast(
      index
        ? loadout[index].name + (this.area === 'club' ? ' · Ready outside' : ' equipped')
        : 'Gear holstered',
      1500
    )
  }
  fire(x = 0, y = 0) {
    if (this.ui.mode || this.travelling || this.inCar) return
    if (!this.weapon) {
      this.ui.open('loadout')
      return
    }
    if (this.area !== 'street') {
      this.ui.toast('Use your loadout outside Club Eclipse', 1500)
      return
    }
    this.city.arcade.fire(this, x, y)
  }
  nextActivity() {
    if (this.job) return { area: 'street', id: 'delivery', label: this.deliveryPlace().category }
    if (this.area === 'street') {
      const district = this.district
      if (this.dist(83, 108) < 26)
        return { area: 'street', id: 'arcade', label: 'Tag a hologram at Pulse Yard' }
      if (district === 'Solana Beach')
        return { area: 'street', id: 'beach', label: 'Explore Solana Pier' }
      if (district === 'Port Calder')
        return { area: 'street', id: 'port', label: 'Find the dockside targets' }
      if (this.driving) return { area: 'street', id: 'beach', label: 'Drive to Solana Beach' }
    }
    if (!this.seen.blackjack)
      return { area: 'club', id: 'table', label: 'Play a hand of blackjack' }
    if (!this.seen.drive)
      return { area: 'street', id: 'car', label: 'Take the Comet GT for a spin' }
    if (!this.seen.courier)
      return { area: 'street', id: 'dispatch', label: 'Pick up a night courier run' }
    return { area: 'street', id: 'highway', label: 'Explore the Shoreline Freeway' }
  }
  objective() {
    if (this.waypoint) {
      const w = this.places(this.waypoint.area).find((p) => p.id === this.waypoint.id)
      if (w) {
        if (this.waypoint.area !== this.area)
          return (
            (this.area === 'club' ? 'Exit to Neon Mile' : 'Enter Club Eclipse') + ' · ' + w.name
          )
        const p = this.locationOf(w)
        const d = this.dist(p.x, p.z)
        return w.name + ' · ' + (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m')
      }
    }
    return this.nextActivity().label
  }
  openObjective() {
    if (this.waypoint) {
      this.ui.mapTo(this.waypoint.area, this.waypoint.id)
      return
    }
    const { area, id } = this.nextActivity()
    this.ui.mapTo(area, id)
  }
  context() {
    if (this.inCar) return { id: 'leave-car', zone: 'COMET GT', label: 'Leave vehicle' }
    if (this.clubSocial) {
      return {
        id: 'end-social',
        zone: this.clubSocial.kind === 'dance' ? dances[this.danceStyle] + ' · ' + this.socialGuest.name : this.socialGuest.name,
        label: this.clubSocial.kind === 'dance' ? 'Leave the duet' : 'Cancel high five'
      }
    }
    if (this.dancing)
      return { id: 'dance', zone: 'DANCING · ' + dances[this.danceStyle], label: 'Stop dancing' }
    const pos = this.world.hero.root.position
    if (this.area === 'club') {
      if (this.dist(10.9, -1.1) < 3.12)
        return {
          id: 'table',
          zone: 'BLACKJACK LOUNGE',
          label: this.round && !this.round.done ? 'Resume hand' : 'Play blackjack'
        }
      if (this.dist(0, -8.25) < 3.0) return { id: 'dj', zone: 'SOUND SYSTEM', label: 'Mix a track' }
      if (Math.abs(pos.x + 10.78) < 2.4 && Math.abs(pos.z - 1.15) < 4.97)
        return { id: 'bar', zone: 'ECLIPSE BAR', label: 'Order a drink' }
      if (this.dist(0, 12.2) < 2.32)
        return { id: 'exit', zone: 'NEON MILE', label: 'Leave the club' }
      if (onDanceFloor(pos.x, pos.z))
        return { id: 'dance', zone: 'DANCE FLOOR', label: 'Start dancing' }
    } else {
      if (this.job && this.dist(this.deliveryPlace().x, this.deliveryPlace().z) < 2.15)
        return {
          id: 'delivery',
          zone: this.deliveryPlace().name,
          label: this.job === 'pickup' ? 'Collect crate' : 'Deliver crate'
        }
      if (this.dist(-12.25, 4) < 2.6)
        return { id: 'club', zone: 'CLUB ECLIPSE', label: 'Enter the club' }
      const car = this.city.car.root.position
      if (this.dist(car.x, car.z) < 2.8)
        return {
          id: this.net?.state?.car.driver ? 'ride' : 'car',
          zone: 'COMET GT',
          label: this.net?.state?.car.passenger
            ? 'Both seats occupied'
            : this.net?.state?.car.driver
              ? 'Ride in the passenger seat'
              : 'Drive the car'
        }
      if (this.dist(portEntrance.x, portEntrance.z - 3) < 4)
        return { id: 'arena', zone: 'PORT CALDER · DRYDOCK', label: 'Enter PvP arena' }
      if (this.dist(10.64, -7.46) < 2.31)
        return {
          id: 'dispatch',
          zone: 'NIGHT DISPATCH',
          label: this.job ? 'View delivery' : 'Take courier work'
        }
    }
    const person = this.nearestPerson(2.07)
    if (person)
      return {
        id: 'talk',
        person,
        zone: person.role === 'police' ? 'CITY POLICE' : 'NEARBY',
        label: 'Talk to ' + person.name
      }
    return {
      id: 'map',
      zone: this.district,
      label: 'Explore the map',
      key: 'M'
    }
  }
  interact() {
    if (this.ui.mode || this.travelling) return
    const { id, person } = this.context()
    if (id === 'arena') return this.enterArena()
    if (id === 'end-social') this.stopClubSocial()
    else if (id === 'dance') {
      this.dancing = !this.dancing
      this.world.hero.style = this.danceStyle
      this.tipBeat = this.music.beat
      this.world.hero.anim = this.dancing ? 'dance' : 'idle'
      this.ui.controls()
      if (this.dancing) this.ui.toast('Space changes your move · Keep dancing to earn tips')
    } else if (['table', 'dj', 'bar', 'dispatch', 'map'].includes(id)) this.ui.open(id)
    else if (id === 'club') this.transfer('club', [0, 10, 0], 'Club Eclipse')
    else if (id === 'exit') this.transfer('street', [-9.13, 4, -1.36], 'Neon Mile')
    else if (id === 'car') this.enterCar()
    else if (id === 'ride') this.net.action('ride')
    else if (id === 'leave-car') this.leaveCar()
    else if (id === 'talk') this.talk(person)
    else if (id === 'delivery') this.deliver()
    this.ui.hud()
  }
  secondary() {
    if (this.ui.mode) return
    if (this.clubSocial?.kind === 'five') return
    if (this.dancing) {
      this.danceStyle = (this.danceStyle + 1) % 3
      this.world.hero.style = this.danceStyle
      this.ui.toast(dances[this.danceStyle], 1250)
    } else if (this.inCar) this.noise()
    else if (matchMedia('(pointer:coarse)').matches && this.nearestPerson(this.area === 'club' ? clubReach : 2.1)) this.talk()
    else if (this.jump <= 0.001) this.up = 4.65
  }
  enterArena() {
    this.save()
    const url = new URL(location.href)
    url.searchParams.set('arena', '1')
    location.assign(url)
  }
  mark(area, id) {
    this.route = null
    this.waypoint = { area, id }
    this.ui.hud()
    this.ui.toast('Waypoint set · ' + this.places(area).find((v) => v.id === id).name, 1800)
  }
  goTo(area, id, takeCar = false) {
    if (this.net.code) return this.net.action('travel', { area, place: id, drive: takeCar })
    const p = this.places(area).find((v) => v.id === id)
    if (!p) return
    let arrival = p.arrival
    if (id === 'car' && this.city) {
      const side = this.besideCar()
      arrival = [side.x, side.z, this.city.car.root.rotation.y + Math.PI * 0.5]
    }
    if (id === 'police' && this.city) {
      const officer = this.city.police.root.position
      arrival = [clamp(officer.x - 1.26, -EDGE, EDGE), officer.z + 0.73, -1.13]
    }
    this.transfer(area, arrival, p.name, this.driving || takeCar ? p.parking : null)
  }
  transfer(area, arrival, name, parking = null) {
    if (this.net.code) return this.net.action('travel', { area, place: 'door' })
    if (this.travelling) return
    this.stopClubSocial()
    this.travelling = true
    this.clearKeys()
    get('transition').classList.add('flash')
    setTimeout(async () => {
      if (this.driving && !parking) this.leaveCar(false)
      if (area === 'street' && !this.city) {
        await loadSurfaceTextures(['asphalt', 'sand', 'wood'])
        this.city = createCity(this.club.art)
      }
      this.area = area
      const cam = this.display.camera
      cam.far = area === 'street' ? 1550 : 180
      cam.updateProjectionMatrix()
      this.music.place(area === 'street')
      const hero = this.world.hero
      hero.root.position.set(arrival[0], this.ground(arrival[0], arrival[1]), arrival[1])
      this.yaw = arrival[2]
      this.pitch = -0.036
      hero.root.rotation.y = this.yaw + Math.PI
      this.jump = 0
      this.up = 0
      this.dancing = false
      this.speed = 0
      this.vx = 0
      this.vz = 0
      hero.anim = 'idle'
      hero.speed = 0
      if (parking) {
        const c = this.city.car
        c.root.position.set(parking[0], this.ground(parking[0], parking[1]) + 0.022, parking[1])
        c.root.rotation.set(0, parking[2], 0)
        c.park()
        this.enterCar(false)
      } else if (this.city) {
        this.city.arcade.equip(area === 'street' ? this.weapon : 0)
        this.city.hero.armed = area === 'street' && this.weapon > 0
      }
      if (area === 'street') this.city.tick(this.cityClock, 0, this.position, this.time)
      this.camera(1, true)
      this.display.frameIndex = 0
      this.world.people.ship()
      this.ui.controls()
      this.ui.hud()
      this.travelling = false
      get('transition').classList.remove('flash')
      this.ui.toast(name, 1400)
    }, 170)
  }
  placeInRoom(p, car) {
    this.setClubSocial(null)
    if (this.ui.mode === 'talk') {
      this.endTalk(false)
      this.ui.close()
    }
    if (p.area === 'street' && !this.city) this.city = createCity(this.club.art)
    this.area = p.area
    this.driving = car.driver === p.id
    this.riding = car.passenger === p.id
    if (this.city) {
      const c = this.city.car
      c.root.position.set(car.x, car.y, car.z)
      c.root.rotation.set(0, car.yaw, 0)
      c.park()
      this.city.tracks.resetContacts()
      this.city.arcade.equip(p.area === 'street' && !this.inCar ? this.weapon : 0)
    }
    const hero = this.world.hero
    hero.root.position.set(p.x, this.inCar ? -20 : this.ground(p.x, p.z), p.z)
    hero.root.rotation.y = p.yaw
    this.yaw = p.yaw + Math.PI
    this.pitch = this.inCar ? -0.17 : -0.036
    this.jump = this.up = this.vx = this.vz = this.speed = 0
    this.dancing = false
    hero.anim = 'idle'
    hero.speed = 0
    this.display.camera.far = this.area === 'street' ? 1550 : 180
    this.display.camera.updateProjectionMatrix()
    this.music.place(this.area === 'street')
    this.camera(1, true)
    this.display.frameIndex = 0
    this.ui.controls()
    if (!this.ui.mode) get('world').focus({ preventScroll: true })
  }
  enterCar(announce = true) {
    if (this.net.code) return this.net.action('enter')
    this.city.tracks.resetContacts()
    this.driving = true
    this.city.arcade.equip(0)
    this.city.hero.armed = false
    this.dancing = false
    this.world.hero.root.position.y = -20
    this.yaw = this.city.car.root.rotation.y + Math.PI
    this.pitch = -0.17
    if (!this.seen.drive) {
      this.seen.drive = true
      this.save()
    }
    this.ui.controls()
    if (announce) this.ui.toast('W / S accelerate and reverse · A / D steer · H honks')
  }
  besideCar() {
    const car = this.city.car.root,
      p = car.position,
      yaw = car.rotation.y
    for (const [side, along] of [
      [1.7, 0],
      [-1.7, 0],
      [0, -3],
      [0, 3],
      [2.5, 0],
      [-2.5, 0]
    ]) {
      const x = clamp(
          p.x + side * Math.cos(yaw) + along * Math.sin(yaw),
          -EDGE + 0.35,
          EDGE - 0.35
        ),
        z = clamp(p.z - side * Math.sin(yaw) + along * Math.cos(yaw), -EDGE + 0.35, EDGE - 0.35)
      if (!isWater(x, z) && this.city.colliders.clear(x, z, 0.32)) return { x, z }
    }
    return { x: p.x, z: p.z }
  }
  leaveCar(announce = true) {
    if (this.net.code) return this.net.action('leaveCar')
    const car = this.city.car,
      h = this.world.hero,
      { x, z } = this.besideCar()
    car.park()
    this.city.tracks.resetContacts()
    this.driving = false
    this.city.arcade.equip(this.weapon)
    h.armed = !!this.weapon
    h.root.position.set(x, this.ground(x, z), z)
    h.root.rotation.y = car.root.rotation.y
    this.jump = 0
    this.up = 0
    this.speed = 0
    this.vx = 0
    this.vz = 0
    this.ui.controls()
    if (announce) this.ui.toast('Back on foot', 1200)
  }
  talk(a = this.nearestPerson(clubReach)) {
    if (this.inCar || this.ui.mode || this.travelling) return
    if (!a || (this.area === 'club' && socialDistance(a, this.position, a.root.position) > clubReach)) {
      this.ui.toast('Move closer to someone to talk', 1700)
      return
    }
    this.stopClubSocial()
    if (this.net.code) {
      this.net.action('talk', { npc: a.id })
      if (this.area === 'club') return
    }
    this.startTalk(a)
  }
  startTalk(a) {
    if (this.dancing) {
      this.dancing = false
      this.ui.controls()
    }
    this.talking = a
    this.oldAnim = a.anim
    this.oldTurn = a.root.rotation.y
    a.anim = 'talk'
    const p = this.world.hero.root.position
    a.root.rotation.y = Math.atan2(p.x - a.root.position.x, p.z - a.root.position.z)
    this.world.hero.root.rotation.y = a.root.rotation.y + Math.PI
    this.dialogue = a.greeting ?? (a.role === 'police'
        ? 'Evening. Music sounds good from here. Keep the horn down on my block.'
        : [
            'Follow the lights over the water. The wheel is right out on Solana Pier.',
            'I take Harbor Way when the freeway gets busy. It runs straight down to the docks.',
            'See those rings at Pulse Yard? I can never tag the last one.',
            'Eclipse is still open. You can hear the bass from the sidewalk.'
          ][a.id % 4])
    this.ui.open('talk')
  }
  endTalk(notifyRoom = true) {
    if (this.talking) {
      if (notifyRoom && this.net.ready) this.net.action('talk', { npc: null })
      this.talking.anim = this.oldAnim
      this.talking.root.rotation.y = this.oldTurn
      this.talking = null
    }
  }
  clubAction(kind) {
    const a = this.talking
    if (this.area !== 'club' || this.ui.mode !== 'talk' || !a) return
    if (kind === ({ dj: 'dj', bar: 'bar', dealer: 'table' })[a.role]) {
      this.ui.open(kind)
      return
    }
    if (kind === 'drop' && a.role === 'dj') {
      if (this.music.dropBeat != null && this.music.beat < this.music.dropBeat + 8) {
        this.ui.toast('Lux already has a drop queued')
        return
      }
      if (this.net.code) this.net.action('clubSocial', { npc: a.id, kind })
      else {
        this.music.dropBeat = nextDropBeat(this.music.beat)
        this.ui.toast('Lux is counting in the drop')
      }
      this.ui.close()
      return
    }
    if (a.role !== 'guest' || !['five', 'dance'].includes(kind)) return
    const yaw = this.world.hero.root.rotation.y
    if (this.net.code) this.net.action('clubSocial', { npc: a.id, kind })
    this.ui.close()
    if (!this.net.code) this.setClubSocial({ npc: a.id, kind, at: this.time, yaw })
  }
  setClubSocial(social) {
    if (!social && !this.clubSocial) return
    const guest = social && this.club.people.actors.find((a) => a.id === social.npc)
    if (social && (!guest || this.area !== 'club')) return
    this.clubSocial = social
    this.socialGuest = guest
    this.dancing = social?.kind === 'dance'
    this.club.hero.inStep = this.dancing
    this.club.hero.five = 0
    this.tipBeat = this.music.beat
    if (social) {
      this.yaw = social.yaw + Math.PI
      this.club.hero.root.rotation.y = social.yaw
      this.club.hero.style = this.danceStyle
      this.ui.toast(this.dancing ? 'Dancing with ' + guest.name + ' · Change your move to lead' : 'High five with ' + guest.name, 1900)
    }
    this.ui.controls()
  }
  stopClubSocial() {
    if (!this.clubSocial) return
    if (this.net.ready) this.net.action('clubSocial', { kind: 'end' })
    this.setClubSocial(null)
  }
  moveClub(dt, driveX, driveZ) {
    const time = this.net.ready ? this.net.time : this.time
    const peers = this.net.peers.filter((p) => p.area === 'club')
    const sessions = []
    const addSession = (person, talk, social, style) => {
      if (social) {
        const age = time - social.at
        if (social.kind !== 'five' || age < fiveDuration)
          sessions.push({ ...social, x: person.x, z: person.z, style, age })
      } else if (talk != null) sessions.push({ npc: talk, kind: 'talk', x: person.x, z: person.z })
    }
    if (this.clubSocial?.kind === 'five') {
      const age = time - this.clubSocial.at
      if (age >= fiveDuration) this.setClubSocial(null)
      else {
        const lift = fiveLift(age), pos = this.socialGuest.root.position
        if (lift === 1 && this.club.hero.five < 1 && this.dist(pos.x, pos.z) < 0.9)
          this.music.cue('clap')
        this.club.hero.five = lift
      }
    }
    addSession(this.position, this.talking?.id, this.clubSocial, this.danceStyle)
    for (const p of peers) addSession(p, p.talk, p.social, p.style)
    const floor = this.club.crowdFloor
    floor.player.order = 100 + (this.net.state?.self.slot ?? 0)
    floor.player.vx = this.vx
    floor.player.vz = this.vz
    floor.advance(dt, {
      time, beat: this.music.beat, driveX, driveZ, sessions, peers,
      dropBeat: this.music.dropBeat, cheering: this.cheerUntil > this.time
    })
    this.vx = floor.player.vx
    this.vz = floor.player.vz
  }
  ask() {
    const a = this.talking
    this.dialogue = a?.tip ?? (a?.role === 'police'
        ? 'Night Dispatch pays for record deliveries. Look for the green kiosk across the road.'
        : 'Look for the Comet on your map. Route 8 runs east from Neon Mile to the beach.')
  }
  buy(item) {
    if (this.net.code) {
      this.net.action('drink', { item })
      this.ui.close()
      return
    }
    const cost = item === 'soda' ? 10 : 25
    if (this.cash < cost) {
      this.ui.toast('You need ' + dollars(cost) + ' for that drink')
      return
    }
    this.cash -= cost
    if (item === 'soda') this.fastUntil = this.time + 30
    else this.tipsUntil = this.time + 60
    this.save()
    this.ui.close()
    this.music.cue('buy')
    this.ui.toast(
      item === 'soda'
        ? 'Citrus soda · Sprint boost for 30 seconds'
        : 'Midnight fizz · Double dance tips for one minute'
    )
  }
  cards(move, bet) {
    if (this.net.code)
      return this.net.action('cards', { move, bet, version: this.net.state?.table.version })
    if (move === 'deal' && this.round && !this.round.done) return
    const result = move === 'deal' ? deal(this.cash, bet) : play(this.round, this.cash, move)
    if (!result) return
    this.cash = result.cash
    this.round = result.round
    this.seen.blackjack = true
    this.save()
    this.music.cue(this.round.done && this.round.payout > 0 ? 'win' : 'card')
  }
  acceptJob() {
    if (this.net.code) return this.net.action('job', { stage: '' })
    if (this.job) return
    this.job = 'pickup'
    this.waypoint = { area: 'street', id: 'delivery' }
    this.save()
    this.ui.toast('Courier run started · Collect the crate at Satellite Records')
  }
  deliver() {
    if (this.net.code) return this.net.action('job', { stage: this.job })
    if (this.job === 'pickup') {
      this.job = 'drop'
      this.waypoint = { area: 'street', id: 'delivery' }
      this.ui.toast('Crate collected · Deliver it to Mile Diner')
    } else if (this.job === 'drop') {
      this.job = ''
      this.cash += 250
      this.seen.courier = true
      this.waypoint = null
      this.music.cue('win')
      this.ui.toast('Delivery complete · +$250')
    }
    this.save()
  }
  noise() {
    if (this.net.code) return this.net.action('noise')
    if (this.time < this.noiseCooldown || this.ui.mode) return
    this.noiseCooldown = this.time + 0.58
    if (this.area === 'club') {
      this.music.cue('cheer')
      this.ui.toast('The crowd cheers back', 1550)
      this.cheerUntil = this.time + 3.5
      return
    }
    this.music.cue('horn')
    this.noiseCount = this.time - this.lastNoise < 7 ? this.noiseCount + 1 : 1
    this.lastNoise = this.time
    if (this.noiseCount > 1 && this.time - this.lastFine > 5) {
      this.heat = Math.min(5, this.heat + 1)
      this.ui.toast('Noise complaint · Police are approaching', 2300)
    } else
      this.ui.toast(
        this.driving ? 'Horn · Officer Vega looks over' : 'Officer Vega asks you to keep it down',
        2000
      )
    this.ui.hud()
  }
  police(dt) {
    const v = this.city.police,
      position = v.root.position
    if (v.anim === 'talk') return
    const target = this.inCar ? this.city.car.root.position : this.world.hero.root.position
    const chase = this.heat > 0
    const tx = chase ? target.x : -8.73,
      tz = chase ? target.z : Math.sin(this.cityClock * 0.079) * 10.35
    const dx = tx - position.x,
      dz = tz - position.z,
      dist = Math.hypot(dx, dz)
    if (chase && dist < 1.5) {
      if (this.driving) this.leaveCar(false)
      const fee = Math.min(this.cash, 40 * this.heat)
      this.cash -= fee
      this.heat = 0
      this.noiseCount = 0
      this.lastFine = this.time
      this.world.hero.root.position.set(-9.48, 0.13, 1.25)
      v.root.position.set(-8.7, 0.13, 2.55)
      this.speed = 0
      this.vx = 0
      this.vz = 0
      this.save()
      this.ui.toast('Officer Vega issued a noise citation · −' + dollars(fee), 3800)
      return
    }
    const move = Math.min(dist, (chase ? 2.9 + this.heat * 0.21 : 0.85) * dt)
    if (dist > 0.075) {
      position.x += (dx / dist) * move
      position.z += (dz / dist) * move
      v.root.rotation.y += angleDelta(v.root.rotation.y, Math.atan2(dx, dz)) * Math.min(1, dt * 6)
      v.anim = 'walk'
      v.speed = move / Math.max(dt, 0.001)
    } else {
      v.anim = 'idle'
      v.speed = 0
    }
    position.y = this.ground(position.x, position.z)
    if (chase && this.time - this.lastNoise > 30 && dist > 12) {
      this.heat--
      this.lastNoise = this.time
      if (!this.heat) this.ui.toast('The noise complaint has cleared')
    }
  }
  move(dt) {
    const hero = this.world.hero,
      pos = hero.root.position,
      keys = this.keys
    const pressed = (...k) => (k.some((code) => keys.has(code)) ? 1 : 0)
    const input = !this.ui.mode && !this.travelling
    if (input) this.yaw += (pressed('ArrowLeft') - pressed('ArrowRight')) * 1.98 * dt
    const fx = input ? pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown') - this.stick.y : 0
    const side = input ? pressed('KeyD') - pressed('KeyA') + this.stick.x : 0
    const l = Math.max(1, Math.hypot(fx, side)),
      sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || this.touchRun
    const sp = sprint ? (this.time < this.fastUntil ? 6.7 : 5.1) : 2.65
    const dx = (side * Math.cos(this.yaw) - fx * Math.sin(this.yaw)) / l,
      dz = (-fx * Math.cos(this.yaw) - side * Math.sin(this.yaw)) / l
    if (input && Math.abs(side) + Math.abs(fx) > 0.1) {
      if (this.clubSocial) this.stopClubSocial()
      else if (this.dancing) {
        this.dancing = false
        this.ui.controls()
      }
    }
    if (this.area === 'club') this.moveClub(dt, dx * sp, dz * sp)
    else {
      this.vx = approach(this.vx, dx * sp, input ? 13 : 29, dt)
      this.vz = approach(this.vz, dz * sp, input ? 13 : 29, dt)
      this.moveStreet(dt)
    }
    this.speed = Math.hypot(this.vx, this.vz)
    if (this.clubSocial) {
      const partner = this.socialGuest.root.position
      const yaw = Math.atan2(partner.x - pos.x, partner.z - pos.z)
      hero.root.rotation.y += angleDelta(hero.root.rotation.y, yaw) * (1 - Math.exp(-dt * 12))
    } else if (this.speed > 0.1 && !this.dancing && !this.talking)
      hero.root.rotation.y +=
        angleDelta(hero.root.rotation.y, Math.atan2(this.vx, this.vz)) * Math.min(1, dt * 12)
    this.up -= 13.5 * dt
    this.jump = Math.max(0, this.jump + this.up * dt)
    if (!this.jump) this.up = 0
    pos.y = this.ground(pos.x, pos.z) + this.jump
    if (this.area === 'street' && isWater(pos.x, pos.z) && !pierHeight(pos.x, pos.z))
      pos.y -= 1.05 + 0.057 * Math.sin(this.time * 1.74)
    hero.anim = this.clubSocial?.kind === 'five' ? 'five' : this.dancing ? 'dance'
      : this.talking && this.area === 'club' ? 'talk' : this.speed > 0.11 ? 'walk' : 'idle'
    hero.speed = this.speed
    if (!this.net.code && this.dancing && onDanceFloor(pos.x, pos.z) && this.music.beat - this.tipBeat >= 32) {
      this.tipBeat = this.music.beat
      const tip = this.time < this.tipsUntil ? 40 : 20
      this.cash += tip
      this.seen.dance = true
      this.save()
      this.music.cue('win')
      this.ui.toast('Dance floor tip · +' + dollars(tip), 1850)
    }
  }
  moveStreet(dt) {
    const hero = this.city.hero, pos = hero.root.position
    const [xmin, xmax, zmin, zmax] = this.world.limits
    const allowed = (x, z) => {
      if (!this.world.colliders.clear(x, z)) return false
      for (const vehicle of [this.city.car, this.city.copCar]) {
        const car = vehicle.root,
          cos = Math.cos(car.rotation.y),
          sin = Math.sin(car.rotation.y),
          dx = x - car.position.x,
          dz = z - car.position.z
        if (
          Math.abs(dx * cos - dz * sin) < 1.06 &&
          Math.abs(dx * sin + dz * cos) < 2.2 &&
          Math.hypot(dx, dz) < Math.hypot(pos.x - car.position.x, pos.z - car.position.z)
        )
          return false
      }
      for (const a of this.world.people.actors) {
        if (a === hero || Math.abs(a.root.position.y - pos.y) > 1) continue
        const ox = x - a.root.position.x,
          oz = z - a.root.position.z
        if (
          ox * ox + oz * oz < 0.195 &&
          ox * ox + oz * oz < (pos.x - a.root.position.x) ** 2 + (pos.z - a.root.position.z) ** 2
        )
          return false
      }
      return true
    }
    const x = clamp(pos.x + this.vx * dt, xmin, xmax),
      z = clamp(pos.z + this.vz * dt, zmin, zmax)
    if (allowed(x, pos.z)) pos.x = x
    if (allowed(pos.x, z)) pos.z = z
  }
  drive(dt) {
    const c = this.city.car,
      k = this.keys,
      allow = !this.ui.mode && !this.travelling
    const throttle = allow
      ? Number(k.has('KeyW') || k.has('ArrowUp')) -
        Number(k.has('KeyS') || k.has('ArrowDown')) -
        this.stick.y
      : 0
    const steer = allow
      ? Number(k.has('KeyA') || k.has('ArrowLeft')) -
        Number(k.has('KeyD') || k.has('ArrowRight')) -
        this.stick.x
      : 0
    const brake = k.has('Space') || this.touchBrake || this.time < this.brakeUntil || !allow
    const p = c.root.position
    const canOccupy = (x, z, yaw) => this.driveClear(x, z, yaw, p)
    c.root.rotation.y = c.motion.advance(
      p,
      c.root.rotation.y,
      dt,
      throttle,
      steer,
      brake,
      canOccupy
    )
    c.animate(dt, c.motion.braking, this.city.tracks, this.city.tracks.clock.value)
    if (!this.drag && Math.abs(c.speed) > 0.7) {
      const sign = Math.sign(c.speed),
        bodyYaw = c.root.rotation.y
      const travel = Math.atan2(sign * c.motion.vx, sign * c.motion.vz)
      const look = bodyYaw + 0.28 * angleDelta(bodyYaw, travel) * Math.min(1, c.groundSpeed / 12)
      this.yaw += angleDelta(this.yaw, look + Math.PI) * (1 - Math.exp(-3.1 * dt))
    }
  }
  driveClear(x, z, yaw, previous) {
    const city = this.city,
      dx = Math.sin(yaw) * 1.35,
      dz = Math.cos(yaw) * 1.35
    const free = (px, pz) =>
      Math.abs(px) < EDGE - 1 &&
      Math.abs(pz) < EDGE - 1 &&
      !isWater(px, pz) &&
      city.colliders.clear(px, pz, 1.06)
    if (!free(x, z) || !free(x + dx, z + dz) || !free(x - dx, z - dz)) return false
    const approaching = (v) => {
      const distance = (x - v.x) ** 2 + (z - v.z) ** 2
      return distance < 2.55 ** 2 && distance < (previous.x - v.x) ** 2 + (previous.z - v.z) ** 2
    }
    return !approaching(city.copCar.root.position) && !city.traffic.some(approaching)
  }
  camera(dt, snap = false) {
    const world = this.world,
      cam = this.display.camera,
      isCar = this.inCar
    const p = isCar ? this.city.car.root.position : world.hero.root.position
    if (this.riding) {
      // Move with the rendered seat. The camera still eases changes to its orbit.
      if (!snap && this.rideCameraAnchor) cam.position.sub(this.rideCameraAnchor).add(p)
      this.rideCameraAnchor ??= p.clone()
      this.rideCameraAnchor.copy(p)
    } else this.rideCameraAnchor = null
    const d = isCar ? 6.45 : this.zoom,
      side = isCar ? 0.1 : this.weapon && this.area === 'street' ? 0.78 : 0.54
    const ox = Math.sin(this.yaw) * d + Math.cos(this.yaw) * side,
      oz = Math.cos(this.yaw) * d - Math.sin(this.yaw) * side
    const limits = world.limits
    let fraction = 1
    if (ox > 0.001) fraction = Math.min(fraction, (limits[1] + 0.17 - p.x) / ox)
    if (ox < -0.001) fraction = Math.min(fraction, (limits[0] - 0.17 - p.x) / ox)
    if (oz > 0.001) fraction = Math.min(fraction, (limits[3] + 0.18 - p.z) / oz)
    if (oz < -0.001) fraction = Math.min(fraction, (limits[2] - 0.18 - p.z) / oz)
    fraction = clamp(fraction, 0.09, 1)
    const height = isCar ? 2.26 : 1.88
    const x = p.x + ox * fraction,
      z = p.z + oz * fraction,
      y = Math.max(0.42, p.y + height - Math.sin(this.pitch) * d * 0.71)
    const blend = snap ? 1 : 1 - Math.exp(-13 * dt)
    cam.position.x += (x - cam.position.x) * blend
    cam.position.y += (y - cam.position.y) * blend
    cam.position.z += (z - cam.position.z) * blend
    cam.rotation.order = 'YXZ'
    cam.rotation.y = this.yaw
    cam.rotation.x = this.pitch
  }
  update(dt) {
    this.time += dt
    if (this.net.code && !this.net.ready) return
    const shared = this.net.ready
    if (shared) this.net.syncMusic()
    if (this.area === 'club')
      this.club.tick(
        shared ? this.net.time : this.time,
        this.music.beat,
        this.music.index,
        this.show,
        this.music.dropBeat
      )
    else {
      this.cityClock = shared ? this.net.time : this.cityClock + dt
      this.city.tick(this.cityClock, dt, this.position, shared ? this.net.time : this.time, shared)
      if (shared) this.net.syncStreet(dt)
      else this.police(dt)
    }
    if (this.driving) this.drive(dt)
    else if (!this.riding) this.move(dt)
    this.music.motor(this.inCar ? this.city.car.speed : null)
    this.camera(dt)
    this.ui.pointAtPerson()
    const amp = this.cheerUntil > this.time ? 1.55 : 1
    if (this.time - this.lastShot > 0.5) this.energy = Math.min(100, this.energy + dt * 20)
    if (this.area === 'street') {
      if (this.weapon === 2 && !this.inCar) {
        if (
          this.keys.has('KeyF') ||
          (this.touchFireAt != null && this.time - this.touchFireAt > 0.15)
        )
          this.fire()
        if (this.drag?.shoot && this.drag.travel < 6 && this.time - this.drag.started > 0.15) {
          this.drag.repeated = true
          this.fire(this.drag.aimX, this.drag.aimY)
        }
      }
      this.city.arcade.update(dt, this, this.position)
    }
    if (shared) this.net.draw(dt)
    this.world.people.animate(dt, this.time, this.music.beat, amp, this.display.camera, this.inCar)
    if (this.waypoint && this.waypoint.area === this.area) {
      const p = this.places(this.area).find((p) => p.id === this.waypoint.id)
      if (p && p.id !== 'delivery') {
        const w = this.locationOf(p)
        if (this.dist(w.x, w.z) < (p.parking ? 16 : 2.3)) this.waypoint = null
      }
    }
  }
  loop(now) {
    requestAnimationFrame(this.loop)
    const elapsed = Math.max(0, (now - this.last) / 1000)
    this.last = now
    if (this.visibilityPause) return
    if (!this.paused) {
      this.music.advance(elapsed)
      this.update(Math.min(0.067, elapsed))
      this.display.draw(this.world)
    }
    this.hudElapsed += elapsed
    if (this.hudElapsed > 0.11) {
      this.hudElapsed = 0
      this.ui.hud()
    }
    // Reduce fill cost on slower GPUs while keeping HUD and controls at native resolution.
    if (!this.paused && elapsed > 0.046) this.slow = (this.slow || 0) + Math.min(0.15, elapsed)
    else this.slow = Math.max(0, (this.slow || 0) - 0.035)
    if (this.slow > 2.9 && this.display.scale > 0.7) {
      this.display.scale = Math.max(0.69, this.display.scale - 0.15)
      this.display.resize()
      this.slow = 0
    }
  }
}
async function start() {
  try {
    const startOutdoor = ['#coastal-drive', '#freeway-drive', '#neon-mile'].includes(location.hash)
    await loadSurfaceTextures(startOutdoor ? null : ['felt', 'wear'])
    const game = new Game()
    if (!startOutdoor) loadSurfaceTextures(['asphalt', 'sand', 'wood']).catch(() => {})
    initTelemetry({ entryMode: 'city' })
    trackEvent('page_load', { mode: 'city' })
    trackEvent('city_enter', { mode: 'city' })
    game.net.start()
    if (!game.net.code && location.hash === '#coastal-drive') game.goTo('street', 'beach', true)
    if (!game.net.code && location.hash === '#freeway-drive') game.goTo('street', 'highway', true)
    if (!game.net.code && location.hash === '#neon-mile')
      game.transfer('street', [7.8, -12.3, 1.69], 'Neon Mile')
    get('loading').classList.add('out')
    setTimeout(() => (get('loading').hidden = true), 350)
  } catch (error) {
    console.error(error)
    get('load-msg').textContent =
      'Nightshift needs WebGL 2. Enable hardware acceleration in your browser, then reload.'
  }
}
if (new URL(location.href).searchParams.has('arena')) {
  get('game').hidden = true
  startArena()
} else start()
