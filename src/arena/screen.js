import {
  CREATOR_FORMATS,
  CREATOR_PLATFORMS,
  CREATOR_VIEW_PRESETS,
  calculateCreatorPayout
} from '../../shared/creator-program.js'
import {
  DEFAULT_FREE_DAILY_MATCHES,
  PREMIUM_PERKS,
  PREMIUM_PRICE_LABEL,
  computeDailyMatchAllowance,
  formatResetCountdown
} from '../../shared/premium.js'
import {
  landing as harbor,
  boatHeld,
  boatState,
  isBreakwaterRaider,
  nearHelm,
  BOAT_MAX_HP
} from '../../shared/breakwater.js'
import {
  blacktop,
  BOMB_DEFUSE_MS,
  BOMB_PLANT_MS,
  HELI_MAX_HP,
  isAttacker,
  nearBombSite,
  nearHeli,
  nearPlantedBomb
} from '../../shared/blacktop.js'
import {
  alpine,
  ALPINE_BOMB_DEFUSE_MS,
  ALPINE_BOMB_PLANT_MS,
  alpineZoneAt,
  cableCarState,
  isAlpineAttacker,
  nearAlpineBombSite,
  nearAlpinePlantedBomb
} from '../../shared/alpine.js'
import {
  blackwater,
  BLACKWATER_BOMB_DEFUSE_MS,
  BLACKWATER_BOMB_PLANT_MS,
  apcConvoyState,
  blackwaterZoneAt,
  isBlackwaterAttacker,
  nearBlackwaterBombSite,
  nearBlackwaterPlantedBomb
} from '../../shared/blackwater.js'
import { BOMB_CODE_DIGITS } from './bomb-models.js'
import { renderMapThumbnail } from './alpine-stats.js'
import { icon } from '../icons.js'
import { colors, drawPlan } from './view.js'
import { capacity } from '../../shared/network.js'
import {
  DEFAULT_PRIMARY,
  guns,
  botLevels,
  equipped,
  primaries,
  primaryUnlockState,
  teams,
  arenaMap,
  displaySides,
  teamDisplayName,
  canWalk,
  deployed,
  weaponComponents,
  weaponMetrics,
  nextRoundPurchase,
  WIN_SCORE,
  COMP_NO_BOT_MS,
  COMP_FILL_GAPS_MS,
  GRENADES,
  GRENADE_TYPES,
  KNIVES,
  KNIFE_GUN_INDEX,
  KNIFE_SLOT,
  KNIFE_STATS,
  knifeById,
  knifeRarity,
  knifeUnlockState,
  sanitizeKnife,
  sanitizeUnlockedKnife,
  unlockedKnives
} from '../../shared/arena.js'
import {
  FINISHES,
  RANK_TIERS,
  RETICLES,
  SEASON_PRIZES,
  SEASON_PRIZE_POOL,
  TITLES,
  buildTopTenBoard,
  rankCrestSvg,
  rankForRp,
  rankScaling,
  seasonCountdown,
  seasonPrizeForRank,
  titleById
} from '../../shared/ranking.js'

export const byId = (id) => document.getElementById('ar-' + id)
const act = (action, label, cls = '', glyph = '') =>
  `<button type="button" data-arena="${action}" class="ar-btn ${cls}">${glyph ? icon(glyph) : ''}${label}</button>`
const control = (key, name) => `<span><kbd>${key}</kbd>${name}</span>`
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const levelName = (level) => level[0].toUpperCase() + level.slice(1)
const levelOptions = botLevels
  .map(
    (level) =>
      `<option value="${level}"${level === 'medium' ? ' selected' : ''}>${levelName(level)}</option>`
  )
  .join('')
const rules = 'One life per round. First team to five wins.'

function rulesControlHtml(prefix, r) {
  return `
    <label>Rounds
      <select data-rule="${prefix}:winScore">
        ${[3, 5, 7].map((v) => `<option value="${v}"${r.winScore === v ? ' selected' : ''}>First to ${v}</option>`).join('')}
      </select>
    </label>
    <label>Timer
      <select data-rule="${prefix}:roundSec">
        ${[45, 75, 120].map((v) => `<option value="${v}"${r.roundSec === v ? ' selected' : ''}>${v}s</option>`).join('')}
      </select>
    </label>
    <label>Weapons
      <select data-rule="${prefix}:weapons">
        <option value="all"${r.weapons === 'all' ? ' selected' : ''}>All weapons</option>
        <option value="carbine"${r.weapons === 'carbine' ? ' selected' : ''}>Primary only</option>
        <option value="sidearm"${r.weapons === 'sidearm' ? ' selected' : ''}>Sidearm only</option>
      </select>
    </label>
    <label>Health
      <select data-rule="${prefix}:maxHp">
        ${[50, 100, 150].map((v) => `<option value="${v}"${r.maxHp === v ? ' selected' : ''}>${v} HP</option>`).join('')}
      </select>
    </label>
    <label class="ar-check">
      <input type="checkbox" data-rule="${prefix}:friendlyFire"${r.friendlyFire ? ' checked' : ''}>
      <span>Friendly fire</span>
    </label>`
}

