import { landing as harbor } from '../../shared/breakwater.js'
import { icon } from '../icons.js'
import { colors, drawPlan } from './view.js'
import { capacity } from '../../shared/network.js'
import {
  guns,
  botLevels,
  equipped,
  primaries,
  teams,
  arenaMap,
  canWalk,
  deployed,
  nextRoundPurchase,
  WIN_SCORE
} from '../../shared/arena.js'

export const byId = (id) => document.getElementById('ar-' + id)
const act = (action, label, cls = '', glyph = '') =>
  `<button type="button" data-arena="${action}" class="ar-btn ${cls}">${glyph ? icon(glyph) : ''}${label}</button>`
const control = (key, name) => `<span><kbd>${key}</kbd>${name}</span>`
const levelName = (level) => level[0].toUpperCase() + level.slice(1)
const levelOptions = botLevels
  .map(
    (level) =>
      `<option value="${level}"${level === 'medium' ? ' selected' : ''}>${levelName(level)}</option>`
  )
  .join('')
const rules = 'One life per round. First team to five wins.'

export function makeScreen() {
  const root = document.createElement('main')
  root.id = 'arena'
  root.setAttribute('aria-label', 'Port Calder PvP arena')
  root.innerHTML = `
    <canvas id="ar-world" tabindex="0" aria-label="First-person arena"></canvas>
    <div class="ar-scrim"></div>
    <header class="ar-head">
      <div class="ar-brand">${icon('logo')}<b>NIGHTSHIFT</b><i></i><span>ARENA</span></div>
      <div class="ar-tools">
        <button id="ar-audio" data-arena="sound" aria-label="Mute sound"></button>
        ${act('city', 'Back to city', 'ar-city', 'door')}
      </div>
    </header>
    <section id="ar-home" class="ar-home">
      <div class="ar-brief">
        <div class="ar-eyebrow">${icon('pin')} Port Calder <i></i> Team elimination</div>
        <h1 id="ar-map-title">DRYDOCK</h1>
        <div class="ar-map-choices" role="group" aria-label="Choose arena map">
          <button type="button" data-map="drydock" aria-pressed="true">Drydock</button>
          <button type="button" data-map="breakwater" aria-pressed="false">Breakwater</button>
        </div>
        <p id="ar-map-rules">${rules}</p>
        <label class="ar-name-field" for="ar-name">Player name <input id="ar-name" maxlength="20" placeholder="Choose a callsign" autocomplete="nickname"></label>
        <div class="ar-actions">
          ${act('create', 'Create online room', 'ar-primary', 'target')}
          ${act('offline', 'Create offline room', 'ar-secondary', 'play')}
        </div>
        <label class="ar-listed"><input id="ar-listed" type="checkbox" checked> List my room in Open rooms</label>
        <div id="ar-notice" role="status" aria-live="polite"></div>
      </div>
      <aside class="ar-browser">
        <div class="ar-list-head"><h2>Open rooms</h2><button type="button" data-arena="refresh" aria-label="Refresh rooms">Refresh</button></div>
        <div id="ar-rooms" aria-label="Available rooms"></div>
        <form id="ar-join-form">
          <label for="ar-code">Room code or invite link</label>
          <div class="ar-field"><input id="ar-code" placeholder="Enter room code" maxlength="220" autocapitalize="characters" spellcheck="false" autocomplete="off" required>
            <button class="ar-btn ar-primary" type="submit">Join room ${icon('arrow')}</button></div>
        </form>
        <details class="ar-plan"><summary>Yard plan</summary>
          <div><canvas id="ar-plan" width="152" height="132" aria-label="Yard layout with team spawns"></canvas>
          <dl><dt>Squads</dt><dd>1v1 – ${capacity / teams.length}v${capacity / teams.length}</dd><dt>Round time</dt><dd>01:15</dd></dl></div>
        </details>
      </aside>
    </section>
    <section id="ar-room" class="ar-dialog ar-room" hidden aria-label="Arena room">
      <small class="ar-eyebrow"><span data-map-name>Drydock</span> <i></i> Private room</small>
      <h2 id="ar-room-title">Match lobby</h2>
      <div id="ar-room-invite" class="ar-room-invite">
        <div><small>ROOM CODE</small><b id="ar-room-code"></b></div>${act('copy', 'Copy invite', 'ar-secondary')}
      </div>
      <input id="ar-share-url" aria-label="Invite link" readonly hidden>
      <label id="ar-bot-setup" class="ar-bot-level">Difficulty for new bots <select id="ar-bot-level">${levelOptions}</select></label>
      <div id="ar-roster" class="ar-roster"></div>
      ${act('market', 'Market · B', 'ar-secondary')}
      <div id="ar-lobby-loadout"></div>
      <p id="ar-room-note" role="status"></p>
      <div class="ar-actions">${act('ready', 'Ready up', 'ar-primary', 'play')}${act('leave', 'Leave room', 'ar-secondary')}</div>
    </section>
    <section id="ar-hud" hidden aria-label="Match HUD">
      <div class="ar-game-shade"></div><div id="ar-scope" hidden aria-hidden="true"><i></i></div>
      <div class="ar-radar"><div><span class="ar-led"></span><span data-map-name>Drydock</span></div><canvas id="ar-radar" width="175" height="160" aria-label="Teammate radar"></canvas></div>
      <div class="ar-match-clock"><div class="ar-team ar-ember"><small id="ar-ember-name">EMBER</small><b id="ar-ember-score">0</b></div>
        <div class="ar-time"><small id="ar-round">ROUND 01</small><b id="ar-time">01:15</b></div>
        <div class="ar-team ar-tide"><b id="ar-tide-score">0</b><small id="ar-tide-name">TIDE</small></div></div>
      <div class="ar-game-tools">${act('market', 'Market · B')}${act('board', 'Score', '', 'levels')}${act('menu', 'Menu', '', 'pause')}</div>
      <div id="ar-feed" class="ar-feed" aria-live="polite"></div>
      <div id="ar-reticle"><i></i><b></b></div><div id="ar-hitmark" hidden>×</div>
      <div id="ar-hurt"></div><b id="ar-hit-feedback" hidden></b><i id="ar-damage-direction" hidden></i>
      <div id="ar-announcer" class="ar-announcer" role="status"><small></small><strong></strong></div>
      <div id="ar-swim-hint" hidden>Primary lost · Swim toward a yellow ladder to climb</div>
      <div id="ar-round-loadout"></div>
      <div id="ar-report-slot"></div>
      <div class="ar-health"><small id="ar-identity"></small><div><span>+</span><b id="ar-hp">100</b><small>HP</small></div>
        <i><b id="ar-hp-bar"></b></i></div>
      <div class="ar-armory"><small id="ar-weapon"></small><div><i id="ar-gun-icon"></i><b id="ar-ammo"></b><span id="ar-reserve"></span></div><em id="ar-load-status"></em></div>
      <div class="ar-bindings">${control('WASD', 'Move')}${control('Click', 'Fire')}${control('R', 'Reload')}${control('1 / 2', 'Weapon')}${control('C', 'Crouch')}</div>

      <div class="ar-touch"><div id="ar-stick" aria-label="Move"><i></i></div>
        <div class="ar-touch-actions">
          <button id="ar-aim" data-arena="aim" aria-pressed="false">Aim</button>
          <button id="ar-crouch" data-arena="crouch" aria-pressed="false">Crouch</button>
          <button data-arena="swap" aria-label="Switch gun">Swap</button>
          <button data-arena="reload" aria-label="Reload">Reload</button>
          <button data-arena="jump" aria-label="Jump">Jump</button>
          <button id="ar-fire" aria-label="Fire weapon">${icon('target')}</button>
        </div></div>
    </section>
    <div id="ar-overlay" class="ar-overlay" hidden>
      <section class="ar-dialog" role="dialog" aria-modal="true" aria-labelledby="ar-menu-title">
        <div class="ar-eyebrow"><span data-map-name>Drydock</span> <i></i> <span id="ar-game-mode"></span></div>
        <h2 id="ar-menu-title"></h2>
        <div id="ar-score-list" class="ar-roster" hidden></div>
        <div id="ar-keys" class="ar-keys">
          ${control('WASD', 'Move')}${control('Mouse / arrows', 'Look')}${control('Click / F', 'Fire')}
          ${control('Right click', 'Aim + click to fire')}${control('C', 'Hold to crouch')}${control('Space', 'Jump')}${control('R', 'Reload')}${control('1 / 2', 'Switch gun')}${control('Tab', 'Scoreboard')}
        </div>
        <label id="ar-live-bots" class="ar-bot-level" hidden>Difficulty for all bots <select id="ar-live-level"><option value="" disabled>Mixed</option>${levelOptions}</select></label>
        <p id="ar-pause-note"></p>
        <div class="ar-actions">${act('resume', 'Resume', 'ar-primary', 'play')}${act('market', 'Market · B', 'ar-secondary')}${act('leave', 'Leave match', 'ar-secondary')}</div>
      </section>
    </div>`
  const report = document.createElement('aside')
  report.id = 'ar-report'
  report.hidden = true
  report.innerHTML = `<canvas width="156" height="204" aria-label="Hit locations on your character"></canvas>
    <div><small>Elimination report</small><strong></strong><p></p><span></span></div>`
  root.querySelector('#ar-report-slot').append(report)
  const picker = document.createElement('fieldset')
  picker.id = 'ar-loadout'
  const families = [...new Set(primaries.map((i) => guns[i].family))]
  picker.innerHTML =
    '<legend>Round primary</legend>' +
    families
      .map((family) => {
        const choices = primaries
          .filter((i) => guns[i].family === family)
          .map((i) => {
            const gun = guns[i]
            return `<button type="button" data-primary="${i}" aria-pressed="false"><b><kbd>${primaries.indexOf(i) + 1}</kbd> ${gun.name}</b><span>${gun.trait}</span></button>`
          })
          .join('')
        return `<div class="ar-family"><strong>${family}</strong>${choices}</div>`
      })
      .join('') +
    '<small id="ar-gun-spec"></small>' +
    act('finish-market', 'Close market', 'ar-secondary')
  root.querySelector('#ar-lobby-loadout').append(picker)
  const cursor = document.createElement('i')
  cursor.id = 'ar-menu-cursor'
  cursor.hidden = true
  cursor.setAttribute('aria-hidden', 'true')
  root.append(cursor)
  document.body.append(root)
  drawPlan(byId('plan'), null, null)
  return root
}

