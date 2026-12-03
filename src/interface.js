import { roomLink } from './multiplayer.js'
import { Vector3 } from 'three'
import { clubReach } from '../shared/club.js'
import { capacity, crewColors } from '../shared/network.js'
import { version } from '../package.json'
import { loadout } from './arcade.js'
import { icon } from './icons.js'
import { tracks } from './sound.js'
import { points, legalMoves } from './cards.js'
import { drawMap, compass, albumArt } from './maps.js'
import { cityMinutes } from './sunlight.js'
import { loadLocalProfile } from './arena/profile.js'

const $ = (s) => document.getElementById(s)
export const dollars = (n) => '$' + n.toLocaleString('en-US')
const act = (id, text, primary = false, disabled = false) =>
  '<button class="' +
  (primary ? 'action' : 'sub-action') +
  '" data-act="' +
  id +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  text +
  '</button>'
const title = (cap, heading) =>
  '<div class="panel-head"><div><p class="eyebrow">' +
  cap +
  '</p><h2 id="panel-title">' +
  heading +
  '</h2></div><button class="icon-btn" data-act="close" aria-label="Close" title="Close (Esc)">' +
  icon('close') +
  '</button></div>'
const hint = (key, text, action) =>
  '<button class="hint" data-act="' + action + '"><kbd>' + key + '</kbd>' + text + '</button>'
const choice = (id, symbol, name, note, end = '', active = false, disabled = false) =>
  '<button class="choice ' +
  (active ? 'active' : '') +
  '" data-act="' +
  id +
  '" ' +
  (active ? 'aria-pressed="true"' : '') +
  (disabled ? ' disabled' : '') +
  '>' +
  icon(symbol) +
  '<span><strong>' +
  name +
  '</strong><small>' +
  note +
  '</small></span><em>' +
  end +
  '</em></button>'
const dances = ['Two-step', 'Hands up', 'Shuffle']
const line = (name, key) =>
  '<div class="key-line"><span>' + name + '</span><kbd>' + key + '</kbd></div>'