export function makeScreen() {
  const root = document.createElement('main')
  root.id = 'arena'
  root.setAttribute('aria-label', 'Port Calder PvP arena')
  root.innerHTML = `
    <canvas id="ar-world" tabindex="0" aria-label="First-person arena"></canvas>
    <div class="ar-scrim"></div>
    <header class="ar-head">
      <div class="ar-brand">${icon('logo')}<b>NIGHTSHIFT</b><i></i><span>PORT CALDER ARENA</span></div>
      <div class="ar-tools">
        <div id="ar-pulse" class="ar-pulse" title="Live active users and players in Port Calder Arena">
          <span class="ar-dot"></span><b id="ar-pulse-text">1 online</b>
        </div>
        <select id="ar-quality" class="ar-quality-select" aria-label="Graphics quality" title="Graphics quality (rain, snow, shadows, bloom)">
          <option value="high">GFX: High</option>
          <option value="medium">GFX: Med</option>
          <option value="low">GFX: Low</option>
        </select>
        <div class="ar-music-pill">
          <button id="ar-music" type="button" data-arena="music" aria-label="Toggle tension music" title="Toggle tension music (M)"></button>
          <button id="ar-music-next" type="button" data-arena="music-next" aria-label="Next tension track" title="Next track (N)">${icon('next')}</button>
        </div>
        <button id="ar-audio" data-arena="sound" aria-label="Mute sound"></button>
        ${act('city', 'Back to city', 'ar-city', 'door')}
      </div>
    </header>
    <section id="ar-home" class="ar-home">
      <div class="ar-top-left-stack">
      <div id="ar-operator" class="ar-operator ar-glass" aria-label="Operator account and rank">
        <div class="ar-op-main">
          <button id="ar-op-crest" type="button" data-arena="rewards" class="ar-op-crest" aria-label="Open rank and rewards"></button>
          <div class="ar-op-body">
            <div class="ar-op-top">
              <button id="ar-op-identity" type="button" data-arena="account" class="ar-op-identity" title="Manage account">
                <b id="ar-op-handle">Guest</b>
                <span id="ar-op-acct-badge" class="ar-acct-badge is-guest">GUEST</span>
                <span id="ar-op-prem-badge" class="ar-acct-badge is-premium" hidden>◆ PREMIUM</span>
              </button>
              <span id="ar-op-rank" class="ar-op-rank"></span>
            </div>
            <div class="ar-rp-bar"><i id="ar-op-bar"></i></div>
            <div class="ar-op-foot">
              <span id="ar-op-stats" class="ar-op-stats"></span>
              <span class="ar-op-links">
                <button id="ar-op-account-link" type="button" data-arena="account" class="ar-op-link" hidden>Account</button>
                <button id="ar-op-knives-link" type="button" data-arena="rewards-knives" class="ar-op-link is-knives">Knives (1/${KNIVES.length})</button>
                <button type="button" data-arena="rewards" class="ar-op-link is-loadout">Loadout ›</button>
              </span>
            </div>
          </div>
        </div>
        <button id="ar-op-quota" type="button" data-arena="premium" class="ar-op-quota" hidden aria-label="Daily match allowance and Premium membership">
          <span class="ar-op-quota-main">
            <i class="ar-op-quota-dot" aria-hidden="true"></i>
            <span id="ar-op-quota-text">Matches today: 0 / 6</span>
          </span>
          <b id="ar-op-quota-cta">Premium ›</b>
        </button>
        <div id="ar-op-auth-bar" class="ar-op-auth-bar">
          <button id="ar-op-auth-btn" type="button" data-arena="auth-register" class="ar-op-acct-cta">Create Account</button>
          <button id="ar-op-signin-btn" type="button" data-arena="auth-login" class="ar-op-signin">Sign In</button>
        </div>
      </div>

      <button id="ar-creator-card" type="button" data-arena="creator-program" class="ar-creator-card ar-glass" aria-label="Clip and Post Real-Money Program — Earn $1,000 Real Money for 1M views">
        <div class="ar-creator-card-top">
          <span class="ar-creator-pill"><i class="ar-creator-dot" aria-hidden="true"></i>CLIP &amp; POST PROGRAM</span>
          <span class="ar-creator-rpm">$1 / 1K VIEWS</span>
        </div>
        <strong class="ar-creator-headline">Earn <em>$1,000 Real Money</em> for 1M Views</strong>
        <div class="ar-creator-sub">
          <span>Post clips &amp; videos · Real USD payouts from $10</span>
          <b>Details &amp; Rules ›</b>
        </div>
      </button>
      </div>

      <div class="ar-brief ar-hero">
        <div class="ar-map-choices" role="group" aria-label="Choose arena map">
          <button type="button" data-map="blackwater" aria-pressed="false">Blackwater Dam</button>
          <button type="button" data-map="alpine" aria-pressed="false">Alpine Outpost</button>
          <button type="button" data-map="blacktop" aria-pressed="false">Blacktop</button>
          <button type="button" data-map="breakwater" aria-pressed="false">Breakwater</button>
          <button type="button" data-map="drydock" aria-pressed="true">Drydock</button>
        </div>
        <h1 id="ar-map-title">DRYDOCK</h1>
        <div class="ar-map-card ar-glass">
          <canvas id="ar-map-thumb" width="144" height="76" aria-hidden="true"></canvas>
          <div class="ar-map-card-meta">
            <small id="ar-map-badge">PORT CALDER · CONTAINER QUAY</small>
            <p id="ar-map-rules">${rules}</p>
            <span id="ar-map-telemetry" class="ar-map-telemetry"></span>
          </div>
        </div>

        <div class="ar-mode-tabs" role="tablist" aria-label="Arena game modes">
          <button id="ar-tab-comp" type="button" role="tab" aria-selected="true" data-arena="mode-competitive" class="ar-mode-tab is-active">Competitive · Ranked</button>
          <button id="ar-tab-rivals" type="button" role="tab" aria-selected="false" data-arena="mode-rivals" class="ar-mode-tab">Rivals · 4v4 Bots</button>
          <button id="ar-tab-friendly" type="button" role="tab" aria-selected="false" data-arena="mode-friendly" class="ar-mode-tab">Friendly · Custom</button>
        </div>

        <div id="ar-panel-comp" class="ar-mode-panel">
          <div id="ar-comp-idle" class="ar-actions">
            ${act('queue-competitive', 'Find Match Now', 'ar-primary ar-hero-cta', 'play')}
            ${act('create', '+ Create Room', 'ar-secondary ar-hero-ghost')}
          </div>
          <div id="ar-queue-box" class="ar-queue-box" hidden>
            <div class="ar-queue-head">
              <span class="ar-dot is-searching"></span>
              <strong id="ar-queue-title">Finding competitive match…</strong>
              <span id="ar-queue-timer" class="ar-queue-timer">0:00</span>
            </div>
            <div id="ar-queue-meta" class="ar-queue-meta"></div>
            <div class="ar-actions">
              ${act('cancel-queue', 'Cancel search', 'ar-secondary')}
            </div>
          </div>
        </div>

        <div id="ar-panel-rivals" class="ar-mode-panel" hidden>
          <div class="ar-actions">
            ${act('rivals', 'Start Rivals Match', 'ar-primary ar-hero-cta', 'play')}
            <select id="ar-rival-size" class="ar-select-inline" aria-label="Rivals squad size">
              <option value="4" selected>4v4 vs bots</option>
              <option value="2">2v2 vs bots</option>
              <option value="1">1v1 vs bot</option>
            </select>
          </div>
        </div>

        <div id="ar-panel-friendly" class="ar-mode-panel" hidden>
          <div class="ar-actions">
            ${act('queue-friendly', 'Random Friendly', 'ar-primary ar-hero-cta', 'play')}
            ${act('create', '+ Create Online', 'ar-secondary ar-hero-ghost')}
            ${act('offline', 'Offline Room', 'ar-secondary ar-hero-ghost')}
          </div>
          <details class="ar-rules-pop">
            <summary>Custom match rules &amp; listing</summary>
            <div class="ar-rules-pop-body">
              <div id="ar-home-rules" class="ar-rules-grid"></div>
              <label class="ar-listed"><input id="ar-listed" type="checkbox" checked> List my room in Fast Game Search</label>
            </div>
          </details>
        </div>

        <div id="ar-notice" role="status" aria-live="polite"></div>
      </div>

      <aside class="ar-rail" aria-label="Fast game search and live rankings">
        <div class="ar-glass ar-search-card">
          <div class="ar-sec-head">
            <span>Fast Game Search</span>
            <div class="ar-sec-right">
              <b id="ar-rooms-count">0 OPEN</b>
              <button type="button" data-arena="refresh" class="ar-icon-link" aria-label="Refresh open rooms" title="Refresh rooms">↻</button>
            </div>
          </div>
          <form id="ar-join-form" class="ar-search-form">
            <input id="ar-code" placeholder="Room code, map, or host…" maxlength="220" autocapitalize="characters" spellcheck="false" autocomplete="off">
            <button class="ar-mini-go" type="submit">Go</button>
            <button class="ar-mini-watch" type="button" data-arena="watch-code" title="Watch live match with Free-Cam">Watch</button>
          </form>
          <div id="ar-rooms" class="ar-rooms-slim" aria-label="Available rooms"></div>
        </div>

        <div class="ar-glass ar-ranks-card">
          <div class="ar-sec-head">
            <span>Rankings</span>
            <div class="ar-rail-tabs" role="tablist" aria-label="Rankings view">
              <button type="button" data-arena="hub-ranks" class="is-active">Top 10</button>
              <button type="button" data-arena="hub-online">Online</button>
            </div>
          </div>
          <button id="ar-season-banner" type="button" data-arena="rewards" class="ar-season-banner" title="View monthly season prize pool and results">
            <div class="ar-season-top">
              <span class="ar-season-tag"><i class="ar-season-dot" aria-hidden="true"></i><b id="ar-season-title">SEASON 1</b><span id="ar-season-date" class="ar-season-date">JAN 1</span></span>
              <span id="ar-season-pool" class="ar-season-pool">$${SEASON_PRIZE_POOL.toLocaleString('en-US')} PRIZE POOL</span>
            </div>
            <div class="ar-season-mid">
              <div class="ar-season-meta">
                <small id="ar-season-label">Launches in</small>
                <em id="ar-season-sub">Top 10 cash · Month-end payout</em>
              </div>
              <div id="ar-season-clock" class="ar-season-clock" aria-label="Time remaining in ranking season">
                <span><b id="ar-cd-days">--</b><small>DAYS</small></span>
                <i>:</i>
                <span><b id="ar-cd-hours">--</b><small>HRS</small></span>
                <i>:</i>
                <span><b id="ar-cd-mins">--</b><small>MIN</small></span>
              </div>
            </div>
            <div class="ar-season-bar" aria-hidden="true"><b id="ar-season-fill"></b></div>
          </button>
          <div id="ar-home-tiers" class="ar-tier-strip" aria-label="Competitive rank tiers"></div>
          <div id="ar-hub-ranks" class="ar-hub-pane"></div>
          <div id="ar-hub-online" class="ar-hub-pane" hidden></div>
        </div>
      </aside>
    </section>
    <section id="ar-room" class="ar-dialog ar-room" hidden aria-label="Arena room">
      <small id="ar-room-eyebrow" class="ar-eyebrow"><span data-map-name>Drydock</span> <i></i> <span>Private room</span></small>
      <h2 id="ar-room-title">Match lobby</h2>
      <div id="ar-room-invite" class="ar-room-invite">
        <div><small>ROOM CODE</small><b id="ar-room-code"></b></div>${act('copy', 'Copy invite', 'ar-secondary')}
      </div>
      <input id="ar-share-url" aria-label="Invite link" readonly hidden>
      <div id="ar-settlement" class="ar-settlement" hidden></div>
      <div id="ar-room-rules" class="ar-room-rules" hidden></div>
      <label id="ar-bot-setup" class="ar-bot-level">Difficulty for new bots <select id="ar-bot-level">${levelOptions}</select></label>
      <div id="ar-roster" class="ar-roster"></div>
      ${act('market', 'Market · B', 'ar-secondary')}
      <div id="ar-lobby-loadout"></div>
      <p id="ar-room-note" role="status"></p>
      <div class="ar-actions">
        ${act('start', 'Start match', 'ar-primary', 'play')}
        <button id="ar-next-ranked" type="button" data-arena="next-ranked" class="ar-btn ar-primary" hidden>${icon('target')}Find next match</button>
        ${act('leave', 'Leave room', 'ar-secondary')}
      </div>
    </section>
    <section id="ar-hud" hidden aria-label="Match HUD">
      <div class="ar-game-shade"></div><div id="ar-smoke-veil" aria-hidden="true"></div><div id="ar-flash" aria-hidden="true"></div><div id="ar-cinematic-fade" aria-hidden="true"></div><div id="ar-scope" hidden aria-hidden="true"><i></i></div>
      <div class="ar-radar"><div><span class="ar-led"></span><span id="ar-zone-label" data-map-name>Drydock</span></div><canvas id="ar-radar" width="175" height="160" aria-label="Teammate radar"></canvas></div>
      <div class="ar-match-clock"><div id="ar-side-left" class="ar-team ar-ember"><small id="ar-ember-name">EMBER</small><b id="ar-ember-score">0</b></div>
        <div class="ar-time"><small id="ar-round">ROUND 01</small><b id="ar-time">01:15</b><em id="ar-mode-tag">FRIENDLY</em></div>
        <div id="ar-side-right" class="ar-team ar-tide"><b id="ar-tide-score">0</b><small id="ar-tide-name">TIDE</small></div></div>
      <div class="ar-game-tools"><div id="ar-fps" class="ar-fps" title="Live frame rate" aria-label="Live frames per second"><i aria-hidden="true"></i><b id="ar-fps-val">--</b><small>FPS</small></div>${act('market', 'Market · B')}${act('board', 'Score', '', 'levels')}${act('menu', 'Menu', '', 'pause')}</div>
      <div id="ar-feed" class="ar-feed" aria-live="polite"></div>
      <div id="ar-reticle" class="ar-ret-cross"><i></i><b></b></div><div id="ar-hitmark" hidden>×</div>
      <div id="ar-hurt"></div><b id="ar-hit-feedback" hidden></b><i id="ar-damage-direction" hidden></i>
      <div id="ar-announcer" class="ar-announcer" role="status"><small></small><strong></strong></div>
      <div id="ar-bomb-hud" class="ar-bomb-hud" hidden>
        <div><small id="ar-bomb-label">BOMB</small><b id="ar-bomb-timer">35.0s</b></div>
        <i><b id="ar-bomb-bar"></b></i>
        <em id="ar-bomb-sub"></em>
      </div>
      <div id="ar-bomb-action" class="ar-bomb-action" hidden aria-live="polite">
        <div class="ar-ba-ring">
          <svg viewBox="0 0 64 64" width="60" height="60" aria-hidden="true">
            <circle class="ar-ba-track" cx="32" cy="32" r="26"></circle>
            <circle id="ar-ba-arc" class="ar-ba-arc" cx="32" cy="32" r="26" stroke-dasharray="163.36" stroke-dashoffset="163.36"></circle>
          </svg>
          <b id="ar-ba-sec">3.0s</b>
        </div>
        <div class="ar-ba-info">
          <div class="ar-ba-top">
            <small id="ar-ba-title">PLANTING C4</small>
            <span id="ar-ba-badge" class="ar-ba-badge">ARMING</span>
          </div>
          <div id="ar-ba-code" class="ar-ba-code"></div>
          <em id="ar-ba-hint">Release E to cancel</em>
        </div>
      </div>
      <div id="ar-swim-hint" hidden>Weapons stowed · Swim toward a yellow ladder to climb</div>
      <div id="ar-boat-hud" class="ar-boat-hud" hidden>
        <div><small id="ar-vehicle-label">BOAT HULL</small><b id="ar-boat-hp">360</b></div>
        <i><b id="ar-boat-hp-bar"></b></i>
      </div>
      <button id="ar-drive-prompt" type="button" data-arena="drive" class="ar-drive-prompt" hidden>Press E · Drive boat</button>
      <div id="ar-round-loadout"></div>
      <div id="ar-report-slot"></div>
      <div id="ar-spec-bar" class="ar-spec-bar" hidden aria-label="Spectator status">
        <span id="ar-spec-badge" class="ar-spec-badge">SPECTATING</span>
        <strong id="ar-spec-name">—</strong>
        <span id="ar-spec-sub" class="ar-spec-sub">Back in next round</span>
      </div>
      <div class="ar-health"><small id="ar-identity"></small><div><span>+</span><b id="ar-hp">100</b><small>HP</small></div>
        <i><b id="ar-hp-bar"></b></i></div>
      <div id="ar-utility" class="ar-utility" role="group" aria-label="Tactical grenades">
        ${GRENADE_TYPES.map((t) => {
          const g = GRENADES[t]
          return `<button type="button" id="ar-nade-${t}" data-arena="nade-${t}" class="ar-nade-pill is-${t}" title="${g.name} (${g.key})"><kbd>${g.key}</kbd>${icon(g.icon)}<span>${g.short}</span><b>${g.count}</b></button>`
        }).join('')}
      </div>
      <div class="ar-armory"><small id="ar-weapon"></small><div><i id="ar-gun-icon"></i><b id="ar-ammo"></b><span id="ar-reserve"></span></div><em id="ar-load-status"></em></div>
      <div id="ar-bindings" class="ar-bindings">${control('WASD', 'Move')}${control('Click', 'Fire')}${control('R', 'Reload')}${control('1 / 2', 'Guns')}${control('Q', 'Knife')}${control('3–5 / G', 'Grenades')}${control('C', 'Crouch')}</div>

      <div class="ar-touch"><div id="ar-stick" aria-label="Move"><i></i></div>
        <div class="ar-touch-actions">
          <button id="ar-aim" data-arena="aim" aria-pressed="false">Aim</button>
          <button id="ar-crouch" data-arena="crouch" aria-pressed="false">Crouch</button>
          <button data-arena="swap" aria-label="Switch gun">Swap</button>
          <button id="ar-touch-knife" data-arena="knife" aria-label="Equip knife">Knife</button>
          <button data-arena="reload" aria-label="Reload">Reload</button>
          <button data-arena="jump" aria-label="Jump">Jump</button>
          <button data-arena="nade-smoke" aria-label="Throw Smoke Grenade">Smoke</button>
          <button data-arena="nade-flash" aria-label="Throw Flash Grenade">Flash</button>
          <button data-arena="nade-frag" aria-label="Throw Frag Bomb">Bomb</button>
          <button id="ar-touch-drive" data-arena="drive" aria-label="Drive or board vehicle" hidden>Drive</button>
          <button id="ar-touch-up" aria-label="Helicopter ascend" hidden>▲ Up</button>
          <button id="ar-touch-down" aria-label="Helicopter descend" hidden>▼ Down</button>
          <button id="ar-touch-plant" aria-label="Plant or detach bomb" hidden>Plant</button>
          <button id="ar-fire" aria-label="Fire weapon">${icon('target')}</button>
        </div></div>
    </section>
    <div id="ar-overlay" class="ar-overlay" hidden>
      <section class="ar-dialog" role="dialog" aria-modal="true" aria-labelledby="ar-menu-title">
        <div class="ar-eyebrow"><span data-map-name>Drydock</span> <i></i> <span id="ar-game-mode"></span></div>
        <h2 id="ar-menu-title"></h2>
        <div id="ar-score-list" class="ar-roster" hidden></div>
        <div id="ar-keys" class="ar-keys">
          ${control('WASD', 'Move')}${control('Mouse / arrows', 'Look')}${control('Click / F', 'Fire / Slash / Throw')}
          ${control('Right click', 'Aim / Heavy stab / Lob')}${control('Q / V', 'Knife (fast run)')}${control('R / T', 'Reload / Inspect knife')}${control('3 / 4 / 5', 'Smoke / Flash / Bomb')}${control('G', 'Quick throw grenade')}${control('C', 'Hold to crouch')}${control('Space', 'Jump')}${control('E', 'Drive / Board / Plant')}${control('1 / 2', 'Switch gun')}${control('LMB / RMB', 'Switch teammate (spectating)')}${control('M / N', 'Music / Next')}${control('Tab', 'Scoreboard')}
        </div>
        <div class="ar-pause-music">
          <button id="ar-pause-music" type="button" data-arena="music" class="ar-btn ar-secondary"></button>
          <button type="button" data-arena="music-next" class="ar-btn ar-secondary" aria-label="Next tension track">${icon('next')} Next track</button>
          <select id="ar-pause-quality" class="ar-select-inline ar-pause-q" aria-label="Graphics quality">
            <option value="high">Graphics: High</option>
            <option value="medium">Graphics: Medium</option>
            <option value="low">Graphics: Low (Max FPS)</option>
          </select>
        </div>
        <label class="ar-pause-sens" for="ar-pause-sens">
          <span>Mouse sensitivity</span>
          <input id="ar-pause-sens" type="range" min="0.2" max="2.5" step="0.05" value="1" aria-label="Mouse sensitivity">
          <b id="ar-pause-sens-val">1.00×</b>
        </label>
        <div id="ar-pause-telemetry" class="ar-pause-telemetry" hidden></div>
        <label id="ar-live-bots" class="ar-bot-level" hidden>Difficulty for all bots <select id="ar-live-level"><option value="" disabled>Mixed</option>${levelOptions}</select></label>
        <p id="ar-pause-note"></p>
        <div class="ar-actions">${act('resume', 'Resume', 'ar-primary', 'play')}${act('market', 'Market · B', 'ar-secondary')}${act('leave', 'Leave match', 'ar-secondary')}</div>
      </section>
    </div>
    <div id="ar-auth-modal" class="ar-overlay" hidden>
      <section class="ar-dialog ar-auth-dialog" role="dialog" aria-modal="true" aria-labelledby="ar-auth-title">
        <div class="ar-rewards-top">
          <div>
            <div class="ar-eyebrow">Port Calder Arena <i></i> Player account</div>
            <h2 id="ar-auth-title">Create Account</h2>
          </div>
          <button type="button" data-arena="close-auth" class="ar-icon-btn" aria-label="Close account modal">${icon('close')}</button>
        </div>
        <div class="ar-modal-body">
        <div id="ar-auth-guest-view">
          <p id="ar-auth-prompt" class="ar-auth-prompt" hidden></p>
          <p class="ar-auth-hint">Sign in or create an account with Clerk to keep your RP, callsign, weapon finishes, and monthly Top 10 cash prizes across devices.</p>
          <div id="ar-auth-error" class="ar-auth-msg is-error" role="alert" hidden></div>
          <div class="ar-auth-form">
            <button type="button" data-arena="clerk-signup" class="ar-btn ar-primary ar-auth-submit">Create Account with Clerk</button>
            <button type="button" data-arena="clerk-signin" class="ar-btn ar-secondary ar-auth-submit">Sign In with Clerk</button>
          </div>
          <button id="ar-auth-guest-skip" type="button" data-arena="auth-continue-guest" class="ar-auth-skip" hidden>Continue as guest instead</button>
        </div>
        <div id="ar-auth-member-view" hidden>
          <p id="ar-member-prompt" class="ar-auth-prompt" hidden></p>
          <div id="ar-acct-card" class="ar-acct-member-card"></div>
          <form id="ar-acct-name-form" class="ar-auth-form" novalidate>
            <label class="ar-auth-field">
              <span>Arena callsign</span>
              <div class="ar-auth-inline">
                <input id="ar-acct-name" type="text" minlength="3" maxlength="16" autocomplete="username" placeholder="Your in-game handle" required>
                <button id="ar-acct-name-btn" type="submit" class="ar-btn ar-primary">Save</button>
              </div>
              <small>Shown on the leaderboard, kill feed, and match lobby.</small>
            </label>
          </form>
          <div id="ar-clerk-manage" class="ar-clerk-manage">
            <div class="ar-clerk-manage-info">
              <strong id="ar-clerk-email">Managed by Clerk</strong>
              <small>Update email, password, 2FA, or connected login providers.</small>
            </div>
            <button type="button" data-arena="clerk-profile" class="ar-btn ar-secondary ar-auth-submit">Manage Account &amp; Security</button>
          </div>
          <div id="ar-acct-msg" class="ar-auth-msg" role="status" hidden></div>
          <div class="ar-acct-footer">
            <button type="button" data-arena="rewards" class="ar-btn ar-secondary">Rank &amp; Loadout</button>
            <button id="ar-acct-prem-btn" type="button" data-arena="premium" class="ar-btn ar-secondary">Premium · $4.99/mo</button>
            <button type="button" data-arena="auth-logout" class="ar-btn ar-btn-danger">Sign Out</button>
          </div>
        </div>
        </div>
      </section>
    </div>
    <div id="ar-rewards-modal" class="ar-overlay" hidden>
      <section class="ar-dialog ar-rewards-dialog" role="dialog" aria-modal="true" aria-labelledby="ar-rewards-title">
        <div class="ar-rewards-top">
          <div>
            <div class="ar-eyebrow">Competitive career <i></i> Rank rewards</div>
            <h2 id="ar-rewards-title">Rank &amp; Loadout</h2>
          </div>
          <button type="button" data-arena="close-rewards" class="ar-icon-btn" aria-label="Close rewards">${icon('close')}</button>
        </div>
        <div class="ar-rewards-body">
          <div id="ar-tier-ladder" class="ar-tier-ladder"></div>
          <div id="ar-knives-section" class="ar-reward-group">
            <h3>Melee knives <small id="ar-knives-heading-meta">(1 default + ${KNIVES.length - 1} unlockable 3D blades · Key Q)</small></h3>
            <div id="ar-loadout-knife-stage" class="ar-loadout-knife-stage" title="Drag to spin 3D knife">
              <canvas id="ar-loadout-knife-3d" width="560" height="220" aria-label="3D knife preview"></canvas>
              <div class="ar-lk-top">
                <div>
                  <span id="ar-lk-rarity" class="ar-lk-rarity">STANDARD</span>
                  <h4 id="ar-lk-name">K-09 Field Knife</h4>
                  <p id="ar-lk-design">Drop-Point Combat · Parkerized Steel</p>
                </div>
                <span id="ar-lk-pill" class="ar-inspect-pill is-equipped">EQUIPPED</span>
              </div>
              <div class="ar-lk-bottom">
                <span id="ar-lk-tagline"></span>
                <small>Drag to spin 360° · Press Q in match</small>
              </div>
            </div>
            <div id="ar-knife-grid" class="ar-knife-grid"></div>
          </div>
          <div class="ar-reward-group">
            <h3>Monthly season rewards <small>(Top 10 cash prizes · starts Jan 1)</small></h3>
            <div id="ar-season-rewards-box" class="ar-season-modal"></div>
          </div>
          <div class="ar-reward-group">
            <h3>Weapon finishes <small>(visible in 3D)</small></h3>
            <div id="ar-finish-grid" class="ar-reward-grid"></div>
          </div>
          <div class="ar-reward-group">
            <h3>Reticle styles</h3>
            <div id="ar-reticle-grid" class="ar-reward-grid"></div>
          </div>
          <div class="ar-reward-group">
            <h3>Callsign titles</h3>
            <div id="ar-title-grid" class="ar-reward-grid"></div>
          </div>
          <div class="ar-reward-group">
            <h3>Recent ranked matches</h3>
            <div id="ar-history-list" class="ar-history-list"></div>
          </div>
        </div>
      </section>
    </div>
    <div id="ar-creator-modal" class="ar-overlay" hidden>
      <section class="ar-dialog ar-creator-dialog" role="dialog" aria-modal="true" aria-labelledby="ar-creator-title">
        <div class="ar-rewards-top">
          <div>
            <div class="ar-eyebrow">Clip &amp; post program <i></i> Real-money creator payouts</div>
            <h2 id="ar-creator-title">Earn $1,000 Real Money for 1M Views</h2>
          </div>
          <button type="button" data-arena="close-creator" class="ar-icon-btn" aria-label="Close creator program">${icon('close')}</button>
        </div>
        <div class="ar-creator-body">
          <div class="ar-creator-hero-strip">
            <div class="ar-creator-stat">
              <small>REAL-MONEY PAYOUT</small>
              <strong>$1,000 <span>USD / 1M views</span></strong>
            </div>
            <div class="ar-creator-stat is-accent">
              <small>EXACT CASH RATE</small>
              <strong>$1.00 <span>USD / 1K views</span></strong>
            </div>
            <div class="ar-creator-stat">
              <small>SMALL-BATCH CASHOUT</small>
              <strong>$10 min <span>(10K views)</span></strong>
            </div>
          </div>

          <div class="ar-creator-calc">
            <div class="ar-creator-calc-head">
              <div>
                <h3>Real-Money Payout Calculator</h3>
                <p>Paid in <strong>real USD cash</strong> (not in-game currency). No need to wait for 1,000,000 views — combine your clips &amp; video posts and cash out starting at <strong>10,000 views ($10)</strong>.</p>
              </div>
              <div class="ar-creator-calc-out">
                <strong id="ar-creator-calc-usd">$100.00</strong>
                <small id="ar-creator-calc-note">100,000 views · Ready for real-money batch cashout</small>
              </div>
            </div>
            <div class="ar-creator-calc-controls">
              <input id="ar-creator-views-range" type="range" min="1000" max="1000000" step="1000" value="100000" aria-label="Estimated views slider">
              <div class="ar-creator-presets">
                ${CREATOR_VIEW_PRESETS.map(
                  (p) => `<button type="button" data-creator-views="${p.views}" class="ar-creator-preset">${p.label} → $${(p.views / 1000).toLocaleString('en-US')}</button>`
                ).join('')}
              </div>
            </div>
          </div>

          <div class="ar-creator-formats">
            <div class="ar-creator-fmt-card">
              <b>Clip &amp; Post Short-Form</b>
              <p>Post 15s+ highlights, clutches, 1v4 aces, sniper flicks, or funny moments on <strong>TikTok, YouTube Shorts, Instagram Reels, or X</strong>.</p>
            </div>
            <div class="ar-creator-fmt-card">
              <b>Full Videos &amp; Montages</b>
              <p>Upload full matches, frag edits, weapon showcases, or map guides on <strong>YouTube, Twitch Clips, Kick Clips, or X</strong>. Views from all your posts stack toward one real-money cashout.</p>
            </div>
          </div>

          <div class="ar-creator-rules">
            <div class="ar-creator-rules-head">
              <h3>Program Rules &amp; Payout Terms</h3>
              <button id="ar-copy-play-link" type="button" data-arena="copy-play-link" class="ar-btn ar-secondary">Copy Play Link</button>
            </div>
            <ol class="ar-creator-rule-list">
              <li><strong>Real Money — $1 USD per 1,000 Verified Views:</strong> Every 1,000 verified organic views pays <strong>$1.00 in real money</strong> ($1,000 USD per 1,000,000 views — not in-game credits). Views from multiple clips and posts stack together.</li>
              <li><strong>Cash Out in Smaller Batches:</strong> Withdraw real cash once your combined verified views reach <strong>10,000 views ($10 USD minimum)</strong>. Payouts settle weekly every Friday via <strong>PayPal, Wise, or USDC</strong>.</li>
              <li><strong>Required Attribution:</strong> Mention <strong>Nightshift / Port Calder Arena</strong> in your title, caption, or pinned comment and include the game link (use <em>Copy Play Link</em> above).</li>
              <li><strong>Original Gameplay Only:</strong> Videos must clearly show Port Calder Arena gameplay (no re-uploading another creator's edit, static slideshows, or unrelated footage).</li>
              <li><strong>Cross-Posting Allowed:</strong> Posting your own original edit on TikTok + YouTube Shorts + Instagram Reels counts separately on each platform — each unique platform URL can be submitted once.</li>
              <li><strong>Organic Views Only (7-Day Verification):</strong> Public view counts must remain visible. Botted, paid-promotion, view-farmed, or artificially looped views are disqualified and forfeit pending batch rewards.</li>
              <li><strong>Verified Arena Account:</strong> Sign in with your Arena account before submitting so clips and payouts stay tied to your profile.</li>
            </ol>
          </div>

          <div class="ar-creator-submit-box">
            <div class="ar-creator-rules-head">
              <h3>Submit a Clip or Post</h3>
              <span id="ar-creator-batch-badge" class="ar-creator-batch-badge">0 submitted · $0.00 pending</span>
            </div>
            <div id="ar-creator-guest-gate" class="ar-creator-guest-gate" hidden>
              <span>Sign in with your Arena account to submit clips/posts and track your real-money payouts.</span>
              <button type="button" data-arena="creator-signin" class="ar-btn ar-primary">Sign In / Create Account</button>
            </div>
            <form id="ar-creator-form" class="ar-auth-form" novalidate>
              <div class="ar-auth-row2">
                <label class="ar-auth-field">
                  <span>Platform</span>
                  <select id="ar-creator-platform" class="ar-creator-select">
                    ${CREATOR_PLATFORMS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}
                  </select>
                </label>
                <label class="ar-auth-field">
                  <span>Format</span>
                  <select id="ar-creator-format" class="ar-creator-select">
                    ${CREATOR_FORMATS.map((f) => `<option value="${f.id}">${f.label}</option>`).join('')}
                  </select>
                </label>
              </div>
              <label class="ar-auth-field">
                <span>Public Clip or Video Post Link</span>
                <input id="ar-creator-url" type="url" maxlength="360" placeholder="https://www.tiktok.com/@you/video/... or https://youtube.com/shorts/..." required>
              </label>
              <div class="ar-auth-row2">
                <label class="ar-auth-field">
                  <span>Current Views (min 1,000)</span>
                  <input id="ar-creator-views" type="number" min="1000" max="50000000" step="100" value="10000" required>
                </label>
                <label class="ar-auth-field">
                  <span>Payout Contact (PayPal / Wise / USDC)</span>
                  <input id="ar-creator-contact" type="text" maxlength="140" placeholder="you@email.com or wallet / @handle" required>
                </label>
              </div>
              <div id="ar-creator-msg" class="ar-auth-msg" role="status" hidden></div>
              <button id="ar-creator-submit-btn" type="submit" class="ar-btn ar-primary ar-auth-submit">Submit for Batch Verification</button>
            </form>
            <div id="ar-creator-list" class="ar-creator-list"></div>
          </div>
        </div>
      </section>
    </div>
    <div id="ar-premium-modal" class="ar-overlay" hidden>
      <section class="ar-dialog ar-premium-dialog" role="dialog" aria-modal="true" aria-labelledby="ar-prem-title">
        <div class="ar-rewards-top">
          <div>
            <div class="ar-eyebrow">Port Calder Arena <i></i> Premium membership</div>
            <h2 id="ar-prem-title">Unlock Unlimited Matches &amp; Premium Perks</h2>
          </div>
          <button type="button" data-arena="close-premium" class="ar-icon-btn" aria-label="Close Premium modal">${icon('close')}</button>
        </div>
        <div class="ar-modal-body ar-prem-body">
          <div id="ar-prem-banner" class="ar-prem-banner"></div>
          <div class="ar-prem-compare">
            <div class="ar-prem-plan">
              <div class="ar-prem-plan-head">
                <span>FREEMIUM</span>
                <strong>Free</strong>
              </div>
              <ul>
                <li id="ar-prem-free-cap">Up to <b>${DEFAULT_FREE_DAILY_MATCHES} matches / day</b> (resets UTC midnight)</li>
                <li>Standard tactical melee &amp; mission-unlockable blades</li>
                <li>Competitive ranked ladder &amp; monthly Top 10 cash prizes</li>
              </ul>
            </div>
            <div class="ar-prem-plan is-pro">
              <div class="ar-prem-plan-head">
                <span>◆ PREMIUM ACCOUNT</span>
                <strong id="ar-prem-price-tag">${PREMIUM_PRICE_LABEL}</strong>
              </div>
              <ul>
                <li><b>Unlimited daily matches</b> across Competitive, Rivals &amp; Friendly</li>
                <li>Instant unlock of <b>Karambit · Solar Fade</b> &amp; Premium drops</li>
                <li><b>◆ PREMIUM</b> Operator crest · Cancel anytime via Polar.sh</li>
              </ul>
            </div>
          </div>
          <div class="ar-prem-perks">
            ${PREMIUM_PERKS.map(
              (perk) => `<div class="ar-prem-perk">
                <b>${esc(perk.title)}</b>
                <small>${esc(perk.detail)}</small>
              </div>`
            ).join('')}
          </div>
          <div id="ar-prem-msg" class="ar-auth-msg" role="status" hidden></div>
          <div id="ar-prem-footer" class="ar-prem-footer"></div>
        </div>
      </section>
    </div>
    <div id="ar-loading" class="ar-loading" hidden aria-live="polite">
      <div class="ar-loading-card">
        <canvas id="ar-loading-thumb" width="320" height="150" aria-hidden="true"></canvas>
        <div class="ar-loading-body">
          <small id="ar-loading-eyebrow">DEPLOYING TO SECTOR</small>
          <h2 id="ar-loading-title">ALPINE OUTPOST</h2>
          <p id="ar-loading-desc"></p>
          <div class="ar-loading-bar"><i></i></div>
        </div>
      </div>
    </div>`
  const report = document.createElement('aside')
  report.id = 'ar-report'
  report.hidden = true
  report.innerHTML = `<canvas width="156" height="204" aria-label="Hit locations on your character"></canvas>
    <div><small>Elimination report</small><strong></strong><p></p><span></span></div>`
  root.querySelector('#ar-report-slot').append(report)

  const marketOverlay = document.createElement('div')
  marketOverlay.id = 'ar-market-overlay'
  marketOverlay.className = 'ar-market-overlay'
  marketOverlay.hidden = true

  const familyMeta = {
    SMG: { cls: 'smg' },
    'Semi-auto': { cls: 'semi' },
    'Main rifle': { cls: 'rifle' },
    Sniper: { cls: 'sniper' }
  }
  const families = [...new Set(primaries.map((i) => guns[i].family))]
  const columnsHtml = families
    .map((family) => {
      const meta = familyMeta[family] || { cls: 'rifle' }
      const choices = primaries
        .filter((i) => guns[i].family === family)
        .map((i) => {
          const gun = guns[i]
          const key = primaries.indexOf(i) + 1
          const cadence =
            gun.family === 'Sniper'
              ? `${(gun.delay / 1000).toFixed(2)}s bolt`
              : `${Math.round(60000 / gun.delay)} RPM`
          const accessCls = gun.access ? ` is-access-${gun.access}` : ''
          return `<button type="button" class="ar-gun-card is-${meta.cls}${accessCls}" data-primary="${i}" aria-pressed="false">
            <div class="ar-gun-card-top">
              <kbd>${key}</kbd>
              <em class="ar-gun-state"></em>
            </div>
            <div class="ar-gun-thumb-wrap">
              <canvas class="ar-gun-thumb" data-gun-thumb="${i}" width="320" height="120" aria-hidden="true"></canvas>
            </div>
            <div class="ar-gun-card-foot">
              <b>${gun.name}</b>
              <span class="ar-gun-meta">${gun.damage} DMG · ${cadence}</span>
            </div>
          </button>`
        })
        .join('')
      return `<div class="ar-mkt-col is-${meta.cls}">
        <div class="ar-mkt-col-head"><strong>${family}</strong></div>
        <div class="ar-mkt-col-cards">${choices}</div>
      </div>`
    })
    .join('')

  const sidearm = guns[1]
  const nadesKitHtml = GRENADE_TYPES.map((t) => {
    const g = GRENADES[t]
    return `<span class="ar-kit-nade is-${t}" data-kit-nade="${t}" title="${g.name} (Key ${g.key})">
      ${icon(g.icon)}<b>${g.short}</b><small>×<span data-kit-nade-count="${t}">${g.count}</span></small>
    </span>`
  }).join('')

  const knifeCardsHtml = KNIVES.map((k) => {
    const rar = knifeRarity(k)
    const grad = `linear-gradient(90deg, ${k.swatch.join(', ')})`
    return `<button type="button" class="ar-knife-card is-rar-${k.rarity}" data-market-knife="${k.id}" style="--knife-accent:${k.accent};--rar-color:${rar.color}" aria-pressed="false">
      <div class="ar-knife-card-top">
        <span class="ar-knife-rar">${k.isDefault ? 'DEFAULT' : rar.label}</span>
        <em class="ar-knife-state"></em>
      </div>
      <div class="ar-knife-thumb-wrap">
        <canvas class="ar-knife-thumb" data-knife-thumb="${k.id}" width="320" height="120" aria-hidden="true"></canvas>
      </div>
      <div class="ar-knife-swatch-bar" style="background:${grad}"></div>
      <div class="ar-knife-card-foot">
        <b>${esc(k.name)}</b>
        <span class="ar-knife-meta">${esc(k.design)} · ${esc(k.skin)}</span>
        <span class="ar-knife-lock-req" hidden></span>
        <span class="ar-knife-prog" hidden><i></i></span>
      </div>
    </button>`
  }).join('')

  const picker = document.createElement('section')
  picker.id = 'ar-loadout'
  picker.className = 'ar-market'
  picker.setAttribute('role', 'dialog')
  picker.setAttribute('aria-modal', 'true')
  picker.setAttribute('aria-labelledby', 'ar-market-title')
  picker.innerHTML = `
    <header class="ar-mkt-head">
      <div class="ar-mkt-heading">
        <h2 id="ar-market-title">Market</h2>
        <div class="ar-mkt-tabs" role="tablist" aria-label="Market category">
          <button type="button" role="tab" data-market-tab="weapons" class="ar-mkt-tab is-active" aria-selected="true">Weapons</button>
          <button type="button" role="tab" data-market-tab="knives" class="ar-mkt-tab" aria-selected="false">${icon('knife')} Knives <span id="ar-tab-knife-count" class="ar-mkt-tab-count">1/${KNIVES.length}</span></button>
        </div>
        <span id="ar-mkt-badge" class="ar-mkt-badge">EQUIPS NOW</span>
        <span id="ar-mkt-map" class="ar-mkt-map">DRYDOCK</span>
        <span id="ar-mkt-rule-note" class="ar-mkt-rule-note" hidden></span>
      </div>
      <div class="ar-mkt-head-actions">
        <button type="button" data-arena="finish-market" class="ar-btn ar-mkt-done">Done · B</button>
        <button type="button" data-arena="finish-market" class="ar-icon-btn ar-mkt-close" aria-label="Close market">${icon('close')}</button>
      </div>
    </header>
    <div id="ar-market-body" class="ar-mkt-body">
      <div class="ar-mkt-grid-pane">
        <div id="ar-mkt-weapons-pane" class="ar-mkt-weapons-pane">
          <div class="ar-mkt-columns">${columnsHtml}</div>
          <div class="ar-mkt-dock">
            <div class="ar-mkt-kit">
              <div class="ar-mkt-kit-left">
                <button type="button" class="ar-kit-slot" data-inspect-gun="1" aria-pressed="false">
                  <canvas class="ar-gun-thumb" data-gun-thumb="1" width="320" height="120" aria-hidden="true"></canvas>
                  <span><b>${sidearm.name}</b><small>Key 2 · Backup</small></span>
                </button>
                <div class="ar-kit-knife-group">
                  <button type="button" class="ar-qk-arrow" data-knife-cycle="-1" title="Previous knife" aria-label="Previous knife">‹</button>
                  <button type="button" id="ar-kit-knife-btn" class="ar-kit-slot ar-kit-knife" data-inspect-knife="1" aria-pressed="false">
                    <canvas id="ar-kit-knife-thumb" class="ar-gun-thumb" data-knife-thumb="tactical" width="160" height="60" aria-hidden="true"></canvas>
                    <span><b id="ar-kit-knife-name">K-09 Field</b><small>Key Q · <em id="ar-qk-count">1/${KNIVES.length}</em> ›</small></span>
                  </button>
                  <button type="button" class="ar-qk-arrow" data-knife-cycle="1" title="Next knife" aria-label="Next knife">›</button>
                </div>
              </div>
              <div class="ar-kit-nades" aria-label="Included tactical utility">${nadesKitHtml}</div>
            </div>
          </div>
        </div>
        <div id="ar-mkt-knives-pane" class="ar-mkt-knives-pane" hidden>
          <div class="ar-mkt-knife-banner">
            <div class="ar-mkt-knife-banner-copy">
              <strong>MELEE ARSENAL</strong> · <span id="ar-mkt-knife-count">1 / ${KNIVES.length} unlocked</span>
            </div>
            <div class="ar-mkt-knife-filters" role="group" aria-label="Filter knives">
              <button type="button" class="ar-kf-pill is-active" data-knife-filter="all">All · ${KNIVES.length}</button>
              <button type="button" class="ar-kf-pill" data-knife-filter="unlocked">Unlocked</button>
              <button type="button" class="ar-kf-pill" data-knife-filter="locked">Locked</button>
              <button type="button" class="ar-qk-arrow" data-knife-cycle="-1" title="Previous knife" aria-label="Previous knife">‹</button>
              <button type="button" class="ar-qk-arrow" data-knife-cycle="1" title="Next knife" aria-label="Next knife">›</button>
            </div>
          </div>
          <div class="ar-mkt-knife-grid">${knifeCardsHtml}</div>
        </div>
      </div>
      <aside id="ar-mkt-inspector" class="ar-mkt-inspector" aria-label="Weapon inspector">
        <div id="ar-inspect-stage" class="ar-inspect-stage" title="Drag to spin 3D model">
          <canvas id="ar-inspect-3d" width="560" height="260" aria-label="3D weapon preview"></canvas>
          <div class="ar-inspect-top">
            <div>
              <span id="ar-inspect-class" class="ar-inspect-class">SMG</span>
              <h3 id="ar-inspect-name">Switchback SMG</h3>
              <p id="ar-inspect-trait">Fastest fire rate</p>
            </div>
            <span id="ar-inspect-pill" class="ar-inspect-pill">EQUIPPED</span>
          </div>
          <div class="ar-inspect-bottom">
            <span id="ar-inspect-finish-tag" class="ar-inspect-finish-tag">Field Steel</span>
            <span class="ar-inspect-drag-hint">DRAG 360°</span>
          </div>
        </div>
        <div class="ar-mkt-meta-slot">
          <div id="ar-mkt-finishes" class="ar-mkt-finishes">
            <span id="ar-mkt-finish-status" class="ar-mkt-finish-label">Field Steel</span>
            <div id="ar-mkt-finish-row" class="ar-mkt-finish-row">${FINISHES.map(
              (f) => `<button type="button" class="ar-fin-chip" data-market-finish="${f.id}" aria-pressed="false" title="${esc(f.name)}">
                <span class="ar-fin-dot" style="background:linear-gradient(135deg, ${f.swatch[0]} 48%, ${f.swatch[1]} 52%)"></span>
              </button>`
            ).join('')}</div>
          </div>
          <div id="ar-mkt-knife-meta" class="ar-mkt-knife-meta" hidden>
            <span id="ar-mkt-knife-swatch" class="ar-mkt-knife-swatch"></span>
            <span id="ar-mkt-knife-meta-text" class="ar-mkt-knife-meta-text">Parkerized Steel</span>
          </div>
        </div>
        <div id="ar-inspect-components" class="ar-inspect-components" aria-label="Weapon components"></div>
        <div id="ar-inspect-stats" class="ar-inspect-stats"></div>
        <div id="ar-inspect-range" class="ar-inspect-range"></div>
        <button id="ar-inspect-equip" type="button" class="ar-btn ar-primary ar-inspect-cta" data-primary="${DEFAULT_PRIMARY}">Equip primary</button>
      </aside>
    </div>`

  marketOverlay.append(picker)
  root.append(marketOverlay)
  const cursor = document.createElement('i')
  cursor.id = 'ar-menu-cursor'
  cursor.hidden = true
  cursor.setAttribute('aria-hidden', 'true')
  root.append(cursor)
  document.body.append(root)
  return root
}