export function loadoutHud(match, me, open, confirm) {
  const picker = byId('loadout')
  const slot = byId(['lobby', 'finished'].includes(match.phase) ? 'lobby-loadout' : 'round-loadout')
  if (picker.parentNode !== slot) slot.append(picker)
  picker.hidden = !open
  if (picker.hidden) return
  picker.querySelector('[data-arena="finish-market"]').textContent = confirm
    ? 'Ready with this gun'
    : 'Close market'
  picker.querySelector('legend').textContent = nextRoundPurchase(match, me)
    ? 'Market · Next round'
    : 'Market · Choose your primary'
  const selected = me.nextPrimary ?? me.primary ?? 0
  if (picker.dataset.selected === String(selected)) return
  picker.dataset.selected = selected
  for (const button of picker.querySelectorAll('[data-primary]'))
    button.setAttribute('aria-pressed', String(Number(button.dataset.primary) === selected))
  const g = guns[selected]
  const cadence =
    g.family === 'Sniper'
      ? (g.delay / 1000).toFixed(2) + ' s bolt cycle'
      : Math.round(60000 / g.delay) + ' rpm'
  byId('gun-spec').textContent =
    `${g.mag} rounds · ${g.damage} body damage inside ${g.near} m · ${g.farDamage} at ${g.far} m · ${cadence} · ${(g.reload / 1000).toFixed(1)} s reload`
}