export class Interface {
  constructor(game) {
    this.g = game
    $('version').textContent = 'v' + version
    this.mapZoom = 'city'
    this.mode = ''
    this.selected = 'floor'
    this.mapArea = 'club'
    this.bet = 50
    this.lastTrack = -1
    this.npcPoint = new Vector3()
    document.querySelectorAll('i[data-icon]').forEach((i) => {
      i.innerHTML = icon(i.dataset.icon)
    })
    const arenaBtn = document.querySelector('.arena-entry span')
    if (arenaBtn) {
      const rank = loadLocalProfile().rank
      arenaBtn.textContent = 'Arena · ' + rank.shortLabel
      arenaBtn.parentElement.title = `Port Calder PvP Arena · ${rank.label} (${rank.rp} RP)`
    }
    this.compass = document.createElement('canvas')
    this.compass.width = 324
    this.compass.height = 56
    $('heading').append(this.compass)
    $('game').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]')
      if (btn && !btn.disabled) {
        if (btn.dataset.act === 'run' && this.g.driving && e.detail === 0)
          this.g.brakeUntil = this.g.time + 0.25
        this.action(btn.dataset.act)
        return
      }
      if (e.target === $('scrim')) this.close()
    })
    $('panel').addEventListener('input', (e) => {
      if (e.target.id === 'volume') {
        game.music.volume = Number(e.target.value) / 100
        game.music.level()
        $('volume-value').value = e.target.value + '%'
        game.save()
      }
    })
    $('panel').addEventListener('click', (e) => {
      if (e.target.id !== 'fullmap') return
      const rect = e.target.getBoundingClientRect(),
        x = e.clientX - rect.left,
        y = e.clientY - rect.top
      const pin = this.pins?.find((p) => Math.hypot(x - p.x, y - p.y) < 16)
      if (pin) {
        if (pin.cluster) this.mapZoom = 'local'
        this.action('select-' + pin.id)
      }
    })
    this.controls()
    this.hud()
  }
  controls() {
    const g = this.g
    const touchRun = document.querySelector('#touch [data-act="run"]'),
      alt = document.querySelector('#touch [data-act="alt"]')
    this.touchAlt = alt
    alt.hidden = g.clubSocial?.kind === 'five'
    touchRun.textContent = g.driving ? 'BRAKE' : 'RUN'
    touchRun.ariaLabel = g.driving ? 'Hold handbrake' : 'Toggle sprint'
    alt.textContent = g.driving ? 'HORN' : g.dancing ? 'MOVE' : 'ACT'
    alt.ariaLabel = g.driving ? 'Honk' : g.dancing ? 'Change dance move' : 'Secondary action'
    touchRun.hidden = !!g.riding
    if (g.riding) {
      alt.textContent = 'HORN'
      alt.ariaLabel = 'Honk'
      $('controls-strip').innerHTML =
        hint('E', 'Leave passenger seat', 'interact') + hint('M', 'Map', 'map')
      return
    }
    const move =
      '<span class="hint"><span class="keyset"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span>' +
      (g.driving ? 'Drive' : 'Move') +
      '</span>'
    const look = '<span class="hint"><i>' + icon('mouse') + '</i> Drag to look</span>'
    $('controls-strip').innerHTML =
      move +
      look +
      (g.driving
        ? '<span class="hint"><kbd>Space</kbd> Handbrake</span>'
        : g.dancing
          ? hint('Space', 'Change move', 'alt')
          : '<span class="hint"><kbd>Shift</kbd> Sprint</span>') +
      (g.area === 'club' ? hint('T', 'Talk', 'talk') : '') +
      hint('M', 'Map', 'map') +
      (g.driving ? hint('H', 'Horn', 'horn') : '')
  }
  pointAtPerson() {
    const g = this.g, el = $('npc-prompt')
    const person = g.area === 'club' && !this.mode && !g.travelling && !g.clubSocial
      ? g.nearestPerson(clubReach) : null
    if (person !== this.npcTarget) {
      this.npcTarget = person
      if (person) el.lastElementChild.textContent = 'Talk to ' + person.name
    }
    if (!person) {
      el.hidden = true
      return
    }
    this.npcPoint.copy(person.root.position)
    this.npcPoint.y += 1.96 * person.root.scale.y
    g.display.camera.updateMatrixWorld()
    this.npcPoint.project(g.display.camera)
    const { x, y, z } = this.npcPoint
    el.hidden = z < -1 || z > 1 || Math.abs(x) > 0.85 || Math.abs(y) > 0.82
    if (!el.hidden) {
      el.style.left = (50 + 50 * x) + '%'
      el.style.top = (50 - 50 * y) + '%'
    }
  }
  toast(message, time = 3400) {
    const el = $('toast')
    el.textContent = message
    el.classList.add('show')
    clearTimeout(this.messageTimer)
    this.messageTimer = setTimeout(() => el.classList.remove('show'), time)
  }
  hud() {
    const g = this.g,
      m = g.music,
      ctx = g.context()
    $('cash').textContent = dollars(g.cash)
    const minutes = Math.floor(cityMinutes(g.net?.ready ? g.net.time : g.time))
    $('clock').textContent =
      String(Math.floor(minutes / 60)).padStart(2, '0') +
      ':' +
      String(minutes % 60).padStart(2, '0')
    if (this.lastTrack !== m.index) {
      const tr = m.track
      $('track-title').textContent = tr.title
      $('track-artist').textContent = tr.artist + ' · ' + tr.bpm + ' BPM'
      albumArt($('album'), m.index)
      this.lastTrack = m.index
    }
    if (this.wasEnabled !== m.enabled) {
      $('audio').innerHTML = icon(m.enabled ? 'sound' : 'mute')
      $('audio').ariaLabel = m.enabled ? 'Mute sound' : 'Enable sound'
      $('audio').title = $('audio').ariaLabel
      this.wasEnabled = m.enabled
    }
    $('game').classList.toggle('playing', m.enabled && !g.paused)
    $('game').classList.toggle('driving', g.driving)
    const armed = g.weapon > 0 && g.area === 'street' && !g.inCar,
      weapon = loadout[g.weapon]
    if (this.shownWeapon !== g.weapon) {
      $('gear-symbol').innerHTML = icon(g.weapon ? weapon.icon : 'target')
      $('gear-name').textContent = g.weapon ? weapon.name : 'Loadout'
      this.shownWeapon = g.weapon
    }
    $('gear-hud').style.setProperty('--gear', weapon.color)
    $('charge').hidden = !armed
    $('charge').firstElementChild.style.transform = 'scaleX(' + g.energy / 100 + ')'
    $('touch-fire').hidden = !armed
    $('reticle').hidden = !armed || !!this.mode

    $('prompt-key').textContent = ctx.key || 'E'
    $('prompt-zone').textContent = ctx.zone
    $('prompt-text').textContent = ctx.label
    $('location').textContent = g.district
    $('district').textContent =
      g.area === 'club'
        ? 'NEON MILE'
        : g.riding
          ? 'COMET GT · PASSENGER'
          : g.driving
            ? 'COMET GT · ' + Math.round(g.city.car.groundSpeed * 3.6) + ' KM/H'
            : 'VESPER CITY'
    if (this.heat !== g.heat) {
      $('wanted').innerHTML = Array.from({ length: 5 }, (_, i) =>
        icon('star', i < g.heat ? 'hot' : '')
      ).join('')
      $('wanted').ariaLabel = g.heat + ' of 5 wanted stars'
      this.heat = g.heat
    }
    if (g.area === 'club' && !g.dancing) {
      this.touchAlt.textContent = this.npcTarget ? 'TALK' : 'ACT'
      this.touchAlt.ariaLabel = this.npcTarget ? 'Talk to ' + this.npcTarget.name : 'Jump'
    }
    $('objective-text').textContent = g.objective()
    if (!this.mode) {
      drawMap($('radar'), g, g.area)
      compass(this.compass, g.yaw)
    }
    if (this.mode === 'map') this.paintMap()
  }
  open(mode) {
    const g = this.g
    if (!this.mode) this.returnFocus = document.activeElement
    if (this.mode === 'pause' && mode !== 'pause') g.pause(false)
    if (this.mode === 'talk' && mode !== 'talk') g.endTalk()
    this.mode = mode
    $('reticle').hidden = true
    g.clearKeys()
    if (mode === 'pause') g.pause(true)
    if (mode === 'map' && !this.mapPreset) {
      this.mapArea = g.area
      this.selected =
        g.waypoint?.area === this.mapArea ? g.waypoint.id : g.area === 'club' ? 'table' : 'club'
    }
    this.mapPreset = false
    $('scrim').hidden = false
    $('game').classList.add('panel-open')
    this.paint()
    $('panel').focus({ preventScroll: true })
  }
  close() {
    const g = this.g
    if (!this.mode) return
    if (this.mode === 'pause') g.pause(false)
    if (this.mode === 'talk') g.endTalk()
    this.mode = ''
    $('scrim').hidden = true
    $('game').classList.remove('panel-open')
    if (this.returnFocus?.isConnected && this.returnFocus !== document.body)
      this.returnFocus.focus({ preventScroll: true })
    else $('world').focus({ preventScroll: true })
    g.clearKeys()
    this.hud()
  }
  mapTo(area, id) {
    this.mapPreset = true
    this.mapArea = area
    this.selected = id
    this.open('map')
  }
  paintMap() {
    const el = $('fullmap')
    if (el) this.pins = drawMap(el, this.g, this.mapArea, true, this.selected)
  }
  paint() {
    const g = this.g,
      p = $('panel'),
      m = this.mode
    const focused = p.contains(document.activeElement) ? document.activeElement.dataset.act : null
    p.className =
      m === 'map'
        ? 'wide'
        : m === 'table'
          ? 'casino'
          : m === 'dj' || m === 'radio'
            ? 'music-panel'
            : m === 'bar'
              ? 'bar-panel'
              : ''
    let html = ''
    if (m === 'crew') {
      const net = g.net
      html = title('VESPER CITY', net.code ? 'Your crew' : 'Play with friends')
      if (net.code) {
        html +=
          '<div class="room-code"><span>Room code</span><strong>' + net.code + '</strong></div>'
        if (net.state)
          html +=
            '<ul class="crew-list">' +
            net.state.players
              .map(
                (p) =>
                  '<li><i style="background:' +
                  crewColors[p.slot] +
                  '"></i><strong>' +
                  p.name +
                  (p.id === net.id ? ' · You' : '') +
                  '</strong><span>' +
                  (net.state.car.driver === p.id
                    ? 'Comet GT'
                    : p.area === 'club'
                      ? 'Club Eclipse'
                      : 'Vesper City') +
                  '</span></li>'
              )
              .join('') +
            '</ul>'
        if (net.ready)
          html +=
            '<label class="room-field">Invite link<input id="room-invite" readonly value="' +
            roomLink(net.code) +
            '"></label>' +
            act('crew-copy', 'Copy invite link', true)
        else html += '<p class="panel-copy" role="status">' + net.status + '</p>'
        html += '<div class="room-leave">' + act('crew-leave', 'Return to solo') + '</div>'
      } else {
        html +=
          '<p class="panel-copy">Explore the whole city with up to ' + (capacity - 1) + ' friends.</p>' +
          act('crew-create', net.busy ? 'Opening room…' : 'Create room', true, net.busy) +
          '<div class="room-join"><label class="room-field">Room code or invite link<input id="room-code" placeholder="Enter room code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="200"></label>' +
          act('crew-join', 'Join room', false, net.busy) +
          '</div>'
        if (net.status !== 'Solo')
          html += '<p class="panel-note" role="status">' + net.status + '</p>'
      }
    } else if (m === 'pause') {
      html =
        title('NIGHTSHIFT', g.net.code ? 'Game menu' : 'Game paused') +
        '<div class="stack">' +
        choice('close', 'play', 'Resume', 'Return to the city') +
        choice(
          'arena',
          'target',
          'PvP Arena',
          'Ranked & friendly matches on Drydock or Breakwater',
          loadLocalProfile().rank.label
        ) +
        choice('map', 'map', 'City map', 'Find a venue or set a waypoint') +
        choice(
          'crew',
          'link',
          'Multiplayer',
          g.net.code ? 'Manage your crew' : 'Create or join a room'
        ) +
        choice('help', 'keys', 'Controls', 'On foot, at the table, and behind the wheel') +
        choice(
          'audio',
          g.music.enabled ? 'sound' : 'mute',
          'Sound',
          g.music.enabled ? 'On' : 'Off'
        ) +
        '</div>'
    } else if (m === 'loadout') {
      const selected = loadout[g.weapon]
      html =
        title('EQUIPMENT', 'Weapon wheel') +
        '<div class="weapon-wheel"><div class="wheel-hub">' +
        icon(selected.icon) +
        '</div>' +
        loadout
          .map(
            (w, i) =>
              '<button data-act="equip-' +
              i +
              '" class="wheel-slot slot-' +
              i +
              (g.weapon === i ? ' selected' : '') +
              '" style="--item:' +
              w.color +
              '" aria-pressed="' +
              (g.weapon === i) +
              '"><kbd>' +
              (i + 1) +
              '</kbd>' +
              icon(w.icon) +
              '<strong>' +
              w.name +
              '</strong></button>'
          )
          .join('') +
        '</div><div class="gear-caption"><span>' +
        selected.detail +
        '</span><b>' +
        g.tags +
        ' tags</b></div><p class="panel-note">Equip with 1–4. Outside on foot, click to fire or use F at the reticle. Tag the floating holograms at Pulse Yard.</p>'
    } else if (m === 'help') {
      html =
        title('NIGHTSHIFT', 'Controls') +
        '<div class="key-list">' +
        [
          ['Move / drive', 'W A S D'],
          ['Look around', 'Drag / ← →'],
          ['Sprint', 'Shift'],
          ['Interact / leave car', 'E'],
          ['Jump / change dance', 'Space'],
          ['Talk to someone nearby', 'T'],
          ['Cheer / honk', 'H'],
          ['Handbrake in car', 'Space'],
          ['City map', 'M'],
          ['Club radio', 'R'],
          ['Weapon wheel / select', 'Q / 1–4'],
          ['Fire / repeat', 'Click / F'],
          ['Pause / close', 'Esc'],
          ['This guide', '?']
        ]
          .map(([n, k]) => line(n, k))
          .join('') +
        '</div><p class="panel-note">On touch screens, use the stick to move and drag the scene to look. Tap the interaction prompt to use the nearest activity.</p>'
    } else if (m === 'map') {
      const places = g.places(this.mapArea)
      if (!places.some((v) => v.id === this.selected)) this.selected = places[0].id
      html =
        title(this.mapArea === 'street' ? 'VESPER CITY · 4 KM × 4 KM' : 'VESPER CITY', 'City map') +
        '<div class="map-tabs">' +
        ['club', 'street']
          .map(
            (a) =>
              '<button class="pill ' +
              (a === this.mapArea ? 'active' : '') +
              '" data-act="area-' +
              a +
              '">' +
              (a === 'club' ? 'Club Eclipse' : 'Vesper City') +
              '</button>'
          )
          .join('') +
        (this.mapArea === 'street'
          ? '<button class="pill map-zoom" data-act="zoom">' +
            (this.mapZoom === 'city' ? 'District zoom +' : 'City overview −') +
            '</button>'
          : '') +
        '</div><div class="map-layout"><canvas id="fullmap" class="big-map" aria-label="Overhead venue map"></canvas><div class="places">' +
        places
          .map((v) =>
            choice('select-' + v.id, v.icon, v.name, v.category, '', v.id === this.selected)
          )
          .join('') +
        '</div></div><div class="map-actions">' +
        act('waypoint', 'Set waypoint') +
        (!g.inCar && places.find((v) => v.id === this.selected)?.parking
          ? act('start-drive', 'Start a drive')
          : '') +
        act('travel', 'Go there ' + icon('arrow'), true) +
        '</div>'
    } else if (m === 'table') html = this.blackjack()
    else if (m === 'dj' || m === 'radio') {
      html =
        title(
          m === 'dj' ? 'CLUB ECLIPSE · SOUND SYSTEM' : 'LIVE FROM CLUB ECLIPSE',
          m === 'dj' ? 'DJ booth' : 'Club radio'
        ) +
        '<div class="stack">' +
        tracks
          .map((t, i) =>
            choice(
              'track-' + i,
              i === g.music.index ? 'levels' : 'music',
              t.title,
              t.artist,
              t.bpm + ' BPM',
              i === g.music.index
            )
          )
          .join('') +
        '</div>'
      if (m === 'dj')
        html +=
          '<p class="section-cap">Light show</p><div class="row">' +
          ['orbit', 'rush', 'drift']
            .map(
              (v) =>
                '<button class="pill ' +
                (g.show === v ? 'active' : '') +
                '" data-act="show-' +
                v +
                '">' +
                v[0].toUpperCase() +
                v.slice(1) +
                '</button>'
            )
            .join('') +
          '</div>'
      html +=
        '<div class="volume"><button class="icon-btn" data-act="audio" aria-label="Toggle sound">' +
        icon(g.music.enabled ? 'sound' : 'mute') +
        '</button><label for="volume">Volume</label><input type="range" id="volume" min="0" max="100" value="' +
        Math.round(g.music.volume * 100) +
        '"><output id="volume-value">' +
        Math.round(g.music.volume * 100) +
        '%</output></div>'
    } else if (m === 'bar') {
      html =
        title('CLUB ECLIPSE · MICA', 'Eclipse bar') +
        '<div class="stack">' +
        choice(
          'buy-soda',
          'glass',
          'Citrus soda',
          'Faster sprinting for 30 seconds',
          dollars(10),
          false,
          g.cash < 10
        ) +
        choice(
          'buy-fizz',
          'glass',
          'Midnight fizz',
          'Double dance tips for one minute',
          dollars(25),
          false,
          g.cash < 25
        ) +
        '</div><p class="panel-note">Wallet · ' +
        dollars(g.cash) +
        (g.cash < 10 ? ' · Dance for tips or finish a courier run to earn cash.' : '') +
        '</p>'
    } else if (m === 'talk') {
      const a = g.talking
      const roles = { dj: 'DJ BOOTH', bar: 'BARTENDER', dealer: 'BLACKJACK DEALER', guest: 'ECLIPSE GUEST' }
      html =
        title(
          a?.role === 'police'
            ? 'NEON MILE POLICE'
            : g.area === 'club'
              ? roles[a.role]
              : 'NEON MILE',
          a?.name || 'Guest'
        ) +
        '<p class="quote">“' +
        g.dialogue +
        '”</p>'
      if (g.area === 'club') {
        let options
        if (a.role === 'dj') options =
          choice('social-drop', 'levels', 'Call for a bass drop', 'Lux counts it in on the next phrase') +
          choice('social-dj', 'music', 'Request a track', 'Choose the music and lights')
        else if (a.role === 'bar') options = choice('social-bar', 'glass', 'Order a drink', 'See Mica’s drinks and prices')
        else if (a.role === 'dealer') options = choice('social-table', 'spade', 'Take a seat', 'Join Vera’s blackjack table')
        else options =
          choice('social-dance', 'music', 'Dance together', 'Lead the moves while the crowd makes room') +
          choice('social-five', 'hand', 'High five', 'Meet palms with ' + a.name)
        html += '<div class="stack social-actions">' + options + '</div>'
      }
      html += '<div class="row">' +
        act('ask', a?.role === 'police' ? 'Ask about the neighborhood' : 'Ask for a tip') +
        act('close', 'See you', true) +
        '</div>'
    } else if (m === 'dispatch') {
      html =
        title('NEON MILE · COURIER DESK', 'Night dispatch') +
        '<p class="panel-copy">' +
        (g.job
          ? g.deliveryPlace().category
          : 'Satellite Records has a crate for Mile Diner. Pick it up on the north sidewalk and deliver it to the diner. The Comet GT is yours to use.') +
        '</p><p class="section-cap">Delivery fee · $250</p>' +
        act(
          g.job ? 'job-map' : 'job',
          g.job ? 'Show stop on map' : 'Take the run ' + icon('arrow'),
          true
        )
    }
    p.innerHTML = html
    if (m === 'map') this.paintMap()
    if (focused) {
      const prev = Array.from(p.querySelectorAll('[data-act]')).find(
        (b) => b.dataset.act === focused && !b.disabled
      )
      if (prev) prev.focus({ preventScroll: true })
    }
  }
  blackjack() {
    const g = this.g,
      rd = g.round,
      active = rd && !rd.done && !rd.waiting,
      bank = g.cash
    const table = g.net.state?.table
    const moves = legalMoves(rd, bank)
    let html = title('CLUB ECLIPSE · TABLE 01', 'Blackjack')
    function cards(list, hide = false) {
      return (
        '<div class="cards">' +
        (list
          ? list
              .map((c, i) =>
                hide && i === 1
                  ? '<span class="card back" aria-label="Face-down card"></span>'
                  : '<span class="card ' +
                    ('♥♦'.includes(c.suit) ? 'red' : '') +
                    '" aria-label="' +
                    c.rank +
                    c.suit +
                    '">' +
                    c.rank +
                    '<em>' +
                    c.suit +
                    '</em></span>'
              )
              .join('')
          : '<span class="card ghost"></span><span class="card ghost"></span>') +
        '</div>'
      )
    }
    html +=
      '<div class="felt"><div class="hand-zone"><div class="hand-label">Dealer <b>' +
      (rd ? (!rd.done ? points([rd.dealer[0]]) + ' + ?' : points(rd.dealer)) : '—') +
      '</b></div>' +
      cards(
        rd?.dealer || (table?.dealer.length ? table.dealer : null),
        rd ? !rd.done : table?.phase === 'playing'
      ) +
      '</div>'
    const hands = rd?.hands || [{ cards: null, bet: 0 }]
    hands.forEach((hand, i) => {
      html +=
        '<div class="hand-zone"><div class="hand-label">' +
        (hands.length > 1
          ? 'Hand ' + (i + 1) + (active && rd.active === i ? ' · Playing' : '')
          : 'Your hand') +
        ' <b>' +
        (hand.cards ? points(hand.cards) : '—') +
        (hand.result ? ' · ' + hand.result : '') +
        '</b></div>' +
        cards(hand.cards) +
        '</div>'
    })
    if (table) {
      for (const [id, seat] of Object.entries(table.seats)) {
        if (id === g.net.id) continue
        for (const hand of seat.hands)
          html +=
            '<div class="hand-zone"><div class="hand-label">' +
            seat.name +
            ' <b>' +
            (hand.result || points(hand.cards)) +
            '</b></div>' +
            cards(hand.cards) +
            '</div>'
      }
    }
    html += '</div>'
    if (rd?.done) {
      const stake = rd.hands.reduce((n, h) => n + h.bet, 0),
        profit = rd.payout - stake
      html +=
        '<div class="outcome">' +
        (rd.hands.length === 1 ? rd.hands[0].result : 'Round complete') +
        ' <span>· ' +
        (profit === 0 ? 'Bet returned' : (profit > 0 ? '+' : '−') + dollars(Math.abs(profit))) +
        '</span></div>'
    }
    html +=
      '<div class="bet-header"><span>' +
      (active ? 'Wager · ' + dollars(rd.hands[rd.active].bet) : 'Place your bet') +
      '</span><b>Wallet · ' +
      dollars(bank) +
      '</b></div>'
    if (table?.phase === 'betting' && table.seats[g.net.id]) {
      html +=
        '<p class="panel-note">Seated · ' +
        Object.values(table.seats)
          .map((s) => s.name)
          .join(', ') +
        '. Friends can place their bets until the deal.</p>' +
        act('crew-deal', 'Deal table now', true)
    } else if (table?.phase === 'playing' && !active) {
      html +=
        '<p class="panel-note">' +
        (rd
          ? 'Waiting for the other hands.'
          : 'A hand is in progress. You can join the next deal.') +
        '</p>'
    } else if (active) {
      html +=
        '<div class="hand-actions">' +
        ['hit', 'stand', 'double', 'split']
          .map((v) =>
            act('bj-' + v, v === 'double' ? 'Double down' : v, v === 'hit', !moves.includes(v))
          )
          .join('') +
        '</div>'
    } else {
      const amounts = [10, 50, 100, 250]
      if (bank < this.bet) this.bet = amounts.filter((n) => n <= bank).at(-1) || 10
      html +=
        '<div class="bet-line"><div class="chips">' +
        amounts
          .map(
            (b) =>
              '<button class="chip ' +
              (this.bet === b ? 'active' : '') +
              '" data-act="bet-' +
              b +
              '" ' +
              (bank < b ? 'disabled' : '') +
              '>' +
              dollars(b) +
              '</button>'
          )
          .join('') +
        '</div>' +
        act(
          'deal',
          table ? 'Take a seat · ' + dollars(this.bet) : 'Deal hand ' + icon('arrow'),
          true,
          bank < this.bet
        ) +
        '</div>'
      if (bank < 10)
        html +=
          '<p class="panel-note">Earn more play money on the dance floor or at Night Dispatch.</p>'
    }
    return (
      html +
      '<p class="panel-note">Blackjack pays 3:2. Dealer stands on 17. Split once. Split aces receive one card each. All stakes use in-game cash.</p>'
    )
  }
  action(a) {
    const g = this.g
    if (a === 'arena') return g.enterArena()
    if (a === 'crew-create') return g.net.create()
    if (a === 'crew-join') return g.net.join($('room-code').value)
    if (a === 'crew-copy') return g.net.copy()
    if (a === 'crew-leave') return g.net.leave()
    if (a === 'crew-deal') return g.cards('deal')
    if (a === 'close') {
      this.close()
      return
    }
    if (a === 'zoom') {
      this.mapZoom = this.mapZoom === 'city' ? 'local' : 'city'
      this.paint()
      return
    }
    if (a.startsWith('equip-')) {
      this.close()
      g.unlock()
      g.equip(Number(a.slice(6)))
      return
    }
    if (a === 'fire') {
      g.unlock()
      g.fire()
      return
    }
    if (['map', 'help', 'radio', 'pause', 'loadout', 'crew'].includes(a)) {
      if (this.mode === a) this.close()
      else this.open(a)
      return
    }
    if (a === 'audio') {
      g.toggleAudio()
      if (this.mode) this.paint()
      return
    }
    g.unlock()
    if (a === 'interact') {
      g.interact()
      return
    }
    if (a === 'talk' || a === 'talk-target') {
      g.talk(a === 'talk-target' ? this.npcTarget : undefined)
      return
    }
    if (a.startsWith('social-')) {
      g.clubAction(a.slice(7))
      return
    }
    if (a === 'alt') {
      g.secondary()
      return
    }
    if (a === 'run') {
      if (g.driving) return
      g.touchRun = !g.touchRun
      this.toast(g.touchRun ? 'Sprint on' : 'Sprint off', 1200)
      return
    }
    if (a === 'horn') {
      g.noise()
      return
    }
    if (a === 'objective') {
      g.openObjective()
      return
    }
    if (a.startsWith('area-')) {
      this.mapArea = a.slice(5)
      this.selected = g.places(this.mapArea)[0].id
      this.paint()
      return
    }
    if (a.startsWith('select-')) {
      this.selected = a.slice(7)
      if (this.mapArea === 'street' && this.mapZoom === 'city' && this.selected !== 'club') {
        const place = g.places('street').find((v) => v.id === this.selected)
        if (place) {
          const p = g.locationOf(place)
          if (Math.hypot(p.x, p.z) < 146) this.mapZoom = 'local'
        }
      }
      this.paint()
      return
    }
    if (a === 'travel' || a === 'start-drive' || a === 'waypoint') {
      const area = this.mapArea,
        id = this.selected
      this.close()
      if (a === 'waypoint') g.mark(area, id)
      else g.goTo(area, id, a === 'start-drive')
      return
    }
    if (a.startsWith('track-')) {
      if (g.net.code) g.net.action('mix', { track: Number(a.slice(6)) })
      else g.music.choose(Number(a.slice(6)))
      if (g.dancing) g.tipBeat = 0
      g.audioPref = true
      g.music.enable(true)
      g.save()
      this.paint()
      this.hud()
      return
    }
    if (a.startsWith('show-')) {
      if (g.net.code) g.net.action('mix', { show: a.slice(5) })
      else g.show = a.slice(5)
      g.save()
      this.paint()
      return
    }
    if (a.startsWith('buy-')) {
      g.buy(a.slice(4))
      return
    }
    if (a === 'ask') {
      g.ask()
      this.paint()
      return
    }
    if (a === 'job') {
      this.close()
      g.acceptJob()
      return
    }
    if (a === 'job-map') {
      this.mapTo('street', 'delivery')
      return
    }
    if (a.startsWith('bet-')) {
      this.bet = Number(a.slice(4))
      this.paint()
      return
    }
    if (a === 'deal') {
      g.cards(g.net.code ? 'bet' : 'deal', this.bet)
      this.paint()
      this.hud()
      return
    }
    if (a.startsWith('bj-')) {
      g.cards(a.slice(3))
      this.paint()
      this.hud()
    }
  }
  key(e) {
    if (e.key === 'Escape') {
      e.preventDefault()
      this.mode ? this.close() : this.open('pause')
      return true
    }
    if (!this.mode) return false
    if (this.mode === 'crew' && e.code === 'Enter' && e.target.id === 'room-code') {
      e.preventDefault()
      this.action('crew-join')
      return true
    }
    if (this.mode === 'loadout' && !e.repeat) {
      if (/^Digit[1-4]$/.test(e.code)) {
        e.preventDefault()
        this.action('equip-' + (Number(e.code.at(-1)) - 1))
        return true
      }
      if (e.code === 'KeyQ') {
        e.preventDefault()
        this.close()
        return true
      }
    }
    if (e.key === 'Tab') {
      const items = [...$('panel').querySelectorAll('button:not(:disabled),input:not(:disabled)')]
      if (!items.length) return true
      if (
        e.shiftKey &&
        (document.activeElement === items[0] || document.activeElement === $('panel'))
      ) {
        e.preventDefault()
        items.at(-1).focus()
      } else if (!e.shiftKey && document.activeElement === items.at(-1)) {
        e.preventDefault()
        items[0].focus()
      }
    }
    if (e.code === 'KeyM' && this.mode === 'map') {
      e.preventDefault()
      this.close()
    }
    if (this.mode === 'table' && !e.repeat && !e.ctrlKey && !e.metaKey) {
      const move = { KeyH: 'hit', KeyS: 'stand', KeyD: 'double', KeyP: 'split' }[e.code]
      if (move && legalMoves(this.g.round, this.g.cash).includes(move)) {
        e.preventDefault()
        this.action('bj-' + move)
      }
    }
    return true
  }
}
export { dances }