const CLASS_STYLE = {
  SMG: 'smg',
  'Semi-auto': 'semi',
  'Main rifle': 'rifle',
  Sniper: 'sniper',
  Sidearm: 'sidearm',
  Melee: 'melee'
}

export function inspectMarketWeapon(match, me, opts = {}) {
  if (!match || !me) return
  const profile = opts.profile
  const equippedKnifeId = sanitizeKnife(profile?.loadout?.knife ?? me.knife)
  const inspectingKnife = opts.marketTab === 'knives' || Boolean(opts.inspectKnife)
  const finishesBox = byId('mkt-finishes')
  const knifeMetaBox = byId('mkt-knife-meta')
  const inspectorEl = byId('mkt-inspector')
  const stage = byId('inspect-stage')
  const clsEl = byId('inspect-class')
  const nameEl = byId('inspect-name')
  const traitEl = byId('inspect-trait')
  const pillEl = byId('inspect-pill')
  const finTag = byId('inspect-finish-tag')
  const compEl = byId('inspect-components')
  const statsEl = byId('inspect-stats')
  const rangeEl = byId('inspect-range')
  const cta = byId('inspect-equip')
  const picker = byId('loadout')

  const renderComponents = (compKey, items) => {
    if (!compEl) return
    if (compEl.dataset.compKey === compKey) return
    compEl.dataset.compKey = compKey
    compEl.innerHTML = items
      .map(
        (c) => `<div class="ar-comp-card">
        <span class="ar-comp-slot">${esc(c.slot)}</span>
        <strong class="ar-comp-name">${esc(c.name)}</strong>
        <small class="ar-comp-detail">${esc(c.detail)}</small>
      </div>`
      )
      .join('')
  }

  if (inspectingKnife) {
    const kId = sanitizeKnife(opts.inspectKnife || equippedKnifeId)
    const kObj = knifeById(kId)
    const rar = knifeRarity(kObj)
    const unlock = knifeUnlockState(kObj, profile || {})
    const isEquipped = kId === equippedKnifeId && unlock.unlocked
    const accent = kObj.accent || rar.color
    if (stage) {
      stage.dataset.gunClass = 'melee'
      stage.style.setProperty('--cls-accent', accent)
    }
    if (inspectorEl) {
      inspectorEl.dataset.gunClass = 'melee'
      inspectorEl.style.setProperty('--cls-accent', accent)
    }
    if (picker) picker.style.setProperty('--mkt-accent', accent)
    if (clsEl) clsEl.textContent = `${kObj.isDefault ? 'DEFAULT MELEE' : rar.label} · ${kObj.design.toUpperCase()}`
    if (nameEl) nameEl.textContent = kObj.name
    if (traitEl) traitEl.textContent = kObj.tagline
    if (pillEl) {
      pillEl.textContent = isEquipped
        ? 'EQUIPPED'
        : unlock.unlocked
          ? 'UNLOCKED'
          : `LOCKED · ${unlock.badge}`
      pillEl.className = `ar-inspect-pill ${
        isEquipped ? 'is-equipped' : unlock.unlocked ? 'is-compare' : 'is-locked'
      }`
    }
    if (finTag) {
      finTag.textContent = unlock.unlocked
        ? `Skin · ${kObj.skin}`
        : `Locked · ${unlock.requirement}`
      finTag.classList.toggle('is-locked', !unlock.unlocked)
    }
    if (finishesBox) finishesBox.hidden = true
    if (knifeMetaBox) {
      knifeMetaBox.hidden = false
      const sw = byId('mkt-knife-swatch')
      if (sw) sw.style.background = `linear-gradient(90deg, ${kObj.swatch.join(', ')})`
      const mt = byId('mkt-knife-meta-text')
      if (mt) mt.textContent = unlock.unlocked ? `${kObj.skin} · Unlocked` : unlock.requirement
    }
    renderComponents(`knife:${kId}`, weaponComponents(KNIFE_GUN_INDEX, kObj))
    if (picker) {
      for (const btn of picker.querySelectorAll('[data-primary],[data-inspect-gun]')) {
        btn.classList.remove('is-inspecting')
      }
      for (const btn of picker.querySelectorAll('[data-market-knife]')) {
        const bid = btn.dataset.marketKnife
        const bst = knifeUnlockState(bid, profile || {})
        const isEq = bid === equippedKnifeId && bst.unlocked
        btn.classList.toggle('is-inspecting', bid === kId && !isEq)
        btn.classList.toggle('is-equipped', isEq)
        btn.classList.toggle('is-locked', !bst.unlocked)
        btn.setAttribute('aria-pressed', String(isEq))
        const st = btn.querySelector('.ar-knife-state')
        if (st) {
          st.textContent =
            bid === equippedKnifeId && bst.unlocked
              ? 'EQUIPPED'
              : bst.unlocked
                ? 'UNLOCKED'
                : `LOCKED · ${bst.shortReq}`
        }
        const qkSt = btn.querySelector('.ar-qk-status')
        if (qkSt) {
          qkSt.textContent =
            bid === equippedKnifeId && bst.unlocked
              ? 'ACTIVE'
              : bst.unlocked
                ? 'READY'
                : bst.shortReq
        }
        const reqEl = btn.querySelector('.ar-knife-lock-req')
        if (reqEl) {
          reqEl.hidden = bst.unlocked
          if (!bst.unlocked) reqEl.textContent = bst.requirement
        }
        const progEl = btn.querySelector('.ar-knife-prog')
        if (progEl) {
          const showProg = !bst.unlocked && ['games', 'wins', 'kills', 'rank'].includes(bst.type)
          progEl.hidden = !showProg
          if (showProg) {
            const fill = progEl.querySelector('i')
            if (fill) fill.style.width = `${Math.round(bst.progress * 100)}%`
          }
        }
      }
      byId('kit-knife-btn')?.classList.add('is-inspecting')
    }
    const metrics = weaponMetrics(guns[KNIFE_GUN_INDEX])
    if (statsEl) {
      statsEl.innerHTML = metrics
        .map(
          (m) => `<div class="ar-stat-row">
          <span class="ar-stat-label">${m.label}</span>
          <div class="ar-stat-track"><i class="ar-stat-base" style="width:${m.score}%"></i></div>
          <span class="ar-stat-val">${m.text}</span>
        </div>`
        )
        .join('')
    }
    if (rangeEl) {
      rangeEl.innerHTML = `
        <div><small>QUICK SLASH</small><b>${KNIFE_STATS.slashDamage} · <em>${KNIFE_STATS.slashBackDamage} BACK</em></b></div>
        <div><small>HEAVY STAB</small><b>${KNIFE_STATS.heavyDamage} · <em>${KNIFE_STATS.heavyBackDamage} BACK</em></b></div>
        <div><small>UNLOCK</small><b>${esc(unlock.shortReq)}</b></div>
        <span class="ar-range-callout">${unlock.unlocked ? 'LMB Slash · RMB Heavy Stab · T Inspect Flourish' : esc(unlock.requirement)}</span>`
    }
    if (cta) {
      cta.removeAttribute('data-primary')
      cta.removeAttribute('data-arena')
      cta.removeAttribute('data-close-on-equip')
      cta.classList.toggle('is-locked', !unlock.unlocked)
      if (!unlock.unlocked) {
        cta.dataset.equipKnife = kId
        cta.disabled = true
        cta.textContent = `Locked · ${unlock.requirement}`
      } else if (isEquipped) {
        cta.removeAttribute('data-equip-knife')
        cta.dataset.arena = 'finish-market'
        cta.disabled = false
        cta.textContent = 'Equipped · Return to Match (Q)'
      } else {
        cta.dataset.equipKnife = kId
        cta.disabled = false
        cta.textContent = `Equip ${kObj.shortName}`
      }
    }
    return
  }

  if (finishesBox) finishesBox.hidden = false
  if (knifeMetaBox) knifeMetaBox.hidden = true
  if (stage) stage.style.removeProperty('--cls-accent')
  if (inspectorEl) inspectorEl.style.removeProperty('--cls-accent')
  byId('kit-knife-btn')?.classList.remove('is-inspecting')
  if (cta) {
    cta.removeAttribute('data-equip-knife')
    cta.removeAttribute('data-arena')
    cta.removeAttribute('data-close-on-equip')
  }

  const currentPrimary = me.primary ?? DEFAULT_PRIMARY
  const queuedPrimary = me.nextPrimary
  const selected = queuedPrimary ?? currentPrimary
  const inspectIdx =
    opts.inspectGun != null && guns[opts.inspectGun] && !guns[opts.inspectGun].melee
      ? opts.inspectGun
      : selected
  const g = guns[inspectIdx]
  const ref = guns[selected]
  const comparing = inspectIdx !== selected && inspectIdx !== 1
  const isNextRound = nextRoundPurchase(match, me)
  const cls = CLASS_STYLE[g.family] || 'rifle'
  const unlock = inspectIdx === 1 ? { unlocked: true, access: 'free', badge: '' } : primaryUnlockState(inspectIdx, profile || {})
  const gunAccent =
    unlock.access === 'admin'
      ? '#ffe066'
      : unlock.access === 'premium'
        ? '#f3a6ff'
        : { smg: '#4ee2cc', semi: '#7ecbff', rifle: '#ffb464', sniper: '#ff6f61', sidearm: '#d2dcc8' }[cls] || '#ffb464'

  if (stage) {
    stage.dataset.gunClass = cls
    stage.style.setProperty('--cls-accent', gunAccent)
  }
  if (inspectorEl) {
    inspectorEl.dataset.gunClass = cls
    inspectorEl.style.setProperty('--cls-accent', gunAccent)
  }
  if (picker) picker.style.setProperty('--mkt-accent', gunAccent)
  if (clsEl) clsEl.textContent = unlock.badge ? `${g.family.toUpperCase()} · ${unlock.badge}` : g.family.toUpperCase()
  if (nameEl) nameEl.textContent = g.name
  if (traitEl) traitEl.textContent = unlock.unlocked ? g.trait : `${g.trait} · ${unlock.requirement}`
  renderComponents(`gun:${inspectIdx}`, weaponComponents(inspectIdx))

  if (pillEl) {
    if (inspectIdx === 1) {
      pillEl.textContent = 'BACKUP SIDEARM'
      pillEl.className = 'ar-inspect-pill is-sidearm'
    } else if (!unlock.unlocked) {
      pillEl.textContent = `LOCKED · ${unlock.badge}`
      pillEl.className = `ar-inspect-pill is-locked is-access-${unlock.access}`
    } else if (queuedPrimary != null && inspectIdx === queuedPrimary) {
      pillEl.textContent = 'QUEUED NEXT RD'
      pillEl.className = 'ar-inspect-pill is-queued'
    } else if (inspectIdx === currentPrimary) {
      pillEl.textContent = 'EQUIPPED'
      pillEl.className = 'ar-inspect-pill is-equipped'
    } else {
      pillEl.textContent = 'COMPARING'
      pillEl.className = 'ar-inspect-pill is-compare'
    }
  }

  // Highlight inspected non-equipped card (e.g. locked weapon or sidearm) cleanly without colliding with equipped/hover states
  if (picker) {
    for (const btn of picker.querySelectorAll('[data-primary],[data-inspect-gun]')) {
      const idx = Number(btn.dataset.primary ?? btn.dataset.inspectGun)
      btn.classList.toggle('is-inspecting', idx === inspectIdx && idx !== selected)
    }
    for (const btn of picker.querySelectorAll('[data-market-knife]')) {
      btn.classList.remove('is-inspecting')
    }
  }

  // Finish tag & swatch strip
  const peak = profile?.peakRp ?? 0
  const equippedFinish = profile?.loadout?.finish || 'steel'
  const previewFinish = opts.previewFinish || equippedFinish
  const activeFinObj = FINISHES.find((f) => f.id === previewFinish) || FINISHES[0]
  const activeFinUnlocked = peak >= activeFinObj.minRp
  const activeFinTier = RANK_TIERS.find((t) => t.id === activeFinObj.tier)

  if (finTag) {
    finTag.textContent =
      previewFinish === equippedFinish
        ? `Finish · ${activeFinObj.name}`
        : activeFinUnlocked
          ? `Preview · ${activeFinObj.name} (Click to equip)`
          : `Preview · ${activeFinObj.name} · Locked (${activeFinObj.minRp} RP)`
    finTag.classList.toggle('is-locked', !activeFinUnlocked)
  }
  const finStatus = byId('mkt-finish-status')
  if (finStatus) {
    finStatus.textContent =
      previewFinish === equippedFinish
        ? `${activeFinObj.name} · Equipped`
        : activeFinUnlocked
          ? `${activeFinObj.name} · Unlocked`
          : `${activeFinObj.name} · Reach ${activeFinTier?.name || ''} (${activeFinObj.minRp} RP)`
  }
  const finRow = byId('mkt-finish-row')
  if (finRow) {
    for (const f of FINISHES) {
      const btn = finRow.querySelector(`[data-market-finish="${f.id}"]`)
      if (!btn) continue
      const unlocked = peak >= f.minRp
      const isEq = equippedFinish === f.id
      const isPrev = previewFinish === f.id
      const tier = RANK_TIERS.find((t) => t.id === f.tier)
      const tip = unlocked
        ? `${f.name} — Click to equip`
        : `${f.name} — Preview in 3D · Reach ${tier?.name || ''} (${f.minRp} RP) to unlock`
      btn.classList.toggle('is-locked', !unlocked)
      btn.classList.toggle('is-equipped', isEq)
      btn.classList.toggle('is-preview', isPrev)
      btn.setAttribute('aria-pressed', String(isEq))
      btn.title = tip
      btn.setAttribute('aria-label', tip)
    }
  }

  // 5 Stat bars with live green/red hover comparison deltas against currently selected primary
  const metrics = weaponMetrics(g)
  const refMetrics = weaponMetrics(ref)
  if (statsEl) {
    statsEl.innerHTML = metrics
      .map((m, i) => {
        const delta = comparing ? m.score - refMetrics[i].score : 0
        const baseW = delta < 0 ? m.score : comparing ? Math.min(m.score, refMetrics[i].score) : m.score
        const gainW = delta > 0 ? delta : 0
        const lossW = delta < 0 ? -delta : 0
        const deltaTag =
          delta > 0
            ? `<em class="is-pos">+${delta}</em>`
            : delta < 0
              ? `<em class="is-neg">${delta}</em>`
              : ''
        return `<div class="ar-stat-row">
          <span class="ar-stat-label">${m.label}</span>
          <div class="ar-stat-track">
            <i class="ar-stat-base" style="width:${baseW}%"></i>
            ${gainW ? `<i class="ar-stat-gain" style="left:${baseW}%;width:${gainW}%"></i>` : ''}
            ${lossW ? `<i class="ar-stat-loss" style="left:${baseW}%;width:${lossW}%"></i>` : ''}
          </div>
          <span class="ar-stat-val">${m.text}${deltaTag}</span>
        </div>`
      })
      .join('')
  }

  // Clean inline ballistics summary + live visual range sweet-spot meter
  if (rangeEl) {
    const nearPct = Math.min(82, Math.max(12, Math.round((g.near / 50) * 100)))
    const farPct = Math.min(100, Math.max(nearPct + 14, Math.round((g.far / 50) * 100)))
    const callout =
      g.damage >= 100
        ? `1-shot body ≤ ${g.near}m`
        : g.headDamage >= 100
          ? `1-shot head ≤ ${g.far}m`
          : ''
    rangeEl.innerHTML = `
      <div><small>CLOSE ≤ ${g.near}m</small><b>${g.damage} · <em>${g.headDamage} HS</em></b></div>
      <div><small>LONG ${g.far}m+</small><b>${g.farDamage}</b></div>
      <div><small>MAG / RELOAD</small><b>${g.mag}/${g.reserve} · ${(g.reload / 1000).toFixed(1)}s</b></div>
      <div class="ar-range-profile">
        <span class="ar-rp-track">
          <i class="ar-rp-sweet" style="width:${nearPct}%"></i>
          <i class="ar-rp-taper" style="left:${nearPct}%;width:${farPct - nearPct}%"></i>
        </span>
        <small>0m — Full DMG ${g.near}m — Falloff ${g.far}m</small>
      </div>
      ${callout ? `<span class="ar-range-callout">${callout}</span>` : ''}`
  }

  if (cta) {
    if (inspectIdx === 1) {
      cta.removeAttribute('data-primary')
      cta.dataset.arena = 'finish-market'
      cta.disabled = false
      cta.classList.remove('is-locked')
      cta.textContent = 'Backup Sidearm (Key 2) · Return to Match'
    } else if (!unlock.unlocked) {
      cta.dataset.primary = String(inspectIdx)
      cta.removeAttribute('data-arena')
      cta.disabled = true
      cta.classList.add('is-locked')
      cta.textContent =
        unlock.access === 'admin' ? 'Locked · Admin only' : 'Locked · Requires Premium'
    } else {
      const already = inspectIdx === selected
      cta.classList.remove('is-locked')
      if (already) {
        cta.removeAttribute('data-primary')
        cta.dataset.arena = 'finish-market'
        cta.disabled = false
        cta.textContent =
          queuedPrimary != null && inspectIdx === queuedPrimary
            ? 'Queued Next Round · Return to Match (B)'
            : 'Equipped · Return to Match (B)'
      } else {
        cta.removeAttribute('data-arena')
        cta.dataset.primary = String(inspectIdx)
        cta.dataset.closeOnEquip = '1'
        cta.disabled = false
        cta.textContent = isNextRound
          ? `Queue ${g.name} · Next round`
          : `Equip ${g.name}`
      }
    }
  }
}

