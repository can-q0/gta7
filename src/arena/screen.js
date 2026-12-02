import { icon } from '../icons.js'
import { colors, drawPlan } from './view.js'
import { guns, teams, WIN_SCORE } from '../../shared/arena.js'
import { capacity } from '../../shared/network.js'

export const byId = (id) => document.getElementById('ar-' + id)
const act = (action, label, cls = '', glyph = '') =>
  `<button type="button" data-arena="${action}" class="ar-btn ${cls}">${glyph ? icon(glyph) : ''}${label}</button>`
const control = (key, name) => `<span><kbd>${key}</kbd>${name}</span>`
const rules = 'One life per round. First team to five wins.'

export function makeScreen() {
  const root = document.createElement('main')
  root.id = 'arena'
  root.setAttribute('aria-label', 'Drydock PvP arena')
  root.innerHTML = `
    <canvas id="ar-world" tabindex="0" aria-label="Drydock first-person arena"></canvas>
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
        <h1>DRYDOCK</h1>
        <p>${rules}</p>
        <div class="ar-actions">
          ${act('create', 'Create PvP room', 'ar-primary', 'target')}
          ${act('practice', 'Practice vs bot', 'ar-secondary', 'play')}
        </div>
        <button id="ar-join-link" class="ar-link" data-arena="show-join" aria-expanded="false" aria-controls="ar-join-form">Join with a room code ${icon('arrow')}</button>
        <form id="ar-join-form" hidden>
          <label for="ar-code">Room code or invite link</label>
          <div class="ar-field"><input id="ar-code" placeholder="Enter room code" maxlength="220" autocapitalize="characters" spellcheck="false" autocomplete="off" required>
            <button class="ar-btn ar-primary" type="submit">Join room ${icon('arrow')}</button></div>
        </form>
        <div id="ar-notice" role="status" aria-live="polite"></div>
      </div>
      <aside class="ar-plan">
        <div class="ar-plan-head">${icon('map')}<span>Yard plan</span></div>
        <canvas id="ar-plan" width="252" height="170" aria-label="Yard layout with two team spawns"></canvas>
        <dl><div><dt>Squads</dt><dd>1v1 – ${capacity / teams.length}v${capacity / teams.length}</dd></div><div><dt>Round time</dt><dd>01:15</dd></div></dl>
      </aside>
    </section>
    <section id="ar-room" class="ar-dialog ar-room" hidden aria-label="Arena room">
      <small class="ar-eyebrow">Drydock <i></i> Private room</small>
      <h2 id="ar-room-title">Match lobby</h2>
      <div id="ar-room-invite" class="ar-room-invite">
        <div><small>ROOM CODE</small><b id="ar-room-code"></b></div>${act('copy', 'Copy invite', 'ar-secondary')}
      </div>
      <input id="ar-share-url" aria-label="Invite link" readonly hidden>
      <div id="ar-roster" class="ar-roster"></div>
      <p id="ar-room-note" role="status"></p>
      <div class="ar-actions">${act('ready', 'Ready up', 'ar-primary', 'play')}${act('leave', 'Leave room', 'ar-secondary')}</div>
    </section>
    <section id="ar-hud" hidden aria-label="Match HUD">
      <div class="ar-game-shade"></div>
      <div class="ar-radar"><div><span class="ar-led"></span>DRYDOCK</div><canvas id="ar-radar" width="175" height="160" aria-label="Teammate radar"></canvas></div>
      <div class="ar-match-clock"><div class="ar-team ar-ember"><small>EMBER</small><b id="ar-ember-score">0</b></div>
        <div class="ar-time"><small id="ar-round">ROUND 01</small><b id="ar-time">01:15</b></div>
        <div class="ar-team ar-tide"><b id="ar-tide-score">0</b><small>TIDE</small></div></div>
      <div class="ar-game-tools">${act('board', 'Score', '', 'levels')}${act('menu', 'Menu', '', 'pause')}</div>
      <div id="ar-feed" class="ar-feed" aria-live="polite"></div>
      <div id="ar-reticle"><i></i><b></b></div><div id="ar-hitmark" hidden>×</div>
      <div id="ar-hurt"></div>
      <div id="ar-announcer" class="ar-announcer" role="status"><small></small><strong></strong></div>
      <div class="ar-health"><small id="ar-identity"></small><div><span>+</span><b id="ar-hp">100</b><small>HP</small></div>
        <i><b id="ar-hp-bar"></b></i></div>
      <div class="ar-armory"><small id="ar-weapon"></small><div><i id="ar-gun-icon"></i><b id="ar-ammo"></b><span id="ar-reserve"></span></div><em id="ar-load-status"></em></div>
      <div class="ar-bindings">${control('WASD', 'Move')}${control('Click', 'Fire')}${control('R', 'Reload')}${control('1 / 2', 'Weapon')}</div>
      <button id="ar-capture" data-arena="capture" hidden>Click to aim · or drag to look</button>
      <div class="ar-touch"><div id="ar-stick" aria-label="Move"><i></i></div>
        <div class="ar-touch-actions">
          <button data-arena="swap" aria-label="Switch gun">Swap</button>
          <button data-arena="reload" aria-label="Reload">Reload</button>
          <button data-arena="jump" aria-label="Jump">Jump</button>
          <button id="ar-fire" aria-label="Fire weapon">${icon('target')}</button>
        </div></div>
    </section>
    <div id="ar-overlay" class="ar-overlay" hidden>
      <section class="ar-dialog" role="dialog" aria-modal="true" aria-labelledby="ar-menu-title">
        <div class="ar-eyebrow">Drydock <i></i> <span id="ar-game-mode"></span></div>
        <h2 id="ar-menu-title"></h2>
        <div id="ar-score-list" class="ar-roster" hidden></div>
        <div id="ar-keys" class="ar-keys">
          ${control('WASD', 'Move')}${control('Mouse / arrows', 'Look')}${control('Click / F', 'Fire')}
          ${control('Right click', 'Focus')}${control('Space', 'Jump')}${control('R', 'Reload')}${control('1 / 2', 'Switch gun')}${control('Tab', 'Scoreboard')}
        </div>
        <p id="ar-pause-note"></p>
        <div class="ar-actions">${act('resume', 'Resume', 'ar-primary', 'play')}${act('leave', 'Leave match', 'ar-secondary')}</div>
      </section>
    </div>`
  document.body.append(root)
  drawPlan(byId('plan'))
  return root
}