function squadButton(label, action, value, accessibleName) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  button.dataset.squad = action
  button.dataset.value = value
  button.setAttribute('aria-label', accessibleName)
  return button
}
export function renderRoster(el, s, id, stats = false, setup = false) {
  el.replaceChildren(
    ...arenaMap(s.map).teams.map((name, team) => {
      const col = document.createElement('div'),
        h = document.createElement('h3')
      h.style.color = colors[team]
      h.textContent = name + (stats ? '  ·  ' + s.score[team] : '')
      col.append(h)
      const fighters = s.players.filter((p) => p.team === team)
      if (!fighters.length) {
        const empty = document.createElement('span')
        empty.className = 'ar-empty'
        empty.textContent = 'Open slot'
        col.append(empty)
      }
      for (const p of fighters) {
        const row = document.createElement('div'),
          who = document.createElement('b'),
          status = document.createElement('span')
        who.textContent = p.name + (p.id === id ? ' (you)' : '')
        if (p.bot) {
          const badge = document.createElement('small')
          badge.textContent = levelName(p.bot) + ' bot'
          who.append(badge)
        }
        status.textContent = stats
          ? p.frags + ' K / ' + p.deaths + ' D'
          : p.ready
            ? 'Ready'
            : 'Waiting'
        row.append(who, status)
        if (setup && p.bot && s.hostId === id)
          row.append(squadButton('×', 'removeBot', p.id, 'Remove ' + p.name))
        col.append(row)
      }
      if (setup && fighters.length < capacity / 2) {
        const controls = document.createElement('footer')
        if (s.hostId === id)
          controls.append(squadButton('+ Bot', 'addBot', team, 'Add bot to ' + name))
        if (!fighters.some((p) => p.id === id) && !s.players.find((p) => p.id === id)?.ready)
          controls.append(squadButton('Join side', 'team', team, 'Join ' + name))
        col.append(controls)
      }
      return col
    })
  )
}