export function loadoutHud(match, me, open, opts = {}) {
  const overlay = byId('market-overlay')
  if (!overlay) return
  overlay.hidden = !open
  if (!open || !match || !me) return

  const picker = byId('loadout')
  const isNextRound = nextRoundPurchase(match, me)
  const mapInfo = arenaMap(match.map)
  const mapEl = byId('mkt-map')
  if (mapEl) mapEl.textContent = `${mapInfo.name.toUpperCase()} · ROUND ${String(Math.max(1, match.round || 1)).padStart(2, '0')}`
  const titleEl = byId('market-title')
  if (titleEl) titleEl.textContent = isNextRound ? 'Next Round' : 'Market'

  const badgeEl = byId('mkt-badge')
  if (badgeEl) {
    badgeEl.textContent = isNextRound ? 'QUEUED NEXT ROUND' : 'EQUIPS NOW'
    badgeEl.classList.toggle('is-queued', isNextRound)
  }

  const ruleNote = byId('mkt-rule-note')
  if (ruleNote) {
    const modeRule = match.rules?.weapons
    ruleNote.hidden = !modeRule || modeRule === 'all'
    if (!ruleNote.hidden) {
      ruleNote.textContent =
        modeRule === 'sidearm'
          ? 'Sidearms only rule active'
          : 'Primary weapon only rule active'
    }
  }

  const currentPrimary = me.primary ?? DEFAULT_PRIMARY
  const queuedPrimary = me.nextPrimary
  const selected = queuedPrimary ?? currentPrimary
  picker.dataset.selected = String(selected)

  for (const button of picker.querySelectorAll('[data-primary]')) {
    if (button.id === 'ar-inspect-equip') continue
    const idx = Number(button.dataset.primary)
    const unlock = primaryUnlockState(idx, opts.profile || {})
    const isSelected = idx === selected
    const isEquippedNow = idx === currentPrimary
    const isQueued = queuedPrimary != null && idx === queuedPrimary
    button.setAttribute('aria-pressed', String(isSelected))
    button.classList.toggle('is-equipped', isEquippedNow && !isQueued)
    button.classList.toggle('is-queued', isQueued)
    button.classList.toggle('is-locked', !unlock.unlocked)
    button.classList.toggle('is-access-admin', unlock.access === 'admin')
    button.classList.toggle('is-access-premium', unlock.access === 'premium')
    const stateEl = button.querySelector('.ar-gun-state')
    if (stateEl) {
      stateEl.textContent = !unlock.unlocked
        ? unlock.badge || 'LOCKED'
        : isQueued
          ? 'NEXT RD'
          : isEquippedNow
            ? 'EQUIPPED'
            : unlock.badge || ''
    }
  }

  for (const t of GRENADE_TYPES) {
    const el = picker.querySelector(`[data-kit-nade-count="${t}"]`)
    if (el) el.textContent = String(me.nades?.[t] ?? GRENADES[t].count)
  }

  const mktTab = opts.marketTab === 'knives' ? 'knives' : 'weapons'
  const weaponsPane = byId('mkt-weapons-pane')
  const knivesPane = byId('mkt-knives-pane')
  if (weaponsPane) weaponsPane.hidden = mktTab === 'knives'
  if (knivesPane) knivesPane.hidden = mktTab !== 'knives'
  for (const tabBtn of picker.querySelectorAll('[data-market-tab]')) {
    const active = tabBtn.dataset.marketTab === mktTab
    tabBtn.classList.toggle('is-active', active)
    tabBtn.setAttribute('aria-selected', String(active))
  }
  const kitPrimaryBtn = byId('kit-primary-btn')
  if (kitPrimaryBtn) {
    kitPrimaryBtn.dataset.inspectGun = String(selected)
    const pThumb = byId('kit-primary-thumb')
    if (pThumb) pThumb.dataset.gunThumb = String(selected)
    const pName = byId('kit-primary-name')
    if (pName) pName.textContent = guns[selected]?.name || guns[DEFAULT_PRIMARY].name
    const pSub = byId('kit-primary-sub')
    if (pSub) {
      pSub.textContent =
        queuedPrimary != null ? 'Key 1 · Queued Next Rd' : `Key 1 · ${guns[selected]?.family || 'Primary'}`
    }
  }

  const eqKnifeId = sanitizeUnlockedKnife(opts.profile?.loadout?.knife ?? me.knife, opts.profile || {})
  const eqKnife = knifeById(eqKnifeId)
  const unlockedList = unlockedKnives(opts.profile || {})
  const mktCount = byId('mkt-knife-count')
  if (mktCount) mktCount.textContent = `${unlockedList.length} / ${KNIVES.length} unlocked`
  const tabCount = byId('tab-knife-count')
  if (tabCount) tabCount.textContent = `${unlockedList.length}/${KNIVES.length}`
  const qkCount = byId('qk-count')
  if (qkCount) qkCount.textContent = `${unlockedList.length}/${KNIVES.length}`
  const kitKnifeThumb = byId('kit-knife-thumb')
  if (kitKnifeThumb) kitKnifeThumb.dataset.knifeThumb = eqKnifeId
  const kitKnifeName = byId('kit-knife-name')
  if (kitKnifeName) kitKnifeName.textContent = eqKnife.shortName || eqKnife.name
  const knifeFilter = opts.knifeFilter || 'all'
  for (const fBtn of picker.querySelectorAll('[data-knife-filter]')) {
    const fVal = fBtn.dataset.knifeFilter
    fBtn.classList.toggle('is-active', fVal === knifeFilter)
    if (fVal === 'unlocked') fBtn.textContent = `Unlocked · ${unlockedList.length}`
    else if (fVal === 'locked') fBtn.textContent = `Locked · ${KNIVES.length - unlockedList.length}`
  }
  for (const btn of picker.querySelectorAll('[data-market-knife]')) {
    const bid = btn.dataset.marketKnife
    const bst = knifeUnlockState(bid, opts.profile || {})
    const isEq = bid === eqKnifeId && bst.unlocked
    btn.classList.toggle('is-equipped', isEq)
    btn.classList.toggle('is-locked', !bst.unlocked)
    btn.setAttribute('aria-pressed', String(isEq))
    if (btn.classList.contains('ar-knife-card')) {
      btn.hidden =
        (knifeFilter === 'unlocked' && !bst.unlocked) || (knifeFilter === 'locked' && bst.unlocked)
    }
    const st = btn.querySelector('.ar-knife-state')
    if (st) st.textContent = isEq ? 'EQUIPPED' : bst.unlocked ? 'UNLOCKED' : `LOCKED · ${bst.shortReq}`
    const qkSt = btn.querySelector('.ar-qk-status')
    if (qkSt) qkSt.textContent = isEq ? 'ACTIVE' : bst.unlocked ? 'READY' : bst.shortReq
    const reqEl = btn.querySelector('.ar-knife-lock-req')
    if (reqEl) {
      reqEl.hidden = bst.unlocked
      if (!bst.unlocked) reqEl.textContent = bst.requirement
    }
    const progEl = btn.querySelector('.ar-knife-prog')
    if (progEl) {
      const showProg = !bst.unlocked && ['games', 'wins', 'kills', 'rank'].includes(bst.type)
      progEl.hidden = !showProg
      if (showProg) {
        const fill = progEl.querySelector('i')
        if (fill) fill.style.width = `${Math.round(bst.progress * 100)}%`
      }
    }
  }

  inspectMarketWeapon(match, me, opts)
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
export function renderHomeRules(r) {
  byId('home-rules').innerHTML = rulesControlHtml('home', r)
}

export function renderProfileCard(profile, account = null, premiumSystem = null) {
  const r = profile.rank
  const crest = byId('op-crest')
  if (crest) {
    crest.style.borderColor = r.color
    crest.innerHTML = rankCrestSvg(r.id, 30)
    crest.title = `${r.label} · ${r.rp} RP — Click for Rank & Rewards`
  }
  const handleEl = byId('op-handle')
  if (handleEl) handleEl.textContent = account?.username || profile.name || 'Guest'
  const signedIn = !!account?.username
  const verified = signedIn && !!account.emailVerified
  const badgeEl = byId('op-acct-badge')
  if (badgeEl) {
    badgeEl.textContent = verified ? 'VERIFIED' : signedIn ? 'UNVERIFIED' : 'GUEST'
    badgeEl.classList.toggle('is-verified', verified)
    badgeEl.classList.toggle('is-unverified', signedIn && !verified)
    badgeEl.classList.toggle('is-guest', !signedIn)
  }
  const premBadge = byId('op-prem-badge')
  if (premBadge) {
    premBadge.hidden = !profile.isPremium
  }
  const quotaEl = byId('op-quota')
  if (quotaEl) {
    const sysEnabled =
      premiumSystem?.enabled !== undefined
        ? Boolean(premiumSystem.enabled)
        : profile.premiumSystemEnabled !== false
    const limit =
      premiumSystem?.dailyFreeMatchLimit ?? profile.dailyMatches?.limit ?? DEFAULT_FREE_DAILY_MATCHES
    const dm =
      profile.dailyMatches ||
      computeDailyMatchAllowance({
        isPremium: profile.isPremium,
        isAdmin: profile.isAdmin,
        premiumSystemEnabled: sysEnabled,
        dailyFreeMatchLimit: limit,
        usedToday: 0
      })
    if (!sysEnabled) {
      quotaEl.hidden = true
    } else {
      quotaEl.hidden = false
      const qTxt = byId('op-quota-text')
      const qCta = byId('op-quota-cta')
      const isPremOrAdmin = Boolean(profile.isPremium || profile.isAdmin)
      const atCap = !isPremOrAdmin && !dm.allowed
      const isLow = !isPremOrAdmin && dm.allowed && (dm.remaining ?? limit) <= 1
      quotaEl.classList.toggle('is-premium', isPremOrAdmin)
      quotaEl.classList.toggle('is-cap', atCap)
      quotaEl.classList.toggle('is-low', isLow)
      if (isPremOrAdmin) {
        if (qTxt) qTxt.textContent = profile.isPremium ? 'PREMIUM · Unlimited matches' : 'ADMIN · Unlimited matches'
        if (qCta) qCta.textContent = 'Perks ›'
      } else if (atCap) {
        if (qTxt)
          qTxt.textContent = `Daily cap ${dm.used}/${dm.limit} · Resets ${formatResetCountdown(dm.resetAt)}`
        if (qCta) qCta.textContent = 'Unlock Unlimited ›'
      } else {
        if (qTxt) qTxt.textContent = `Matches today: ${dm.used}/${dm.limit} · ${dm.remaining} left`
        if (qCta) qCta.textContent = 'Go Unlimited ›'
      }
    }
  }
  const authBar = byId('op-auth-bar')
  if (authBar) authBar.hidden = signedIn
  const acctLink = byId('op-account-link')
  if (acctLink) {
    acctLink.hidden = !signedIn
    acctLink.textContent = verified ? 'Account' : 'Verify Email'
  }
  const signinBtn = byId('op-signin-btn')
  if (signinBtn) signinBtn.hidden = signedIn
  const rankEl = byId('op-rank')
  if (rankEl) {
    rankEl.innerHTML = `<b style="color:${r.color}">${esc(r.label)}</b> · ${r.rp} RP`
  }
  const bar = byId('op-bar')
  if (bar) {
    bar.style.width = `${Math.round(r.progress * 100)}%`
    bar.style.background = r.color
  }
  const matches = profile.wins + profile.losses
  const winPct = matches ? Math.round((profile.wins / matches) * 100) : 0
  const stats = byId('op-stats')
  if (stats) {
    stats.textContent = `${profile.kd.toFixed(2)} K/D · ${winPct}% WR · ${profile.wins}W`
  }
  const knivesLink = byId('op-knives-link')
  if (knivesLink) {
    const uCount = unlockedKnives(profile).length
    knivesLink.textContent = `Knives (${uCount}/${KNIVES.length})`
  }

  const tierStrip = byId('home-tiers')
  if (tierStrip) {
    const shortNames = { bronze: 'BRZ', silver: 'SLV', gold: 'GLD', platinum: 'PLT', diamond: 'DIA', apex: 'APX' }
    tierStrip.innerHTML = RANK_TIERS.map((t) => {
      const current = r.id === t.id
      const reached = profile.peakRp >= t.minRp
      const minTxt = t.minRp >= 3000 ? '3k+' : String(t.minRp)
      return `<button type="button" data-arena="rewards" class="ar-tpip${current ? ' is-now' : ''}${reached ? ' is-reached' : ''}" style="--tier:${t.color}" title="${t.name} (${t.minRp}+ RP)">
        <b>${shortNames[t.id] || t.name.slice(0, 3).toUpperCase()}</b>
        <small>${minTxt}</small>
      </button>`
    }).join('')
  }
}

export function renderAccountModal(
  profile,
  account = null,
  { tab = 'register', prompt = '', allowGuestSkip = false, error = '' } = {}
) {
  const titleEl = byId('auth-title')
  const guestView = byId('auth-guest-view')
  const memberView = byId('auth-member-view')
  if (!guestView || !memberView) return

  if (account?.username) {
    guestView.hidden = true
    memberView.hidden = false
    const verified = !!account.emailVerified
    if (titleEl) titleEl.textContent = 'Account'
    const memberPrompt = byId('member-prompt')
    if (memberPrompt) {
      memberPrompt.hidden = !prompt
      memberPrompt.textContent = prompt || ''
    }
    const joined = account.createdAt
      ? new Date(account.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
      : 'Active'
    const r = profile.rank
    const card = byId('acct-card')
    if (card) {
      card.innerHTML = `
        <div class="ar-acct-avatar" style="border-color:${r.color}">${rankCrestSvg(r.id, 30)}</div>
        <div class="ar-acct-info">
          <div class="ar-acct-head">
            <strong>${esc(account.username)}</strong>
            <span class="ar-acct-badge ${verified ? 'is-verified' : 'is-unverified'}">${verified ? 'VERIFIED' : 'EMAIL UNVERIFIED'}</span>
            ${profile.isPremium ? '<span class="ar-acct-badge is-premium">◆ PREMIUM</span>' : ''}
          </div>
          <div class="ar-acct-meta">
            <b style="color:${r.color}">${esc(r.label)}</b> · ${profile.rp} RP · ${profile.wins}W–${profile.losses}L · Member ${esc(joined)}
          </div>
        </div>`
    }
    const nameInput = byId('acct-name')
    if (nameInput && document.activeElement !== nameInput) nameInput.value = account.username || ''
    const clerkBox = byId('clerk-manage')
    if (clerkBox) {
      clerkBox.hidden = false
      const clerkEmail = byId('clerk-email')
      if (clerkEmail) clerkEmail.textContent = account.email || 'Clerk Account'
    }
    const acctPremBtn = byId('acct-prem-btn')
    if (acctPremBtn) {
      const hasPolarSub = Boolean(profile.isPremium && profile.subscription?.hasCustomer)
      acctPremBtn.dataset.arena = hasPolarSub ? 'polar-portal' : 'premium'
      acctPremBtn.textContent = hasPolarSub
        ? 'Manage Subscription'
        : profile.isPremium
          ? '◆ Premium Active'
          : `Upgrade · ${PREMIUM_PRICE_LABEL}`
    }
    return
  }

  guestView.hidden = false
  memberView.hidden = true
  const isLogin = tab === 'login'
  if (titleEl) titleEl.textContent = isLogin ? 'Sign In' : 'Create Account'
  const promptEl = byId('auth-prompt')
  if (promptEl) {
    promptEl.hidden = !prompt
    promptEl.textContent = prompt || ''
  }
  const skipBtn = byId('auth-guest-skip')
  if (skipBtn) skipBtn.hidden = !allowGuestSkip
  const errEl = byId('auth-error')
  if (errEl) {
    errEl.hidden = !error
    errEl.textContent = error || ''
  }
}

export function renderPremiumModal(
  profile,
  account = null,
  { reason = 'browse', premiumSystem = null, billing = null, busy = false, message = '', isError = false } = {}
) {
  const sysEnabled =
    premiumSystem?.enabled !== undefined
      ? Boolean(premiumSystem.enabled)
      : profile?.premiumSystemEnabled !== false
  const limit =
    premiumSystem?.dailyFreeMatchLimit ?? profile?.dailyMatches?.limit ?? DEFAULT_FREE_DAILY_MATCHES
  const priceLabel = billing?.priceLabel || PREMIUM_PRICE_LABEL
  const dm =
    profile?.dailyMatches ||
    computeDailyMatchAllowance({
      isPremium: Boolean(profile?.isPremium),
      isAdmin: Boolean(profile?.isAdmin),
      premiumSystemEnabled: sysEnabled,
      dailyFreeMatchLimit: limit,
      usedToday: 0
    })
  const isPrem = Boolean(profile?.isPremium)
  const sub = profile?.subscription || null
  const titleEl = byId('prem-title')
  const bannerEl = byId('prem-banner')
  const capLi = byId('prem-free-cap')
  const priceTag = byId('prem-price-tag')
  const msgEl = byId('prem-msg')
  const footerEl = byId('prem-footer')

  if (priceTag) priceTag.textContent = priceLabel
  if (capLi) {
    capLi.innerHTML = `Up to <b>${limit} matches / day</b> (resets UTC midnight)`
  }
  if (msgEl) {
    msgEl.hidden = !message
    msgEl.textContent = message || ''
    msgEl.classList.toggle('is-error', Boolean(message && isError))
    msgEl.classList.toggle('is-ok', Boolean(message && !isError))
  }
  if (titleEl) {
    if (reason === 'limit' && !dm.allowed) {
      titleEl.textContent = `Daily Match Limit Reached (${dm.used}/${dm.limit})`
    } else if (isPrem) {
      titleEl.textContent = 'Premium Membership Active'
    } else {
      titleEl.textContent = `Upgrade to Premium · ${priceLabel}`
    }
  }
  if (bannerEl) {
    bannerEl.className =
      'ar-prem-banner' +
      (isPrem ? ' is-active' : !sysEnabled ? ' is-open' : !dm.allowed ? ' is-cap' : '')
    if (!sysEnabled) {
      bannerEl.innerHTML =
        '<strong>Open Access Active</strong><span>Premium restrictions are currently closed — all accounts have unlimited daily matches and open access to Premium perks.</span>'
    } else if (isPrem) {
      const endNote =
        sub?.cancelAtPeriodEnd && sub?.currentPeriodEnd
          ? ` Cancels on ${new Date(sub.currentPeriodEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.`
          : ''
      bannerEl.innerHTML = `<strong>◆ Premium Account Active</strong><span>You have unlimited daily matches (${dm.used} played today) and full access to Premium blades &amp; perks.${endNote}</span>`
    } else if (!dm.allowed) {
      bannerEl.innerHTML = `<strong>${dm.used} / ${dm.limit} Freemium Matches Used Today</strong><span>Your free daily allowance resets in <b>${formatResetCountdown(dm.resetAt)}</b> (UTC midnight). Upgrade to Premium (${esc(priceLabel)}) to play unlimited matches right now.</span>`
    } else {
      bannerEl.innerHTML = `<strong>Freemium Account · ${dm.remaining} of ${dm.limit} Matches Left Today</strong><span>Resets in ${formatResetCountdown(dm.resetAt)} (UTC midnight). Upgrade to Premium (${esc(priceLabel)}) for unlimited matches and exclusive Karambit · Solar Fade.</span>`
    }
  }
  if (footerEl) {
    const signedIn = !!account?.username
    const checkoutReady = billing?.configured !== false
    const hasPortal = Boolean(signedIn && isPrem && (sub?.hasCustomer || billing?.configured))
    const primaryBtn = isPrem
      ? hasPortal
        ? `<button type="button" data-arena="polar-portal" class="ar-btn ar-primary"${busy ? ' disabled' : ''}>${busy ? 'Opening Portal…' : 'Manage Subscription'}</button>`
        : ''
      : !signedIn
        ? `<button type="button" data-arena="premium-signin" class="ar-btn ar-primary">Sign In to Upgrade · ${esc(priceLabel)}</button>`
        : `<button type="button" data-arena="polar-checkout" class="ar-btn ar-primary ar-prem-cta"${busy ? ' disabled' : ''}>${busy ? 'Opening Polar Checkout…' : checkoutReady ? `Upgrade to Premium · ${esc(priceLabel)}` : `Upgrade · ${esc(priceLabel)}`}</button>`
    footerEl.innerHTML = [
      primaryBtn,
      '<button type="button" data-arena="premium-knives" class="ar-btn ar-secondary">Inspect Premium Blade</button>',
      '<button type="button" data-arena="close-premium" class="ar-btn ar-secondary">Close</button>'
    ]
      .filter(Boolean)
      .join('')
  }
}

export function updateCreatorCalculator(views) {
  const calc = calculateCreatorPayout(views)
  const usdEl = byId('creator-calc-usd')
  const noteEl = byId('creator-calc-note')
  const rangeEl = byId('creator-views-range')
  if (rangeEl && Number(rangeEl.value) !== calc.views) {
    rangeEl.value = String(Math.min(1_000_000, Math.max(1000, calc.views)))
  }
  if (usdEl) usdEl.textContent = calc.formattedUsd
  if (noteEl) {
    noteEl.textContent = calc.eligible
      ? `${calc.views.toLocaleString('en-US')} views · Ready for real-money batch cashout`
      : `${calc.views.toLocaleString('en-US')} views · Add ${calc.viewsToMin.toLocaleString('en-US')} more views to reach $10 cashout`
  }
  document.querySelectorAll('[data-creator-views]').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.creatorViews) === calc.views)
  })
}