export function renderRoster(el, s, id, stats = false) {
  el.replaceChildren(
    ...teams.map((name, team) => {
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
        status.textContent = stats
          ? p.frags + ' K / ' + p.deaths + ' D'
          : p.ready
            ? 'Ready'
            : 'Waiting'
        row.append(who, status)
        col.append(row)
      }
      return col
    })
  )
}

export function hud(s, me, now, spectating, practice) {
  const seconds = Math.max(0, Math.ceil((s.until - now) / 1000))
  byId('ember-score').textContent = s.score[0]
  byId('tide-score').textContent = s.score[1]
  byId('round').textContent = 'ROUND ' + String(s.round).padStart(2, '0')
  byId('time').textContent =
    s.phase === 'live'
      ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
      : '—'
  byId('identity').textContent = teams[me.team] + '  /  ' + me.name
  byId('hp').textContent = me.hp
  byId('hp-bar').style.width = me.hp + '%'
  byId('hud').style.setProperty('--team', colors[me.team])
  byId('weapon').textContent = guns[me.gun].name
  const glyph = byId('gun-icon')
  if (glyph.dataset.gun !== String(me.gun)) {
    glyph.dataset.gun = String(me.gun)
    glyph.innerHTML = icon(guns[me.gun].icon)
  }
  byId('ammo').textContent = me.mags[me.gun]
  byId('reserve').textContent = '/ ' + me.reserves[me.gun]
  byId('load-status').textContent = me.reloadAt
    ? 'Reloading…'
    : !me.mags[me.gun]
      ? me.reserves[me.gun]
        ? 'Reload'
        : 'Switch weapon'
      : ''
  byId('reticle').hidden = !me.hp || s.phase === 'result'
  const announcement = byId('announcer')
  let title = '',
    sub = ''
  if (s.phase === 'countdown') {
    title = 'Deploy in ' + Math.max(1, seconds)
    sub = (practice ? 'Bot practice' : teams[me.team]) + '  /  Round ' + s.round
  } else if (s.phase === 'result') {
    title = s.winner < 0 ? 'Round drawn' : teams[s.winner] + ' wins'
    sub = 'Next round in ' + seconds
  } else if (!me.hp) {
    title = spectating ? 'Watching ' + spectating.name : 'Spectating'
    sub = 'Back in next round'
  }
  announcement.hidden = !title
  announcement.firstElementChild.textContent = sub
  announcement.lastElementChild.textContent = title
  drawPlan(byId('radar'), s, me)
}

export function roomHud(s, me, practice, code) {
  const finished = s.phase === 'finished'
  byId('room-title').textContent = finished
    ? teams[s.winner] + ' wins ' + s.score[s.winner] + '–' + s.score[1 - s.winner]
    : 'Match lobby'
  byId('room').querySelector('small.ar-eyebrow').lastChild.textContent = practice
    ? ' Bot practice'
    : ' Private room'
  byId('room-invite').hidden = practice
  byId('room-code').textContent = code || ''
  renderRoster(byId('roster'), s, me.id, finished)
  byId('room-note').textContent = finished
    ? 'First to ' + WIN_SCORE + ' rounds. Ready up for a rematch.'
    : s.players.length === 1
      ? 'Invite a friend to the other team. You can ready up now.'
      : 'The match starts when everyone is ready.'
  byId('room').querySelector('[data-arena="ready"]').textContent = me.ready
    ? 'Cancel ready'
    : finished
      ? 'Rematch'
      : 'Ready up'
}