export function hud(s, me, now, spectating, practice) {
  const teams = arenaMap(s.map).teams,
    landing = s.map === 'breakwater'
  byId('swim-hint').hidden = !(me.hp && me.swimming && canWalk(s))
  const seconds = Math.max(0, Math.ceil((s.until - now) / 1000))
  byId('ember-score').textContent = s.score[0]
  byId('tide-score').textContent = s.score[1]
  byId('round').textContent =
    (landing && s.phase === 'countdown' ? 'DOCKING · ' : 'ROUND ') +
    String(s.round).padStart(2, '0')
  byId('time').textContent = canWalk(s)
    ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
    : '—'
  byId('identity').textContent =
    teams[me.team] +
    '  /  ' +
    me.name +
    (me.swimming
      ? '  /  Swimming'
      : me.primaryLost
        ? '  /  Sidearm only'
        : me.crouch
          ? '  /  Crouched'
          : '')
  byId('hp').textContent = me.hp
  byId('hp-bar').style.width = me.hp + '%'
  byId('hud').style.setProperty('--team', colors[me.team])
  byId('weapon').textContent = guns[equipped(me)].name
  const glyph = byId('gun-icon')
  if (glyph.dataset.gun !== String(equipped(me))) {
    glyph.dataset.gun = String(equipped(me))
    glyph.innerHTML = icon(guns[equipped(me)].icon)
  }
  byId('ammo').textContent = me.mags[me.gun]
  byId('reserve').textContent = '/ ' + me.reserves[me.gun]
  byId('load-status').textContent = me.reloadAt
    ? 'Reloading…'
    : guns[equipped(me)].family === 'Sniper' &&
        me.shotWeapon === equipped(me) &&
        now < me.shotAt + guns[equipped(me)].delay
      ? 'Cycling bolt…'
      : !me.mags[me.gun]
        ? me.reserves[me.gun]
          ? 'Reload'
          : 'Switch weapon'
        : ''
  byId('reticle').hidden = !me.hp || !canWalk(s) || !deployed(s, me, now)
  const announcement = byId('announcer')
  let title = '',
    sub = ''
  if (me.hp && s.phase === 'countdown' && (!landing || me.team || me.riding)) {
    title = landing
      ? me.team
        ? deployed(s, me, now)
          ? 'Defend the landing'
          : 'Deploy in ' +
            Math.ceil((s.arrival - harbor.approach + harbor.defenderDelay - now) / 1000)
        : 'Boat inbound'
      : 'Deploy in ' + Math.max(1, seconds)
    sub = landing
      ? me.team
        ? me.z < -54
          ? 'Roof ladder behind Port Control'
          : 'Move into position'
        : 'Weapons live · Jump to disembark'
      : (practice ? 'Offline match' : teams[me.team]) + '  /  Round ' + s.round
  } else if (s.phase === 'result') {
    title = s.winner < 0 ? 'Round drawn' : teams[s.winner] + (landing ? ' win' : ' wins')
    sub = 'Next round in ' + seconds
  } else if (!me.hp) {
    title = spectating ? 'Watching ' + spectating.name : 'Spectating'
    sub = 'Back in next round'
  }
  announcement.hidden = !title
  announcement.firstElementChild.textContent = sub
  announcement.lastElementChild.textContent = title
  drawPlan(byId('radar'), s, me, now)
}

export function roomHud(s, me, practice, code) {
  const teams = arenaMap(s.map).teams
  const finished = s.phase === 'finished'
  byId('room-title').textContent = finished
    ? teams[s.winner] +
      (s.map === 'breakwater' ? ' win ' : ' wins ') +
      s.score[s.winner] +
      '–' +
      s.score[1 - s.winner]
    : 'Match lobby'
  byId('room').querySelector('small.ar-eyebrow').lastChild.textContent = practice
    ? ' Offline room'
    : s.publicCode
      ? ' Open room'
      : ' Private room'
  byId('room-invite').hidden = practice
  byId('room-code').textContent = code || ''
  byId('bot-setup').hidden = s.hostId !== me.id
  renderRoster(byId('roster'), s, me.id, finished, true)
  byId('room-note').textContent = finished
    ? 'First to ' + WIN_SCORE + ' rounds. Ready up for a rematch.'
    : !s.players.some((p) => p.team !== me.team)
      ? practice
        ? 'Add an opponent to start.'
        : 'Add an opponent or invite a friend to the other team.'
      : 'The match starts when everyone is ready.'
  if (!finished && s.map === 'breakwater')
    byId('room-note').textContent += me.team
      ? ' Defenders deploy 1.5 seconds after launch. Climb the yellow ladder on the back of the harbor tower or head for the docks.'
      : ' Raiders can fire from the boat as soon as it launches. Jump to the pier at docking, or swim to a yellow ladder with your sidearm.'
  byId('room').querySelector('[data-arena="ready"]').textContent = me.ready
    ? 'Cancel ready'
    : finished
      ? 'Rematch'
      : 'Ready up'
}