export function renderCreatorModal(account, data = null) {
  const signedIn = !!account?.username
  const gate = byId('creator-guest-gate')
  const form = byId('creator-form')
  if (gate) gate.hidden = signedIn
  if (form) form.hidden = !signedIn
  const contactInput = byId('creator-contact')
  if (signedIn && contactInput && !contactInput.value && account.email) {
    contactInput.value = account.email
  }
  const summary = data?.summary || { count: 0, totalViews: 0, estimatedUsd: 0, formattedUsd: '$0.00', eligible: false, viewsToMin: 10000 }
  const badge = byId('creator-batch-badge')
  if (badge) {
    badge.textContent = `${summary.count} submitted · ${summary.formattedUsd || `$${Number(summary.estimatedUsd || 0).toFixed(2)}`} est.`
    badge.classList.toggle('is-ready', Boolean(summary.eligible))
  }
  const listEl = byId('creator-list')
  if (!listEl) return
  const rows = data?.submissions || []
  if (!signedIn) {
    listEl.innerHTML = ''
    return
  }
  if (!rows.length) {
    listEl.innerHTML = `<div class="ar-creator-empty">No clips or posts submitted yet. Drop your first link above to start stacking views toward your $10+ real-money payout.</div>`
    return
  }
  const platLabels = Object.fromEntries(CREATOR_PLATFORMS.map((p) => [p.id, p.label]))
  listEl.innerHTML = rows
    .map((r) => {
      const calc = calculateCreatorPayout(r.views)
      const fmtTag = r.format === 'video' ? 'FULL VIDEO' : r.format === 'live' ? 'VIDEO' : 'CLIP'
      const statusCls = r.status === 'paid' ? 'is-paid' : r.status === 'approved' ? 'is-approved' : ''
      return `<div class="ar-creator-row">
        <div class="ar-creator-row-main">
          <div class="ar-creator-row-top">
            <span class="ar-creator-row-plat">${esc(platLabels[r.platform] || r.platform)}</span>
            <span class="ar-creator-row-fmt">${fmtTag}</span>
            <span class="ar-creator-row-status ${statusCls}">${esc(String(r.status || 'pending').toUpperCase())}</span>
          </div>
          <a class="ar-creator-row-url" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.url)}</a>
        </div>
        <div class="ar-creator-row-val">
          <b>${calc.formattedUsd}</b>
          <small>${Number(r.views || 0).toLocaleString('en-US')} views</small>
        </div>
      </div>`
    })
    .join('')
}

let lastSeasonSig = ''

export function updateSeasonCountdown(now = Date.now()) {
  const cd = seasonCountdown(now)
  const dStr = String(cd.days).padStart(2, '0')
  const hStr = String(cd.hours).padStart(2, '0')
  const mStr = String(cd.minutes).padStart(2, '0')
  const pct = Math.max(4, Math.round(cd.progress * 100))
  const sig = `${cd.id}|${cd.phase}|${dStr}|${hStr}|${mStr}|${pct}`
  if (sig === lastSeasonSig) return cd
  lastSeasonSig = sig

  const titleEl = byId('season-title')
  if (titleEl) titleEl.textContent = cd.label.toUpperCase()
  const dateEl = byId('season-date')
  if (dateEl) {
    dateEl.textContent = cd.phase === 'upcoming' ? 'STARTS JAN 1' : cd.shortMonth.toUpperCase()
  }
  const labelEl = byId('season-label')
  if (labelEl) labelEl.textContent = cd.phase === 'upcoming' ? 'Launches in' : 'New season in'
  const subEl = byId('season-sub')
  if (subEl)
    subEl.textContent =
      cd.phase === 'upcoming'
        ? 'Top 10 cash · Month-end results'
        : `Next: ${cd.nextLabel} · Month-end results`
  const dEl = byId('cd-days')
  const hEl = byId('cd-hours')
  const mEl = byId('cd-mins')
  if (dEl) dEl.textContent = dStr
  if (hEl) hEl.textContent = hStr
  if (mEl) mEl.textContent = mStr
  const fillEl = byId('season-fill')
  if (fillEl) fillEl.style.width = `${pct}%`
  const modalCd = byId('modal-season-cd')
  if (modalCd) modalCd.textContent = `${cd.days}d ${hStr}h ${mStr}m`
  return cd
}

function renderPrizeBadge(prize) {
  if (!prize) return ''
  return `<span class="ar-prize-badge is-${prize.tier}" title="${esc(prize.title)}">${esc(prize.label)}</span>`
}

export function renderHubPresence(presence, localProfile, now = Date.now()) {
  updateSeasonCountdown(now)
  const users = Math.max(1, presence?.activeUsers ?? 1)
  const players = presence?.activePlayers ?? 0
  const queued =
    (presence?.inQueue?.competitive ?? 0) + (presence?.inQueue?.friendly ?? 0)
  byId('pulse-text').textContent =
    `${users} online · ${players} playing` + (queued ? ` · ${queued} queued` : '')

  const onlineList = presence?.onlineList?.length
    ? presence.onlineList
    : [
        {
          name: localProfile.name,
          rp: localProfile.rp,
          rank: localProfile.rank,
          status: 'online'
        }
      ]
  const statusLabel = (u) =>
    u.status === 'in-match'
      ? u.mode === 'competitive'
        ? 'In Ranked'
        : 'In Match'
      : u.status === 'queue'
        ? u.mode === 'competitive'
          ? 'Ranked Queue'
          : 'Friendly Queue'
        : 'Online'
  byId('hub-online').innerHTML = onlineList
    .slice(0, 8)
    .map(
      (u) => `
      <div class="ar-list-row">
        <span class="ar-list-who">${rankCrestSvg(u.rank?.id || 'bronze', 15)}<b>${esc(u.name)}</b><em>${u.rp} RP</em></span>
        <span class="ar-online-right">
          ${u.roomCode ? `<button type="button" class="ar-mini-watch" data-watch-room="${esc(u.roomCode)}" title="Watch ${esc(u.name)}'s live match">Watch</button>` : ''}
          <span class="ar-status-tag is-${u.status}">${statusLabel(u)}</span>
        </span>
      </div>`
    )
    .join('')

  const { slots, pinnedSelf } = buildTopTenBoard(presence?.leaderboard || [], localProfile)
  const renderLbRow = (row, pinMe = false) => {
    const podium = row.pos <= 3 ? ` is-top${row.pos}` : ''
    const prizeHtml = renderPrizeBadge(row.prize)
    if (!row.occupied) {
      return `<div class="ar-lb-row is-empty${podium}">
        <i class="ar-pos">#${row.pos}</i>
        <span class="ar-lb-crest"><span class="ar-open-dot" aria-hidden="true"></span></span>
        <span class="ar-lb-name"><b class="ar-open-name">Open slot</b></span>
        <span class="ar-lb-prize">${prizeHtml}</span>
        <span class="ar-lb-score is-empty"><em class="ar-open-tier">—</em><b class="ar-open-rp">RP</b></span>
      </div>`
    }
    const isMe = pinMe || row.isSelf
    const tag = row.rank?.shortLabel || row.rank?.label || 'BRZ'
    const record = `${row.wins}W–${row.losses}L`
    return `<div class="ar-lb-row${podium}${isMe ? ' is-me' : ''}" title="${esc(row.name)} · ${record} · ${row.kd.toFixed(2)} K/D">
      <i class="ar-pos">#${row.pos}</i>
      <span class="ar-lb-crest">${rankCrestSvg(row.rank?.id || 'bronze', 14)}</span>
      <span class="ar-lb-name"><b>${esc(row.name)}${isMe ? ' (You)' : ''}</b><small>${record}</small></span>
      <span class="ar-lb-prize">${prizeHtml}</span>
      <span class="ar-lb-score"><em style="color:${row.rank?.color || '#ffb875'}">${esc(tag)}</em><b>${row.rp}</b></span>
    </div>`
  }

  byId('hub-ranks').innerHTML =
    slots.map((r) => renderLbRow(r)).join('') +
    (pinnedSelf
      ? `<div class="ar-lb-sep"><span>Your standing</span></div>${renderLbRow(pinnedSelf, true)}`
      : '')
}

export function updateLoadoutKnifePreview(previewKnifeId, equippedKnifeId, profile = null) {
  const pid = sanitizeKnife(previewKnifeId || equippedKnifeId)
  const eid = sanitizeUnlockedKnife(equippedKnifeId, profile || {})
  const info = knifeById(pid)
  const rar = knifeRarity(info)
  const st = knifeUnlockState(info, profile || {})
  const isEq = pid === eid && st.unlocked
  const stage = byId('loadout-knife-stage')
  if (stage) stage.style.setProperty('--knife-accent', info.accent || rar.color)
  const rarEl = byId('lk-rarity')
  if (rarEl) {
    rarEl.textContent = info.isDefault ? 'DEFAULT · STANDARD' : rar.label
    rarEl.style.color = rar.color
  }
  const nameEl = byId('lk-name')
  if (nameEl) nameEl.textContent = info.name
  const designEl = byId('lk-design')
  if (designEl) designEl.textContent = `${info.design} · ${info.skin}`
  const pillEl = byId('lk-pill')
  if (pillEl) {
    pillEl.textContent = isEq
      ? 'EQUIPPED'
      : st.unlocked
        ? 'CLICK TO EQUIP'
        : `LOCKED · ${st.badge}`
    pillEl.className = `ar-inspect-pill ${
      isEq ? 'is-equipped' : st.unlocked ? 'is-compare' : 'is-locked'
    }`
  }
  const tagEl = byId('lk-tagline')
  if (tagEl) {
    tagEl.textContent = st.unlocked ? info.tagline : `Locked · ${st.requirement}`
  }
  const grid = byId('knife-grid')
  if (grid) {
    for (const btn of grid.querySelectorAll('[data-equip^="knife:"]')) {
      const bid = btn.dataset.equip.slice(6)
      btn.classList.toggle('is-previewing', bid === pid)
    }
  }
}

export function renderRewardsModal(profile, presence = null, now = Date.now(), previewKnifeId = null) {
  const peak = profile.peakRp
  byId('tier-ladder').innerHTML = RANK_TIERS.map((t) => {
    const reached = peak >= t.minRp
    const current = profile.rank.id === t.id
    const rate = rankScaling(t.minRp)
    return `<div class="ar-tier-chip${reached ? ' is-reached' : ''}${current ? ' is-current' : ''}" style="--tier:${t.color}" title="${t.name} (${t.minRp}+ RP) · ${Math.round(rate.gainScale * 100)}% RP gain / ${Math.round(rate.lossScale * 100)}% loss">
      ${rankCrestSvg(t.id, 20)}
      <b>${t.name}</b>
      <small>${t.minRp}+ RP · ${rate.gainScale.toFixed(2)}×</small>
    </div>`
  }).join('')

  const eqKnife = sanitizeUnlockedKnife(profile?.loadout?.knife, profile)
  const uList = unlockedKnives(profile)
  const headingMeta = byId('knives-heading-meta')
  if (headingMeta) {
    headingMeta.textContent = `(${uList.length}/${KNIVES.length} unlocked · Games, Rank, Premium & Admin Special · Key Q)`
  }
  const knifeGrid = byId('knife-grid')
  if (knifeGrid) {
    knifeGrid.innerHTML = KNIVES.map((k) => {
      const rar = knifeRarity(k)
      const st = knifeUnlockState(k, profile)
      const isEq = eqKnife === k.id && st.unlocked
      const grad = `linear-gradient(90deg, ${k.swatch.join(', ')})`
      const showProg = !st.unlocked && ['games', 'wins', 'kills', 'rank'].includes(st.type)
      return `<button type="button" class="ar-knife-item is-rar-${k.rarity}${isEq ? ' is-equipped' : ''}${st.unlocked ? '' : ' is-locked'}" data-equip="knife:${k.id}" data-preview-knife="${k.id}" style="--knife-accent:${k.accent};--rar-color:${rar.color}">
        <div class="ar-knife-item-top">
          <span class="ar-knife-rar">${k.isDefault ? 'DEFAULT' : rar.label}</span>
          <em>${isEq ? 'EQUIPPED' : st.unlocked ? 'UNLOCKED' : `LOCKED · ${esc(st.shortReq)}`}</em>
        </div>
        <div class="ar-knife-thumb-wrap">
          <canvas class="ar-knife-thumb" data-knife-thumb="${k.id}" width="320" height="120" aria-hidden="true"></canvas>
        </div>
        <div class="ar-knife-swatch-bar" style="background:${grad}"></div>
        <div class="ar-knife-item-foot">
          <b>${esc(k.name)}</b>
          <small>${st.unlocked ? `${esc(k.design)} · ${esc(k.skin)}` : esc(st.requirement)}</small>
          ${showProg ? `<span class="ar-knife-prog"><i style="width:${Math.round(st.progress * 100)}%"></i></span>` : ''}
        </div>
      </button>`
    }).join('')
  }
  updateLoadoutKnifePreview(previewKnifeId || eqKnife, eqKnife, profile)

  const seasonBox = byId('season-rewards-box')
  if (seasonBox) {
    const cd = seasonCountdown(now)
    const { slots, pinnedSelf } = buildTopTenBoard(presence?.leaderboard || [], profile)
    const mySlot = slots.find((s) => s.occupied && s.isSelf) || pinnedSelf
    const myPos = mySlot?.pos ?? null
    const projectedPrize = myPos ? seasonPrizeForRank(myPos) : null
    const seasonResults = Array.isArray(profile.seasonResults) ? profile.seasonResults : []
    const lastSeason = presence?.lastSeason || null

    const prizeSummaryHtml = `
      <div class="ar-sprize-grid">
        <div class="ar-sprize-card is-gold"><span>1ST PLACE</span><b>$500</b><small>Cash prize</small></div>
        <div class="ar-sprize-card is-silver"><span>2ND PLACE</span><b>$300</b><small>Cash prize</small></div>
        <div class="ar-sprize-card is-bronze"><span>3RD PLACE</span><b>$200</b><small>Cash prize</small></div>
        <div class="ar-sprize-card is-cash"><span>4TH – 10TH</span><b>$50</b><small>Cash prize each</small></div>
      </div>`

    const myStandingHtml = `
      <div class="ar-smeta-bar">
        <div>
          <strong>${esc(cd.label)} · ${esc(cd.monthLabel)}</strong>
          <small>${esc(cd.payoutNote)}</small>
        </div>
        <div class="ar-smeta-right">
          <span>${esc(cd.countdownLabel)}</span>
          <b id="ar-modal-season-cd">${cd.days}d ${String(cd.hours).padStart(2, '0')}h ${String(cd.minutes).padStart(2, '0')}m</b>
        </div>
      </div>
      <div class="ar-sstatus-row">
        <span>Current standing: <b>${myPos ? '#' + myPos : 'Unranked'}</b> (${profile.rp} RP)</span>
        <span>${projectedPrize ? `Projected reward: <b class="is-cash-hi">${esc(projectedPrize.label)} cash prize</b>` : 'Climb into Top 10 for monthly cash rewards'}</span>
      </div>`

    const resultsHtml = seasonResults.length
      ? `<div class="ar-sresults-list">${seasonResults
          .map(
            (r) => `<div class="ar-sresult-row">
              <span><b>${esc(r.seasonLabel || r.seasonId)}</b> <small>${esc(r.monthLabel || '')}</small></span>
              <span>#${r.finalPos} · ${r.finalRp} RP · ${r.wins}W–${r.losses}L</span>
              <strong class="${r.prizeUsd > 0 ? 'is-cash-hi' : ''}">${esc(r.rewardLabel)}</strong>
            </div>`
          )
          .join('')}</div>`
      : `<p class="ar-sresult-note">Everyone receives their final monthly placement, stats, and Top 10 cash rewards automatically at the end of each month.</p>`

    const lastTopHtml = lastSeason?.standings?.length
      ? `<div class="ar-last-season">
          <div class="ar-last-season-head"><b>${esc(lastSeason.label)} Final Top 10</b><small>${esc(lastSeason.monthLabel)}</small></div>
          <div class="ar-last-season-grid">${lastSeason.standings
            .slice(0, 10)
            .map((s) => {
              const prize = s.prize || seasonPrizeForRank(s.pos)
              return `<div class="ar-last-row${s.occupied ? '' : ' is-empty'}">
                <i>#${s.pos}</i>
                <b>${esc(s.occupied ? s.name : 'Open slot')}</b>
                ${renderPrizeBadge(prize)}
                <span>${s.occupied ? s.rp + ' RP' : '—'}</span>
              </div>`
            })
            .join('')}</div>
        </div>`
      : ''

    seasonBox.innerHTML = myStandingHtml + prizeSummaryHtml + resultsHtml + lastTopHtml
  }

  byId('finish-grid').innerHTML = FINISHES.map((f) => {
    const unlocked = peak >= f.minRp
    const equippedItem = profile.loadout.finish === f.id
    const tier = RANK_TIERS.find((t) => t.id === f.tier)
    return `<button type="button" class="ar-reward-item${unlocked ? '' : ' is-locked'}${equippedItem ? ' is-equipped' : ''}" data-equip="finish:${f.id}" ${unlocked ? '' : 'disabled'}>
      <span class="ar-swatch" style="background:linear-gradient(135deg, ${f.swatch[0]} 50%, ${f.swatch[1]} 50%)"></span>
      <span><b>${esc(f.name)}</b><small>${unlocked ? (equippedItem ? 'Equipped' : 'Unlocked') : `Reach ${tier.name} (${f.minRp} RP)`}</small></span>
    </button>`
  }).join('')

  byId('reticle-grid').innerHTML = RETICLES.map((r) => {
    const unlocked = peak >= r.minRp
    const equippedItem = profile.loadout.reticle === r.id
    const tier = RANK_TIERS.find((t) => t.id === r.tier)
    return `<button type="button" class="ar-reward-item${unlocked ? '' : ' is-locked'}${equippedItem ? ' is-equipped' : ''}" data-equip="reticle:${r.id}" ${unlocked ? '' : 'disabled'}>
      <span class="ar-ret-preview ar-ret-${r.id}"><i></i><b></b></span>
      <span><b>${esc(r.name)}</b><small>${unlocked ? (equippedItem ? 'Equipped' : 'Unlocked') : `Reach ${tier.name} (${r.minRp} RP)`}</small></span>
    </button>`
  }).join('')

  byId('title-grid').innerHTML = TITLES.map((t) => {
    const unlocked = peak >= t.minRp
    const equippedItem = profile.loadout.title === t.id
    const tier = RANK_TIERS.find((tierObj) => tierObj.id === t.tier)
    return `<button type="button" class="ar-reward-item${unlocked ? '' : ' is-locked'}${equippedItem ? ' is-equipped' : ''}" data-equip="title:${t.id}" ${unlocked ? '' : 'disabled'}>
      ${rankCrestSvg(t.tier, 18)}
      <span><b>${esc(t.name)}</b><small>${unlocked ? (equippedItem ? 'Equipped' : 'Unlocked') : `Reach ${tier.name} (${t.minRp} RP)`}</small></span>
    </button>`
  }).join('')

  const history = profile.history || []
  byId('history-list').innerHTML = history.length
    ? history
        .slice(0, 6)
        .map((h) => {
          const sign = h.delta >= 0 ? '+' : ''
          const cls = h.delta >= 0 ? 'is-pos' : 'is-neg'
          const outcome = h.won === 1 ? 'WIN' : h.won === 2 ? 'DRAW' : 'LOSS'
          const oppRank = rankForRp(h.oppRp)
          return `<div class="ar-history-row">
            <span class="ar-hist-outcome is-${outcome.toLowerCase()}">${outcome}</span>
            <span><b>${esc(h.score)}</b> · ${h.frags}K/${h.deaths}D vs <em style="color:${oppRank.color}">${esc(oppRank.label)}</em></span>
            <strong class="${cls}">${sign}${h.delta} RP</strong>
          </div>`
        })
        .join('')
    : '<p class="ar-empty-note">Complete a Competitive match to earn Rank Points and unlock weapon finishes, reticles, and titles.</p>'
}

function renderSettlementCard(settlement) {
  const el = byId('settlement')
  if (!settlement) {
    el.hidden = true
    return
  }
  el.hidden = false
  const sign = (n) => (n > 0 ? '+' + n : String(n))
  const oppRank = rankForRp(settlement.opponentAvgRp)
  const totalCls = settlement.delta >= 0 ? 'is-pos' : 'is-neg'
  const banner = settlement.promoted
    ? `<span class="ar-promo-tag is-up">RANK UP · ${esc(settlement.afterRank.label)}</span>`
    : settlement.demoted
      ? `<span class="ar-promo-tag is-down">DEMOTED · ${esc(settlement.afterRank.label)}</span>`
      : ''
  const unlocksHtml = settlement.newUnlocks?.length
    ? `<div class="ar-unlock-banner">
        <strong>Unlocked rewards!</strong>
        ${settlement.newUnlocks.map((u) => `<span>${esc(u.label)}: <b>${esc(u.name)}</b></span>`).join('')}
      </div>`
    : ''

  el.innerHTML = `
    <div class="ar-settle-head">
      <div class="ar-settle-rank">
        ${rankCrestSvg(settlement.afterRank.id, 34)}
        <div>
          <strong style="color:${settlement.afterRank.color}">${esc(settlement.afterRank.label)}</strong>
          <small>${settlement.beforeRp} → ${settlement.afterRp} RP</small>
        </div>
      </div>
      <div class="ar-settle-delta ${totalCls}">${sign(settlement.delta)} RP</div>
    </div>
    ${banner}
    <div class="ar-settle-rows">
      <div><span>Match outcome (vs ${esc(oppRank.label)} · ${settlement.opponentAvgRp} RP)</span><b>${sign(settlement.breakdown.baseDelta)} RP</b></div>
      <div><span>K/D performance (${settlement.frags} K / ${settlement.deaths} D · ${settlement.kd.toFixed(2)} KD)</span><b>${sign(settlement.breakdown.kdDelta)} RP</b></div>
      <div><span>Opponent rank factor</span><b>${sign(settlement.breakdown.opponentDelta)} RP</b></div>
      <div><span>Round score margin (${settlement.myScore}–${settlement.oppScore})</span><b>${sign(settlement.breakdown.roundDelta)} RP</b></div>
      ${
        Number.isFinite(settlement.breakdown?.gainScale)
          ? `<div><span>Rank tier scaling (${esc(settlement.beforeRank?.label || 'Ranked')})</span><b>${Math.round(settlement.breakdown.gainScale * 100)}% gain · ${Math.round((settlement.breakdown.lossScale ?? 1) * 100)}% loss</b></div>`
          : ''
      }
    </div>
    ${unlocksHtml}`
}

export function renderRoster(el, s, id, stats = false, setup = false) {
  const allowSetup = setup && s.mode !== 'competitive'
  el.replaceChildren(
    ...displaySides(s).map(({ team, label, score }) => {
      const col = document.createElement('div'),
        h = document.createElement('h3')
      h.style.color = colors[team]
      h.textContent = label + (stats ? '  ·  ' + score : '')
      col.append(h)
      const fighters = s.players.filter((p) => p.team === team)
      if (!fighters.length) {
        const empty = document.createElement('span')
        empty.className = 'ar-empty'
        empty.textContent = 'Open slot'
        col.append(empty)
      }
      for (const p of fighters) {
        const row = document.createElement('div')
        const rank = rankForRp(p.rp)
        const title = titleById(p.title)
        const kd = (p.frags / Math.max(1, p.deaths)).toFixed(2)
        const who = document.createElement('div')
        who.className = 'ar-roster-who'
        const metaBits = [
          `<span style="color:${rank.color}">${esc(rank.shortLabel)} · ${p.rp ?? 1000} RP</span>`
        ]
        // Never reveal bot status in competitive matches; show titles identically to players.
        if (p.bot && s.mode !== 'competitive') metaBits.push(esc(levelName(p.bot) + ' bot'))
        else if (p.title && p.title !== 'contender') metaBits.push(esc(title.name))
        who.innerHTML = `${rankCrestSvg(rank.id, 15)}<span><b>${esc(p.name)}${p.id === id ? ' (you)' : ''}</b><small>${metaBits.join(' · ')}</small></span>`
        const status = document.createElement('span')
        status.className = 'ar-roster-stat'
        status.textContent = stats ? `${p.frags}K / ${p.deaths}D (${kd})` : 'Ready'
        row.append(who, status)
        if (allowSetup && p.bot && s.hostId === id)
          row.append(squadButton('×', 'removeBot', p.id, 'Remove ' + p.name))
        col.append(row)
      }
      if (allowSetup && fighters.length < capacity / 2) {
        const controls = document.createElement('footer')
        if (s.hostId === id)
          controls.append(squadButton('+ Bot', 'addBot', team, 'Add bot to ' + label))
        if (!fighters.some((p) => p.id === id))
          controls.append(squadButton('Join side', 'team', team, 'Join ' + label))
        col.append(controls)
      }
      return col
    })
  )
}