export function drawReport(hits, shooter) {
  const report = byId('report')
  const last = hits.at(-1)
  report.querySelector('strong').textContent = 'Hit from the ' + last.side
  report.querySelector('p').textContent = 'Eliminated by ' + shooter
  const heads = hits.filter((h) => h.zone === 'head').length
  report.querySelector('span').textContent = heads + ' head  ·  ' + (hits.length - heads) + ' body'
  const c = report.querySelector('canvas').getContext('2d')
  c.clearRect(0, 0, 156, 204)
  c.fillStyle = '#acb4a9'
  c.fillRect(0, 0, 156, 204)
  c.strokeStyle = '#c9cfc2'
  c.lineWidth = 1
  for (let y = 20; y < 204; y += 24) {
    c.beginPath()
    c.moveTo(8, y)
    c.lineTo(148, y)
    c.stroke()
  }
  // Front-view silhouette in the same upright local coordinates as the hit volumes.
  c.save()
  c.translate(78, 191)
  c.scale(104, -96)
  c.fillStyle = '#182122'
  c.beginPath()
  c.ellipse(0, 1.65, 0.199, 0.211, 0, 0, Math.PI * 2)
  c.fill()
  c.beginPath()
  const outline = [
    [-0.11, 1.49],
    [-0.27, 1.43],
    [-0.33, 1.31],
    [-0.32, 0.96],
    [-0.26, 0.84],
    [-0.2, 0.88],
    [-0.23, 0.69],
    [-0.21, 0.08],
    [-0.23, 0.01],
    [-0.025, 0.01],
    [-0.016, 0.69],
    [0.016, 0.69],
    [0.025, 0.01],
    [0.23, 0.01],
    [0.21, 0.08],
    [0.23, 0.69],
    [0.2, 0.88],
    [0.26, 0.84],
    [0.32, 0.96],
    [0.33, 1.31],
    [0.27, 1.43],
    [0.11, 1.49]
  ]
  for (const [i, [x, y]] of outline.entries()) i ? c.lineTo(x, y) : c.moveTo(x, y)
  c.closePath()
  c.fill()
  c.restore()
  for (const [i, h] of hits.entries()) {
    const x = 78 - h.x * 104,
      y = 191 - h.y * 96
    c.beginPath()
    c.arc(x, y, 5, 0, Math.PI * 2)
    c.fillStyle = '#f44239'
    c.fill()
    if (i === hits.length - 1) {
      c.strokeStyle = '#fff2d8'
      c.lineWidth = 1.7
      c.beginPath()
      c.arc(x, y, 7.6, 0, Math.PI * 2)
      c.stroke()
    }
  }
  report.hidden = false
}

export function roomList(rooms) {
  const host = byId('rooms')
  if (!rooms.length) {
    host.textContent = 'No open rooms yet.'
    return
  }
  host.replaceChildren(
    ...rooms.map((room) => {
      const row = document.createElement('button'),
        code = document.createElement('b'),
        state = document.createElement('span'),
        seats = document.createElement('span')
      row.type = 'button'
      row.dataset.room = room.code
      row.disabled = room.players >= room.capacity
      code.textContent = room.code
      state.textContent = arenaMap(room.map).name + ' · ' + room.state
      seats.textContent = room.players + '/' + room.capacity + ' players'
      if (room.bots) seats.textContent += ' · ' + room.bots + (room.bots === 1 ? ' bot' : ' bots')
      row.setAttribute(
        'aria-label',
        room.code +
          ' · ' +
          state.textContent +
          ' · ' +
          room.players +
          ' of ' +
          room.capacity +
          ' players' +
          (room.bots ? ' including ' + room.bots + ' bots' : '') +
          (row.disabled ? ' · Full' : ' · Join')
      )
      row.append(code, state, seats)
      return row
    })
  )
}