export function hud(s, me, now, spec, practice, reticleId = 'cross', heldNade = null) {
  const teams = arenaMap(s.map).teams,
    landing = s.map === 'breakwater',
    heliMap = s.map === 'blacktop',
    alpineMap = s.map === 'alpine',
    bwMap = s.map === 'blackwater',
    objMap = alpineMap || bwMap,
    maxHp = s.rules?.maxHp || 100
  const specSnap = spec && typeof spec === 'object' && 'active' in spec
    ? spec
    : !me?.hp
      ? { active: true, external: !me, mode: !me ? 'free' : 'first', target: spec || null, deadHold: null, candidates: spec ? [spec] : [] }
      : { active: false, external: false, mode: 'first', target: null, deadHold: null, candidates: [] }
  const specActive = !!specSnap.active
  const isExternal = !!(specSnap.external || !me)
  const isFreeCam = !!(specActive && isExternal && specSnap.mode === 'free')
  const watch = specActive ? (isFreeCam ? null : specSnap.target) : me
  const viewPlayer = watch || me || null
  const rank = viewPlayer ? rankForRp(viewPlayer.rp) : null
  const hudRoot = byId('hud')
  hudRoot.classList.toggle('is-spectating', specActive)
  hudRoot.classList.toggle('is-spec-empty', !!(specActive && !watch))
  hudRoot.classList.toggle('is-spec-free', isFreeCam)

  byId('swim-hint').hidden = !(me?.hp && me.swimming && canWalk(s))
  const boat = landing ? boatState(s, now) : null
  const heli = heliMap ? s.heli : null
  const bomb = heliMap || objMap ? s.bomb : null
  const atk = viewPlayer
    ? heliMap
      ? isAttacker(s, viewPlayer)
      : alpineMap
        ? isAlpineAttacker(s, viewPlayer)
        : bwMap
          ? isBlackwaterAttacker(s, viewPlayer)
          : landing
            ? isBreakwaterRaider(s, viewPlayer)
            : viewPlayer.team === (s.attackTeam ?? 0)
    : false
  const meRaider = !!(me && landing && isBreakwaterRaider(s, me))
  const zonePos = isFreeCam && specSnap.freePos ? specSnap.freePos : viewPlayer
  const zoneInfo = alpineMap && zonePos
    ? alpineZoneAt(zonePos.x, zonePos.y || 0, zonePos.z)
    : bwMap && zonePos
      ? blackwaterZoneAt(zonePos.x, zonePos.y || 0, zonePos.z)
      : null
  const zoneEl = byId('zone-label')
  if (zoneEl) {
    if (isFreeCam) {
      zoneEl.textContent = zoneInfo
        ? `FREE CAM · ${zoneInfo.zone.toUpperCase()} · ${zoneInfo.level}`
        : `FREE CAM · ${arenaMap(s.map).name.toUpperCase()}`
    } else {
      zoneEl.textContent =
        alpineMap && zoneInfo
          ? viewPlayer?.inCableCar
            ? 'CABLE CAR · TRANSIT'
            : `${zoneInfo.zone.toUpperCase()} · ${zoneInfo.level}`
          : bwMap && zoneInfo
            ? viewPlayer?.inApc
              ? 'ARMORED CONVOY · INBOUND'
              : `${zoneInfo.zone.toUpperCase()} · ${zoneInfo.level}`
            : arenaMap(s.map).name
    }
  }

  // Vehicle HUD (Boat on Breakwater / Helicopter on Blacktop — follows spectated player too!)
  const boatHud = byId('boat-hud')
  const showBoat = !!(
    landing &&
    boat &&
    watch?.hp &&
    (watch.riding || watch.driving || (isBreakwaterRaider(s, watch) && boat.sinking))
  )
  const showHeli = !!(heliMap && heli && watch?.hp && (watch.inHeli || atk || heli.destroyed))
  boatHud.hidden = !(showBoat || showHeli)
  if (showBoat) {
    const pct = Math.max(0, Math.min(100, Math.round(((boat.hp ?? BOAT_MAX_HP) / (boat.maxHp || BOAT_MAX_HP)) * 100)))
    byId('vehicle-label').textContent = 'BOAT HULL'
    byId('boat-hp').textContent = boat.sinking ? 'SINKING' : `${boat.hp} HP`
    const bar = byId('boat-hp-bar')
    bar.style.width = pct + '%'
    bar.classList.toggle('is-warn', pct <= 50 && pct > 25)
    bar.classList.toggle('is-crit', pct <= 25 || boat.sinking)
  } else if (showHeli) {
    const pct = Math.max(0, Math.min(100, Math.round(((heli.hp ?? HELI_MAX_HP) / (heli.maxHp || HELI_MAX_HP)) * 100)))
    byId('vehicle-label').textContent = heli.extracted
      ? 'HELICOPTER · EXTRACTED'
      : `HELICOPTER · ALT ${Math.round(heli.y || 0)}M`
    byId('boat-hp').textContent = heli.destroyed ? 'DOWN' : heli.extracted ? 'SAFE' : `${heli.hp} HP`
    const bar = byId('boat-hp-bar')
    bar.style.width = pct + '%'
    bar.classList.toggle('is-warn', pct <= 50 && pct > 25)
    bar.classList.toggle('is-crit', pct <= 25 || heli.destroyed)
  }

  // Bomb Objective HUD (Blacktop, Alpine Outpost & Blackwater Dam — shows watched player's plant/defuse too!)
  const bombHud = byId('bomb-hud')
  const bombAction = byId('bomb-action')
  const plantMs = alpineMap ? ALPINE_BOMB_PLANT_MS : bwMap ? BLACKWATER_BOMB_PLANT_MS : BOMB_PLANT_MS
  const defuseMs = alpineMap ? ALPINE_BOMB_DEFUSE_MS : bwMap ? BLACKWATER_BOMB_DEFUSE_MS : BOMB_DEFUSE_MS
  const plantingWatch = !!(bomb && watch && bomb.state === 'carried' && bomb.planterId === watch.id && bomb.plantProgress > 0)
  const defusingWatch = !!(bomb && watch && bomb.state === 'planted' && bomb.defuserId === watch.id && bomb.defuseProgress > 0)
  const bombDefused = !!(bomb && bomb.state === 'defused')
  const showBombHud = !!(
    (heliMap || objMap) &&
    bomb &&
    (bomb.state === 'planted' || bombDefused || plantingWatch || defusingWatch)
  )
  bombHud.hidden = !showBombHud
  if (showBombHud) {
    const bar = byId('bomb-bar')
    bombHud.classList.remove('is-crit', 'is-defuse', 'is-safe')
    if (bombDefused) {
      byId('bomb-label').textContent = 'C4 DISARMED · CHARGE SAFE'
      byId('bomb-timer').textContent = 'SAFE'
      byId('bomb-sub').textContent = 'Defenders neutralized the objective charge'
      bar.style.width = '100%'
      bar.className = 'is-safe'
      bombHud.classList.add('is-safe')
    } else if (plantingWatch) {
      const remSec = Math.max(0, ((1 - (bomb.plantProgress || 0)) * plantMs) / 1000)
      byId('bomb-label').textContent = specActive ? `${watch.name.toUpperCase()} PLANTING C4…` : 'PLANTING C4…'
      byId('bomb-timer').textContent = remSec.toFixed(1) + 's'
      byId('bomb-sub').textContent = specActive ? 'Arming objective charge' : 'Hold E · Entering arming sequence'
      bar.style.width = `${Math.round(bomb.plantProgress * 100)}%`
      bar.className = 'is-plant'
    } else if (defusingWatch) {
      const remSec = Math.max(0, ((1 - (bomb.defuseProgress || 0)) * defuseMs) / 1000)
      const fuseLeft = Math.max(0, ((bomb.detonateAt || now) - now) / 1000)
      byId('bomb-label').textContent = specActive ? `${watch.name.toUpperCase()} DEFUSING C4…` : 'DEFUSING C4…'
      byId('bomb-timer').textContent = `${remSec.toFixed(1)}s`
      byId('bomb-sub').textContent = `FUSE ${fuseLeft.toFixed(1)}s · ${remSec > fuseLeft + 0.12 ? 'CRITICAL — LOW FUSE TIME!' : 'Hold E · Bypassing detonator'}`
      bar.style.width = `${Math.round(bomb.defuseProgress * 100)}%`
      bar.className = 'is-defuse'
      bombHud.classList.add('is-defuse')
    } else if (bomb.state === 'planted') {
      const left = Math.max(0, (bomb.detonateAt - now) / 1000)
      const pct = Math.max(0, Math.min(100, (left / 35) * 100))
      const objSite = alpineMap
        ? alpine.sites.find((st) => st.id === bomb.siteId)
        : bwMap
          ? blackwater.sites.find((st) => st.id === bomb.siteId)
          : null
      const siteLvl = alpineMap
        ? objSite?.id === 'A' ? 'L2' : 'L1'
        : objSite?.id === 'A' ? 'L1' : 'L2'
      byId('bomb-label').textContent = objMap
        ? `SITE ${bomb.siteId || 'A'} · ${(objSite?.name || 'FACILITY').toUpperCase()} · C4 ARMED`
        : 'REACTOR CORE · C4 ARMED'
      byId('bomb-timer').textContent = left.toFixed(1) + 's'
      byId('bomb-sub').textContent = objMap
        ? atk
          ? 'HOLD THE SITE UNTIL DETONATION!'
          : `RUSH SITE ${bomb.siteId || 'A'} (${siteLvl}) & HOLD E TO DEFUSE C4!`
        : heli?.extracted
          ? 'SQUAD EXTRACTED · DEFENDERS MUST DEFUSE!'
          : atk
            ? 'BOARD HELICOPTER & FLY OUTSIDE THE COMPOUND PERIMETER!'
            : 'RUSH REACTOR CORE & HOLD E TO DEFUSE C4!'
      bar.style.width = `${pct}%`
      bar.className = left < 8 ? 'is-crit' : 'is-armed'
      if (left < 8) bombHud.classList.add('is-crit')
    }
  }

  // Centered Tactical Plant/Defuse Radial Progress & Keypad/Bypass Readout
  if (bombAction) {
    const showAction = !!(
      (heliMap || objMap) &&
      (plantingWatch || defusingWatch) &&
      (!specActive || specSnap.mode === 'first')
    )
    bombAction.hidden = !showAction
    if (showAction) {
      const prog = Math.max(0, Math.min(1, plantingWatch ? bomb.plantProgress : bomb.defuseProgress))
      const remSec = Math.max(0, ((1 - prog) * (plantingWatch ? plantMs : defuseMs)) / 1000)
      const arc = byId('ba-arc')
      const circum = 163.36
      if (arc) arc.style.strokeDashoffset = (circum * (1 - prog)).toFixed(2)
      byId('ba-sec').textContent = remSec.toFixed(1) + 's'
      bombAction.classList.toggle('is-plant', plantingWatch)
      bombAction.classList.toggle('is-defuse', defusingWatch)

      if (plantingWatch) {
        const entered = prog < 0.12 ? 0 : prog >= 0.78 ? BOMB_CODE_DIGITS.length : Math.min(BOMB_CODE_DIGITS.length, Math.floor(((prog - 0.12) / 0.66) * BOMB_CODE_DIGITS.length) + 1)
        const titleTxt = specActive ? `${watch.name.toUpperCase()} · PLANTING` : 'PLANTING C4'
        const titleEl = byId('ba-title')
        if (titleEl.textContent !== titleTxt) titleEl.textContent = titleTxt
        const badge = byId('ba-badge')
        const badgeTxt = prog >= 0.78 ? 'PLACING' : 'ARMING'
        if (badge.textContent !== badgeTxt) badge.textContent = badgeTxt
        if (badge.className !== 'ar-ba-badge is-plant') badge.className = 'ar-ba-badge is-plant'
        const codeEl = byId('ba-code')
        const codeKey = `p:${entered}:${prog >= 0.12 ? 1 : 0}`
        if (codeEl.dataset.key !== codeKey) {
          codeEl.dataset.key = codeKey
          codeEl.innerHTML = BOMB_CODE_DIGITS.map((d, idx) =>
            `<span class="ar-ba-digit${idx < entered ? ' is-lit' : idx === entered && prog >= 0.12 ? ' is-cur' : ''}">${idx < entered ? d : '·'}</span>`
          ).join('')
        }
        const hintTxt = specActive ? 'Arming objective charge' : 'Release E to cancel'
        const hintEl = byId('ba-hint')
        if (hintEl.textContent !== hintTxt) hintEl.textContent = hintTxt
      } else {
        const fuseLeft = Math.max(0, ((bomb.detonateAt || now) - now) / 1000)
        const noTime = remSec > fuseLeft + 0.12
        const titleTxt = specActive ? `${watch.name.toUpperCase()} · DEFUSING` : 'DEFUSING C4'
        const titleEl = byId('ba-title')
        if (titleEl.textContent !== titleTxt) titleEl.textContent = titleTxt
        const badge = byId('ba-badge')
        const badgeTxt = noTime ? 'NO TIME' : 'IN TIME'
        const badgeCls = `ar-ba-badge ${noTime ? 'is-late' : 'is-defuse'}`
        if (badge.textContent !== badgeTxt) badge.textContent = badgeTxt
        if (badge.className !== badgeCls) badge.className = badgeCls
        const stages = ['SYNC', 'W1', 'W2', 'CUT']
        const doneCount = Math.floor(prog * 4)
        const codeEl = byId('ba-code')
        const codeKey = `d:${doneCount}`
        if (codeEl.dataset.key !== codeKey) {
          codeEl.dataset.key = codeKey
          codeEl.innerHTML = stages.map((st, idx) =>
            `<span class="ar-ba-wire${idx < doneCount ? ' is-cut' : idx === doneCount ? ' is-cur' : ''}">${st}</span>`
          ).join('')
        }
        const hintTxt = specActive ? 'Disarming objective charge' : 'Release E to cancel'
        const hintEl = byId('ba-hint')
        if (hintEl.textContent !== hintTxt) hintEl.textContent = hintTxt
      }
    }
  }

  // Context action prompt + mobile touch controls
  const canDriveBoat = !!(landing && canWalk(s) && me?.hp && (me.driving || nearHelm(me, s, now)))
  const showHelmHint = !!(
    landing &&
    canWalk(s) &&
    me?.hp &&
    meRaider &&
    me.riding &&
    boat &&
    !boat.sinking &&
    !boat.driver &&
    !canDriveBoat
  )
  const siteHere =
    me && canWalk(s) && heliMap
      ? nearBombSite(me, s)
      : me && canWalk(s) && alpineMap
        ? nearAlpineBombSite(me, s)
        : me && canWalk(s) && bwMap
          ? nearBlackwaterBombSite(me, s)
          : null
  const defuseHere =
    me && canWalk(s) && heliMap
      ? nearPlantedBomb(me, s)
      : me && canWalk(s) && alpineMap
        ? nearAlpinePlantedBomb(me, s)
        : me && canWalk(s) && bwMap
          ? nearBlackwaterPlantedBomb(me, s)
          : false
  const meBombBusy = !!(
    bomb &&
    me &&
    ((bomb.state === 'carried' && bomb.planterId === me.id) ||
      (bomb.state === 'planted' && bomb.defuserId === me.id))
  )
  const canHeliToggle = !!(heliMap && canWalk(s) && me?.hp && nearHeli(me, s) && !siteHere && !defuseHere)
  const drivePrompt = byId('drive-prompt')
  const touchDrive = byId('touch-drive')
  const touchUp = byId('touch-up')
  const touchDown = byId('touch-down')
  const touchPlant = byId('touch-plant')
  if (touchUp) touchUp.hidden = !(heliMap && me?.piloting && canWalk(s))
  if (touchDown) touchDown.hidden = !(heliMap && me?.piloting && canWalk(s))
  if (touchPlant) {
    touchPlant.hidden = !(siteHere || defuseHere)
    touchPlant.textContent = defuseHere ? 'Defuse' : 'Plant'
  }
  if (heliMap) {
    const showPrompt = !!(
      canWalk(s) &&
      me?.hp &&
      !meBombBusy &&
      (me.piloting || me.inHeli || siteHere || defuseHere || canHeliToggle)
    )
    drivePrompt.hidden = !showPrompt
    if (showPrompt) {
      drivePrompt.classList.toggle('is-driving', !!(me.piloting || me.inHeli))
      drivePrompt.classList.remove('is-hint')
      if (me.piloting) {
        drivePrompt.textContent = heli?.extracted
          ? 'EXTRACTED! Waiting for bomb detonation…'
          : bomb?.state === 'planted'
            ? 'C4 ARMED! Space Up · WASD Fly past compound perimeter to EXTRACT!'
            : heli?.landed
              ? 'Landed · Press E to exit · Space Up / W to take off'
              : 'W/S Fly · A/D Turn · SPACE Up · SHIFT/C/Q Down · Land anywhere & press E'
      } else if (me.inHeli) {
        drivePrompt.textContent =
          heli?.y <= 2.6 ? 'Press E or Space · Drop onto compound' : 'In Helicopter · Clear to fire from open doors'
      } else if (siteHere) {
        drivePrompt.textContent = `Hold E · Plant C4 at ${siteHere.name}`
      } else if (defuseHere) {
        drivePrompt.textContent = 'Hold E · Defuse C4'
      } else if (canHeliToggle) {
        drivePrompt.textContent = heli?.pilot ? 'Press E · Board Helicopter' : 'Press E · Pilot Helicopter'
      }
    }
    if (touchDrive) {
      touchDrive.hidden = !(canHeliToggle && (!me?.inHeli || (heli && heli.y <= 2.6)))
      touchDrive.textContent = me?.inHeli ? 'Exit' : 'Fly'
      touchDrive.classList.toggle('is-driving', !!me?.inHeli)
    }
  } else if (objMap) {
    const showPrompt = !!(canWalk(s) && me?.hp && !meBombBusy && (siteHere || defuseHere))
    drivePrompt.hidden = !showPrompt
    if (showPrompt) {
      drivePrompt.classList.remove('is-driving', 'is-hint')
      drivePrompt.textContent = siteHere
        ? `Hold E · Plant C4 at Site ${siteHere.id} (${siteHere.name})`
        : 'Hold E · Defuse C4'
    }
    if (touchDrive) touchDrive.hidden = true
  } else {
    drivePrompt.hidden = !(canDriveBoat || showHelmHint)
    if (canDriveBoat) {
      drivePrompt.textContent = me?.driving
        ? boatHeld(s, now)
          ? 'Launching in 1s · Ready at the helm · WASD to steer'
          : 'Driving boat · WASD steer & throttle · Press E or tap to leave'
        : 'Drive the Boat · Press E or Tap'
      drivePrompt.classList.toggle('is-driving', !!me?.driving)
      drivePrompt.classList.remove('is-hint')
    } else if (showHelmHint) {
      drivePrompt.textContent = 'Go to rear helm to Drive the Boat'
      drivePrompt.classList.remove('is-driving')
      drivePrompt.classList.add('is-hint')
    }
    if (touchDrive) {
      touchDrive.hidden = !canDriveBoat
      touchDrive.textContent = me?.driving ? 'Leave' : 'Drive'
      touchDrive.classList.toggle('is-driving', !!me?.driving)
    }
  }
  const seconds = Math.max(0, Math.ceil((s.until - now) / 1000))
  const [leftSide, rightSide] = displaySides(s)
  const leftBox = byId('side-left')
  const rightBox = byId('side-right')
  if (leftBox) {
    leftBox.classList.toggle('ar-ember', leftSide.team === 0)
    leftBox.classList.toggle('ar-tide', leftSide.team === 1)
  }
  if (rightBox) {
    rightBox.classList.toggle('ar-ember', rightSide.team === 0)
    rightBox.classList.toggle('ar-tide', rightSide.team === 1)
  }
  byId('ember-name').textContent = leftSide.label.toUpperCase()
  byId('tide-name').textContent = rightSide.label.toUpperCase()
  byId('ember-score').textContent = leftSide.score
  byId('tide-score').textContent = rightSide.score
  byId('round').textContent =
    (landing && s.phase === 'countdown'
      ? 'DOCKING · '
      : objMap && s.phase === 'countdown'
        ? 'ARRIVAL · '
        : 'ROUND ') +
    String(s.round).padStart(2, '0') +
    (viewPlayer && (heliMap || objMap || landing) ? (atk ? ' · ATK' : ' · DEF') : '')
  byId('mode-tag').textContent = isExternal
    ? 'LIVE WATCH'
    : s.mode === 'competitive'
      ? 'COMPETITIVE'
      : s.rivals
        ? 'RIVALS'
        : practice
          ? 'OFFLINE'
          : 'FRIENDLY'
  byId('time').textContent = canWalk(s)
    ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
    : objMap && s.phase === 'countdown'
      ? `0:0${Math.min(9, seconds)}`
      : '—'
  const activeNade =
    !specActive && viewPlayer && heldNade && GRENADES[heldNade] && (viewPlayer.nades?.[heldNade] || 0) > 0
      ? GRENADES[heldNade]
      : null
  if (viewPlayer) {
    byId('identity').textContent =
      (heliMap || objMap
        ? atk
          ? 'Attackers'
          : 'Defenders'
        : landing
          ? atk
            ? 'Raiders'
            : 'Defenders'
          : teams[viewPlayer.team]) +
      '  /  ' +
      viewPlayer.name +
      '  ·  ' +
      rank.shortLabel +
      (viewPlayer.piloting
        ? '  /  Piloting'
        : viewPlayer.extracted
          ? '  /  Extracted'
          : viewPlayer.driving
            ? '  /  Driving'
            : viewPlayer.swimming
              ? '  /  Swimming'
              : viewPlayer.primaryLost
                ? '  /  Sidearm only'
                : viewPlayer.crouch
                  ? '  /  Crouched'
                  : '')
    byId('hp').textContent = viewPlayer.hp
    byId('hp-bar').style.width = Math.min(100, Math.round((viewPlayer.hp / maxHp) * 100)) + '%'
    hudRoot.style.setProperty('--team', colors[viewPlayer.team])
    const utilBar = byId('utility')
    if (utilBar) {
      const canThrowHud = !!(
        watch?.hp &&
        !watch.piloting &&
        !watch.driving &&
        !watch.swimming &&
        !watch.inApc &&
        !watch.inCableCar
      )
      utilBar.hidden = !canThrowHud
      for (const t of GRENADE_TYPES) {
        const btn = byId('nade-' + t)
        if (!btn) continue
        const qty = viewPlayer.nades?.[t] || 0
        btn.classList.toggle('is-active', !specActive && heldNade === t && qty > 0)
        btn.classList.toggle('is-empty', qty <= 0)
        btn.querySelector('b').textContent = String(qty)
      }
    }
    const activeIdx = equipped(viewPlayer)
    const activeGear = guns[activeIdx]
    const activeKnife = activeGear?.melee ? knifeById(viewPlayer.knife) : null
    byId('weapon').textContent = viewPlayer.piloting
      ? 'Flight controls'
      : viewPlayer.driving
        ? 'Helm controls'
        : viewPlayer.swimming
          ? 'Swimming'
          : activeNade
            ? activeNade.name
            : activeKnife
              ? activeKnife.name
              : activeGear.name
    const glyph = byId('gun-icon')
    const iconKey = activeNade ? 'nade-' + activeNade.id : String(activeIdx)
    if (glyph.dataset.gun !== iconKey) {
      glyph.dataset.gun = iconKey
      glyph.innerHTML = icon(activeNade ? activeNade.icon : activeGear.icon)
    }
    byId('ammo').textContent = activeNade
      ? String(viewPlayer.nades?.[activeNade.id] || 0)
      : activeKnife
        ? 'MELEE'
        : viewPlayer.mags[viewPlayer.gun]
    byId('reserve').textContent = activeNade
      ? 'READY'
      : activeKnife
        ? `${Math.round(KNIFE_STATS.pace * 100)}% SPD`
        : '/ ' + viewPlayer.reserves[viewPlayer.gun]
    byId('load-status').textContent = viewPlayer.piloting
      ? specActive ? 'In flight' : 'WASD · Space/C'
      : viewPlayer.driving
        ? specActive ? 'At the helm' : 'WASD to steer'
        : viewPlayer.swimming
          ? 'Weapons unavailable'
          : activeNade
            ? 'LMB Throw · RMB Lob · 1/2 Gun'
            : activeKnife
              ? 'LMB Slash · RMB Heavy · R Inspect'
              : viewPlayer.reloadAt
                ? 'Reloading…'
                : activeGear.family === 'Sniper' &&
                    viewPlayer.shotWeapon === activeIdx &&
                    now < viewPlayer.shotAt + activeGear.delay
                  ? 'Cycling bolt…'
                  : !viewPlayer.mags[viewPlayer.gun]
                    ? viewPlayer.reserves[viewPlayer.gun]
                      ? 'Reload'
                      : 'Switch weapon'
                    : ''
  } else {
    hudRoot.style.setProperty('--team', '#7ae8ff')
  }
  const bindings = byId('bindings')
  const specCands = specSnap.candidates || []
  const holdingKnifeFoot = !!(me?.hp && equipped(me) === KNIFE_GUN_INDEX && !activeNade)
  const bindMode = specActive
    ? isExternal
      ? isFreeCam
        ? 'watch-free'
        : 'watch-first'
      : specCands.length > 1
        ? 'spec-multi'
        : 'spec-single'
    : me?.piloting
      ? 'heli'
      : me?.driving
        ? 'boat'
        : activeNade
          ? 'nade'
          : holdingKnifeFoot
            ? 'knife'
            : 'foot'
  if (bindings && bindings.dataset.mode !== bindMode) {
    bindings.dataset.mode = bindMode
    bindings.innerHTML =
      bindMode === 'watch-free'
        ? `${control('WASD', 'Fly')}${control('Mouse', 'Look')}${control('Space / C', 'Up / Down')}${control('Shift', 'Boost')}${control('Scroll', 'Speed')}${control('LMB', 'Watch player')}${control('Tab', 'Scoreboard')}`
        : bindMode === 'watch-first'
          ? `${control('LMB / RMB', 'Switch player')}${control('F / Space', 'Free-Cam')}${control('Tab', 'Scoreboard')}`
          : bindMode === 'spec-multi'
            ? `${control('LMB', 'Next teammate')}${control('RMB', 'Previous teammate')}${control('Tab', 'Scoreboard')}`
            : bindMode === 'spec-single'
              ? `${control('Tab', 'Scoreboard')}`
              : bindMode === 'heli'
                ? `${control('W / S', 'Fly')}${control('A / D', 'Turn')}${control('Space', 'Up')}${control('Shift / C / Q', 'Down')}${control('E', 'Exit')}`
                : bindMode === 'boat'
                  ? `${control('W / S', 'Throttle')}${control('A / D', 'Steer')}${control('E / Space', 'Leave helm')}`
                  : bindMode === 'nade'
                    ? `${control('LMB', 'Overhand throw')}${control('RMB', 'Underhand lob')}${control('3 / 4 / 5', 'Switch grenade')}${control('1 / 2', 'Back to gun')}`
                    : bindMode === 'knife'
                      ? `${control('LMB', 'Quick slash')}${control('RMB', 'Heavy stab (150 back)')}${control('R', 'Inspect')}${control('1 / 2 / Q', 'Guns')}`
                      : `${control('WASD', 'Move')}${control('Click', 'Fire')}${control('R', 'Reload')}${control('1 / 2', 'Guns')}${control('Q', 'Knife')}${control('3–5 / G', 'Grenades')}${control('C', 'Crouch')}`
  }

  // Minimal non-interactive spectator banner (zero clickable buttons, pointer-events: none)
  const specBar = byId('spec-bar')
  if (specBar) {
    specBar.hidden = !specActive
    if (specActive) {
      const badgeEl = byId('spec-badge')
      const nameEl = byId('spec-name')
      const subEl = byId('spec-sub')
      const roundWait = isExternal
        ? s.phase === 'result'
          ? 'Next round starting…'
          : `${specCands.length} alive`
        : s.phase === 'result'
          ? 'Next round starting…'
          : 'Back in next round'
      badgeEl.classList.toggle('is-dead', !!(specSnap.deadHold && !watch))
      badgeEl.classList.toggle('is-free', isFreeCam)
      if (isFreeCam) {
        badgeEl.textContent = 'FREE CAM'
        nameEl.textContent = arenaMap(s.map).name
        nameEl.style.color = '#9cf0ff'
        subEl.textContent = `Speed ${Math.round(specSnap.freeSpeed || 15)} m/s · ${roundWait}`
      } else if (specSnap.deadHold && !watch) {
        badgeEl.textContent = 'ELIMINATED'
        nameEl.textContent = specSnap.deadHold.name
        nameEl.style.color = colors[specSnap.deadHold.team] || '#fff4dc'
        subEl.textContent = isExternal ? 'Switching player…' : 'Switching teammate…'
      } else if (watch) {
        const idx = specCands.findIndex((p) => p.id === watch.id)
        const prefix = isExternal ? 'LIVE POV' : 'WATCHING'
        badgeEl.textContent = specCands.length > 1 && idx >= 0 ? `${prefix} ${idx + 1}/${specCands.length}` : prefix
        nameEl.textContent = watch.name
        nameEl.style.color = colors[watch.team] || '#fff4dc'
        subEl.textContent = isExternal
          ? `${watch.hp} HP · ${equipped(watch) === KNIFE_GUN_INDEX ? knifeById(watch.knife).name : guns[equipped(watch)].name}`
          : roundWait
      } else {
        badgeEl.textContent = 'SPECTATING'
        nameEl.textContent = isExternal ? 'Match in progress' : 'Squad eliminated'
        nameEl.style.color = '#f4efe0'
        subEl.textContent = roundWait
      }
    }
  }

  const ret = byId('reticle')
  for (const r of RETICLES) ret.classList.toggle('ar-ret-' + r.id, r.id === reticleId)
  ret.classList.toggle('is-melee', !!(viewPlayer && !activeNade && equipped(viewPlayer) === KNIFE_GUN_INDEX))
  const showReticle = specActive
    ? !!(
        !isFreeCam &&
        watch?.hp &&
        canWalk(s) &&
        deployed(s, watch, now) &&
        !watch.driving &&
        !watch.piloting &&
        !watch.swimming
      )
    : !!(me?.hp && canWalk(s) && deployed(s, me, now) && !me.driving && !me.piloting && !me.swimming)
  ret.hidden = !showReticle
  const announcement = byId('announcer')
  let title = '',
    sub = ''
  const earlyLive =
    landing &&
    s.phase === 'live' &&
    me?.hp &&
    meRaider &&
    me.riding &&
    boat &&
    !boat.sinking &&
    !boat.driver &&
    s.arrival != null &&
    now - s.arrival < 3500
  if (bwMap && s.phase === 'countdown' && me?.hp) {
    const swapBanner = s.round > 1 && (s.round - 1) % blackwater.swapAfter === 0
    const conv = apcConvoyState(s, now)
    title = swapBanner
      ? 'SWITCHING SIDES!'
      : atk
        ? conv.stopped
          ? 'DOORS OPENING'
          : 'ARMORED CONVOY INBOUND'
        : 'DEFEND BLACKWATER DAM'
    sub = atk
      ? conv.stopped
        ? `Ramp deployed · Press W to move out of APC · Live in ${Math.max(1, seconds)}s`
        : `Hydro Station BW-04 · Protected during transit · Live in ${Math.max(1, seconds)}s`
      : `Guard Industrial Hall (Site A · L1) & Operations Building (Site B · L2) · Live in ${Math.max(1, seconds)}s`
  } else if (alpineMap && s.phase === 'countdown' && me?.hp) {
    const swapBanner = s.round > 1 && (s.round - 1) % alpine.swapAfter === 0
    const car = cableCarState(s, now)
    title = swapBanner
      ? 'SWITCHING SIDES!'
      : atk
        ? car.docked
          ? 'DOORS OPENING'
          : 'CABLE CAR INBOUND'
        : 'DEFEND ALPINE OUTPOST'
    sub = atk
      ? `Station K-2840 · 2,840m · Protected during transit · Live in ${Math.max(1, seconds)}s`
      : `Guard Command Center (Site A · L2) & Power Station (Site B · L1) · Live in ${Math.max(1, seconds)}s`
  } else if (heliMap && s.phase === 'countdown' && me?.hp) {
    const swapBanner = s.round > 1 && (s.round - 1) % blacktop.swapAfter === 0
    title = swapBanner
      ? 'SWITCHING SIDES!'
      : atk
        ? 'Fly the Helicopter'
        : 'Defend the Reactor Core'
    sub = atk
      ? 'WASD fly · Space Up · Shift/C/Q Down · Land anywhere, plant C4 & extract'
      : 'Guard the central Substation Reactor Core or detach the C4'
  } else if (me?.hp && landing && meRaider && me.riding && boat?.sinking && canWalk(s)) {
    title = 'Boat sinking!'
    sub = 'Jump clear · Swim to a yellow dock ladder'
  } else if (
    me?.hp &&
    (s.phase === 'countdown' || earlyLive) &&
    (!landing || !meRaider || me.riding)
  ) {
    const swapAfter = arenaMap(s.map).swapAfter || 4
    const swapBanner = s.phase === 'countdown' && s.round > 1 && (s.round - 1) % swapAfter === 0
    if (landing && meRaider) {
      if (!me.driving) {
        if (swapBanner && boatHeld(s, now)) {
          title = 'SWITCHING SIDES!'
          sub = 'You are now Raiders on the boat · Head to the rear helm · Press E to Drive'
        } else if (!boat?.driver) {
          title = 'Drive the Boat'
          sub = boatHeld(s, now)
            ? 'Boat launches in 1s · Head to the rear helm · Press E or tap Drive'
            : nearHelm(me, s, now)
              ? 'Press E or tap Drive · Steer to any pier or shore'
              : 'Head to the rear helm · Press E or tap Drive'
        } else if (s.phase === 'countdown') {
          title = 'Boat inbound'
          sub = 'Teammate at the helm · Weapons live · Jump to disembark'
        }
      }
    } else {
      title = swapBanner
        ? 'SWITCHING SIDES!'
        : landing
          ? deployed(s, me, now)
            ? 'Defend the landing'
            : 'Deploy in ' +
              Math.ceil((s.arrival - harbor.approach + harbor.defenderDelay - now) / 1000)
          : 'Deploy in ' + Math.max(1, seconds)
      sub = landing
        ? swapBanner
          ? 'You are now Defenders · Hold the harbor piers'
          : me.z < -54
            ? 'Roof ladder behind Port Control'
            : 'Move into position'
        : swapBanner
          ? `Spawns swapped · Live in ${Math.max(1, seconds)}s`
          : (s.mode === 'competitive'
              ? 'Competitive Ranked'
              : practice
                ? 'Offline match'
                : teams[me.team]) +
            '  /  Round ' +
            s.round
    }
  } else if (s.phase === 'result') {
    title =
      s.winner < 0
        ? 'No point awarded'
        : heliMap || objMap
          ? s.winner === (s.attackTeam ?? 0)
            ? 'Attackers win'
            : 'Defenders win'
          : landing
            ? s.winner === (s.attackTeam ?? 0)
              ? 'Raiders win'
              : 'Defenders win'
            : teams[s.winner] + ' wins'
    sub = (s.roundReason ? s.roundReason + '  ·  ' : '') + 'Next round in ' + seconds
  }
  announcement.hidden = !title
  announcement.firstElementChild.textContent = sub
  announcement.lastElementChild.textContent = title
  drawPlan(
    byId('radar'),
    s,
    me,
    now,
    specActive ? watch : null,
    isFreeCam && specSnap.freePos ? { pos: specSnap.freePos, yaw: specSnap.freeYaw } : null,
    isExternal
  )
}

function fmtElapsed(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000))
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
}

export function competitiveFillNote(s, now) {
  if (!s || s.mode !== 'competitive' || !s.compFill || !s.compStartedAt || s.phase !== 'lobby')
    return ''
  const elapsed = Math.max(0, now - s.compStartedAt)
  if (elapsed < COMP_NO_BOT_MS) {
    return `Searching for active players… (${fmtElapsed(elapsed)})`
  }
  if (elapsed < COMP_FILL_GAPS_MS) {
    return `Players joining squads… (${fmtElapsed(elapsed)})`
  }
  return 'Squads ready · Starting match…'
}

export function roomHud(s, me, practice, code, localSettlement = null, now = Date.now(), watching = false) {
  const teams = arenaMap(s.map).teams
  const finished = s.phase === 'finished'
  const competitive = s.mode === 'competitive'
  const rivals = !!s.rivals
  const isSpec = !!(watching || !me)
  const winScore = s.rules?.winScore || WIN_SCORE
  byId('room-title').textContent = finished
    ? s.winner >= 0
      ? teamDisplayName(s, s.winner) +
        (s.map === 'drydock' ? ' wins ' : ' win ') +
        s.score[s.winner] +
        '–' +
        s.score[1 - s.winner]
      : 'Match drawn'
    : isSpec
      ? 'Watching match'
      : competitive
        ? 'Competitive match'
        : rivals
          ? 'Rivals match'
          : 'Friendly lobby'
  byId('room-eyebrow').lastElementChild.textContent = isSpec
    ? `Live Spectator · Room ${code || ''}`
    : competitive
      ? 'Competitive · Ranked'
      : rivals
        ? 'Rivals · Unranked vs bots'
        : practice
          ? 'Offline · Group Rules'
          : s.publicCode
            ? 'Friendly · Open room'
            : 'Friendly · Private room'
  byId('room-invite').hidden = isSpec || practice || competitive || rivals
  byId('room-code').textContent = code || ''

  const settlement = !isSpec && competitive && finished ? localSettlement || s.settlement?.[me.id] || null : null
  renderSettlementCard(settlement)

  const host = !isSpec && s.hostId === me.id
  const roomMarketBtn = byId('room')?.querySelector('[data-arena="market"]')
  if (roomMarketBtn) roomMarketBtn.hidden = isSpec
  const lobbyLoadout = byId('lobby-loadout')
  if (lobbyLoadout) lobbyLoadout.hidden = isSpec
  const rulesBox = byId('room-rules')
  if (!isSpec && !competitive && !rivals && !finished && host) {
    rulesBox.hidden = false
    rulesBox.innerHTML =
      '<div class="ar-rules-title">Group rules (unranked)</div><div class="ar-rules-grid">' +
      rulesControlHtml('room', s.rules || { winScore: 5, roundSec: 75, weapons: 'all', maxHp: 100, friendlyFire: false }) +
      '</div>'
  } else if (!competitive && !rivals && s.rules) {
    rulesBox.hidden = false
    rulesBox.innerHTML = `<div class="ar-rules-summary">Group rules: First to ${winScore} · ${s.rules.roundSec}s · ${s.rules.weapons} · ${s.rules.maxHp} HP${s.rules.friendlyFire ? ' · Friendly fire ON' : ''}</div>`
  } else {
    rulesBox.hidden = true
  }

  byId('bot-setup').hidden = isSpec || competitive || rivals || !host
  renderRoster(byId('roster'), s, isSpec ? '' : me.id, finished, !isSpec && !competitive && !rivals)
  const hasOpponent = !isSpec && s.players.some((p) => p.team !== me.team)
  const start = byId('room').querySelector('[data-arena="start"]')
  const nextRanked = byId('next-ranked')
  if (isSpec) {
    start.hidden = true
    nextRanked.hidden = true
  } else if (competitive && finished) {
    start.hidden = true
    nextRanked.hidden = false
  } else if (rivals && finished) {
    start.hidden = false
    start.disabled = false
    start.textContent = 'Play rivals again'
    nextRanked.hidden = true
  } else {
    start.hidden = competitive || !host
    start.disabled = !hasOpponent
    start.textContent = finished ? 'Start rematch' : 'Start match'
    nextRanked.hidden = true
  }
  const fillNote = competitiveFillNote(s, now)
  byId('room-note').textContent = isSpec
    ? finished
      ? 'Match complete. Stay for the rematch or click Leave room.'
      : 'Waiting in lobby. Free-Cam and 1st-Person POV start automatically when the match goes live.'
    : finished && competitive
      ? 'Ranked match settled. Queue again to keep climbing.'
      : rivals
        ? 'Unranked Rivals match against bots — no Rank Points earned or lost.'
        : fillNote
          ? fillNote
          : !host
            ? competitive
              ? 'Waiting for matched players…'
              : 'Ready. Waiting for the host to start.'
            : !hasOpponent
              ? practice
                ? 'Add an opponent to start.'
                : 'Add an opponent or invite a friend to the other team.'
              : 'Everyone is ready.'
  if (!isSpec && !finished && s.map === 'breakwater')
    byId('room-note').textContent +=
      ' Breakwater: First to 5 wins (sides switch after Round 4). ' +
      (isBreakwaterRaider(s, me)
        ? 'Raiders launch after 1 second — head to the rear helm to Drive the Boat to any dock. Weapons are stowed while swimming.'
        : 'Defenders deploy 2.5 seconds after round start. Climb the yellow ladder on the back of the harbor tower or head for the docks.')
  if (!finished && s.map === 'blacktop')
    byId('room-note').textContent +=
      ' Blacktop: First to 5 wins (sides switch after Round 4). Fly with WASD + Space (Up) / Shift, C, or Q (Down), land anywhere open, plant at the Reactor Core, and fly out before detonation.'
  if (!finished && s.map === 'alpine')
    byId('room-note').textContent +=
      ' Alpine Outpost (2,840m): First to 5 wins (sides switch after Round 4). Attackers arrive via twin industrial cable cars. Breach across 3 vertical levels — plant C4 at Command Center (Site A · L2) or Power Station (Site B · L1), or eliminate the opposing squad.'
  if (!finished && s.map === 'blackwater')
    byId('room-note').textContent +=
      ' Blackwater Dam (Hydro Station BW-04): First to 5 wins (sides switch after Round 4). Attackers arrive by armored 6x6 APC convoy through the pine forest. Fight across 2 industrial levels — plant C4 at Industrial Hall (Site A · L1) or Operations Building (Site B · L2), or eliminate the opposing squad.'
}

export function showMapLoading(mapId) {
  const el = byId('loading')
  if (!el) return
  const meta = {
    blackwater: {
      eyebrow: 'HYDRO STATION BW-04 · ARMORED CONVOY · ATTACK & DEFEND',
      title: 'BLACKWATER DAM',
      desc: 'Armored 6x6 convoy arriving through the forested gorge. Fight across Industrial Hall (Site A · L1), Operations Building (Site B · L2), Maintenance Workshop, Central Courtyard & Panoramic Terrace.'
    },
    alpine: {
      eyebrow: 'STATION K-2840 · ELEVATION 2,840M · ATTACK & DEFEND',
      title: 'ALPINE OUTPOST',
      desc: 'Twin industrial cable cars ascending to Cable Station. Control Skybridge (L2), Maintenance Level (B1), Command Center (Site A) & Power Station (Site B).'
    },
    blacktop: {
      eyebrow: 'DESERT AIRBASE · HELICOPTER ASSAULT',
      title: 'BLACKTOP',
      desc: 'Insert by helicopter, plant C4 at the central Reactor Core, and extract past the compound perimeter.'
    },
    breakwater: {
      eyebrow: 'COASTAL HARBOR · AMPHIBIOUS RAID',
      title: 'BREAKWATER',
      desc: 'Storm the piers by assault boat or defend the harbor approaches and watchtower.'
    },
    drydock: {
      eyebrow: 'PORT CALDER · CONTAINER QUAY',
      title: 'DRYDOCK',
      desc: 'Tight tactical lane elimination across stacked freight bays.'
    }
  }[mapId] || {
    eyebrow: 'PORT CALDER ARENA',
    title: arenaMap(mapId).name.toUpperCase(),
    desc: ''
  }
  byId('loading-eyebrow').textContent = meta.eyebrow
  byId('loading-title').textContent = meta.title
  byId('loading-desc').textContent = meta.desc
  renderMapThumbnail(byId('loading-thumb'), mapId)
  el.hidden = false
  el.classList.remove('is-leaving')
  clearTimeout(el._timer)
  el._timer = setTimeout(() => {
    el.classList.add('is-leaving')
    setTimeout(() => {
      el.hidden = true
      el.classList.remove('is-leaving')
    }, 320)
  }, 1100)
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

export function roomList(rooms, filter = '') {
  const host = byId('rooms')
  const countEl = byId('rooms-count')
  const openCount = rooms.filter((r) => r.players < r.capacity).length
  if (countEl) countEl.textContent = `${openCount} OPEN`
  const q = filter.trim().toLowerCase()
  const filtered = q
    ? rooms.filter((r) => {
        const m = arenaMap(r.map)
        return `${r.code} ${m.id} ${m.name} ${r.state}`.toLowerCase().includes(q)
      })
    : rooms
  if (!filtered.length) {
    host.textContent = q
      ? `No open rooms match “${filter.trim()}” — press Go to join by code.`
      : 'No open rooms right now. Click + Create Room or Find Match.'
    return
  }
  const mapTag = {
    blackwater: ['BD', 'is-bd'],
    alpine: ['AL', 'is-al'],
    blacktop: ['BT', 'is-bt'],
    breakwater: ['BW', 'is-bw'],
    drydock: ['DD', 'is-dd']
  }
  host.replaceChildren(
    ...filtered.slice(0, 6).map((room) => {
      const row = document.createElement('div'),
        meta = document.createElement('span'),
        badge = document.createElement('i'),
        code = document.createElement('b'),
        seats = document.createElement('em'),
        acts = document.createElement('span'),
        watch = document.createElement('button'),
        join = document.createElement('button')
      const m = arenaMap(room.map)
      const [abbr, cls] = mapTag[m.id] || ['AR', 'is-dd']
      const isRanked = room.mode === 'competitive'
      const isFull = room.players >= room.capacity
      row.className = 'ar-room-row'
      meta.className = 'ar-room-meta'
      badge.className = 'ar-mtag ' + cls
      badge.textContent = abbr
      code.textContent = room.code
      seats.textContent =
        `${room.players}/${room.capacity}` +
        (room.bots ? ` · ${room.bots}B` : '') +
        (room.state === 'Running' ? ' · LIVE' : '')
      acts.className = 'ar-room-acts'
      watch.type = 'button'
      watch.className = 'ar-mini-watch'
      watch.dataset.watchRoom = room.code
      watch.textContent = 'Watch'
      watch.title = `Watch ${room.code} live with Free-Cam & POV`
      watch.setAttribute('aria-label', `Watch ${room.code} on ${m.name}`)
      join.type = 'button'
      join.className = 'ar-mini-join'
      join.dataset.room = room.code
      join.disabled = isFull || isRanked
      join.textContent = isRanked ? 'Ranked' : isFull ? 'Full' : 'Join'
      join.setAttribute(
        'aria-label',
        `${room.code} · ${m.name} · ${room.state} · ${room.players} of ${room.capacity} players` +
          (isRanked ? ' · Ranked' : isFull ? ' · Full' : ' · Join')
      )
      meta.append(badge, code, seats)
      acts.append(watch, join)
      row.append(meta, acts)
      return row
    })
  )
}
