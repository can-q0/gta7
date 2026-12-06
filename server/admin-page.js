// Standalone zero-dependency Admin Telemetry & Analytics Command Center served at /admin.
// Completely separate from the player UI (0 bytes in the game client bundle).

export function renderAdminHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>Nightshift Telemetry · Admin Analytics</title>
<style>
  :root {
    --bg: #080d12;
    --panel: #0f161f;
    --panel2: #141e29;
    --border: #203042;
    --border2: #2b3f56;
    --text: #e6eef5;
    --muted: #8a9fb5;
    --dim: #5c7188;
    --accent: #38d9c8;
    --amber: #f5b459;
    --red: #f26457;
    --green: #4ade80;
    --purple: #a78bfa;
    --blue: #60a5fa;
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    --sans: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text); font: 14px/1.45 var(--sans); -webkit-font-smoothing: antialiased; }
  a { color: var(--accent); text-decoration: none; }
  button, input, select { font: inherit; color: inherit; }

  .topbar {
    position: sticky; top: 0; z-index: 30;
    display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    padding: 12px 22px; background: rgba(8, 13, 18, 0.94); border-bottom: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand-mark {
    width: 32px; height: 32px; border-radius: 7px; display: grid; place-items: center;
    background: linear-gradient(135deg, #1b3446, #0d1c29); border: 1px solid #38d9c855;
    font: 800 13px var(--mono); color: var(--accent); letter-spacing: 0.04em;
  }
  .brand h1 { margin: 0; font-size: 15px; font-weight: 700; letter-spacing: 0.02em; }
  .brand small { display: block; font-size: 11px; color: var(--muted); }
  .live-pill {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 5px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;
    background: #0d2224; border: 1px solid #266066; color: #9ff7ec;
  }
  .live-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--green); box-shadow: 0 0 8px var(--green); animation: pulse 1.8s infinite; }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }

  .controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .seg { display: inline-flex; background: var(--panel); border: 1px solid var(--border); border-radius: 6px; padding: 2px; }
  .seg button {
    border: 0; background: transparent; color: var(--muted); padding: 5px 10px; border-radius: 4px;
    font-size: 12px; font-weight: 600; cursor: pointer;
  }
  .seg button.active { background: #1c2d3e; color: #fff; }
  .btn {
    padding: 6px 11px; border-radius: 6px; border: 1px solid var(--border2); background: var(--panel);
    color: var(--text); font-size: 12px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
  }
  .btn:hover { background: var(--panel2); border-color: var(--accent); }
  .btn.primary { background: #14363b; border-color: #38d9c877; color: #b5fff6; }

  .tabs {
    display: flex; gap: 4px; padding: 10px 22px 0; border-bottom: 1px solid var(--border);
    background: #0b1118; overflow-x: auto;
  }
  .tab {
    border: 0; background: transparent; color: var(--muted); padding: 9px 14px; font-size: 13px; font-weight: 600;
    cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap;
  }
  .tab:hover { color: var(--text); }
  .tab.active { color: var(--accent); border-bottom-color: var(--accent); }

  main { max-width: 1460px; margin: 0 auto; padding: 18px 22px 48px; }
  .view { display: none; }
  .view.active { display: block; }

  .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 12px; margin-bottom: 18px; }
  .kpi {
    background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 13px 15px;
    display: flex; flex-direction: column; gap: 4px;
  }
  .kpi small { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); font-weight: 600; }
  .kpi strong { font: 700 24px/1.1 var(--mono); color: #fff; }
  .kpi span { font-size: 11.5px; color: var(--dim); }
  .kpi.accent strong { color: var(--accent); }
  .kpi.amber strong { color: var(--amber); }
  .kpi.green strong { color: var(--green); }

  .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-bottom: 16px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-bottom: 16px; }
  @media (max-width: 1060px) { .grid-2, .grid-3 { grid-template-columns: 1fr; } }

  .card {
    background: var(--panel); border: 1px solid var(--border); border-radius: 9px; padding: 16px;
    margin-bottom: 16px;
  }
  .grid-2 .card, .grid-3 .card { margin-bottom: 0; }
  .card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 13px; }
  .card-head h2 { margin: 0; font-size: 13.5px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #d4e3f2; }
  .card-head span { font-size: 11.5px; color: var(--muted); }

  .funnel-row { display: grid; grid-template-columns: 175px 1fr 112px; align-items: center; gap: 12px; margin-bottom: 9px; }
  .funnel-row:last-child { margin-bottom: 0; }
  .funnel-lbl { font-size: 12.5px; font-weight: 600; color: #dce7f2; }
  .funnel-track { height: 24px; background: #0a1017; border: 1px solid #1a2736; border-radius: 5px; overflow: hidden; position: relative; }
  .funnel-bar { height: 100%; background: linear-gradient(90deg, #1b6b76, #38d9c8); transition: width 0.3s ease; display: flex; align-items: center; padding-left: 8px; font: 700 11px var(--mono); color: #041317; white-space: nowrap; }
  .funnel-meta { text-align: right; font: 600 12px var(--mono); color: var(--text); }
  .funnel-meta small { display: block; font-size: 10.5px; color: var(--muted); font-weight: 500; }

  .bar-list { display: flex; flex-direction: column; gap: 8px; }
  .bar-item { display: grid; grid-template-columns: 124px 1fr 64px; align-items: center; gap: 10px; font-size: 12.5px; }
  .bar-bg { height: 10px; background: #0a1017; border-radius: 99px; overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 99px; background: var(--accent); }
  .bar-val { text-align: right; font: 600 12px var(--mono); color: var(--muted); }

  .split-bar { display: flex; height: 8px; border-radius: 99px; overflow: hidden; background: #0a1017; min-width: 78px; }
  .split-atk { background: var(--amber); }
  .split-def { background: var(--accent); }

  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th {
    text-align: left; padding: 8px 10px; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em;
    color: var(--muted); border-bottom: 1px solid var(--border); white-space: nowrap;
  }
  th.sortable { cursor: pointer; user-select: none; }
  th.sortable:hover { color: var(--accent); }
  td { padding: 8px 10px; border-bottom: 1px solid #16212e; vertical-align: middle; white-space: nowrap; }
  tr.clickable { cursor: pointer; }
  tr.clickable:hover td { background: #14202d; }
  .num { font-family: var(--mono); text-align: right; }
  .mono { font-family: var(--mono); }

  .pill {
    display: inline-block; padding: 2px 7px; border-radius: 4px; font: 700 10.5px var(--mono);
    background: #172330; color: #c7d8e8; text-transform: uppercase; letter-spacing: 0.04em;
  }
  .pill.online { background: #103224; color: #6ee7b7; border: 1px solid #22664a; }
  .pill.comp { background: #2c1e10; color: var(--amber); border: 1px solid #6b491c; }
  .pill.friendly { background: #102a30; color: var(--accent); border: 1px solid #1f5c66; }
  .pill.server { background: #1f1938; color: var(--purple); }
  .pill.client { background: #112636; color: var(--blue); }
  .pill.good { background: #103224; color: var(--green); }
  .pill.warn { background: #332510; color: var(--amber); }
  .pill.bad { background: #351516; color: var(--red); }

  .toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
  .input, .select {
    background: #0a1017; border: 1px solid var(--border2); border-radius: 6px; padding: 6px 10px;
    font-size: 12.5px; color: var(--text); outline: none;
  }
  .input:focus, .select:focus { border-color: var(--accent); }
  .input { min-width: 230px; }

  .chart-box { width: 100%; height: 205px; }
  .chart-legend { display: flex; gap: 14px; font-size: 11.5px; color: var(--muted); }
  .chart-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; }

  .empty { text-align: center; padding: 28px 16px; color: var(--dim); font-size: 13px; }

  /* Slide-over Player Inspector Drawer */
  .drawer-backdrop {
    position: fixed; inset: 0; z-index: 50; background: rgba(3, 7, 11, 0.72);
    display: none; justify-content: flex-end;
  }
  .drawer-backdrop.open { display: flex; }
  .drawer {
    width: min(680px, 100vw); height: 100%; overflow-y: auto; background: #0c131c;
    border-left: 1px solid var(--border2); padding: 20px 22px 40px;
    box-shadow: -18px 0 48px rgba(0, 0, 0, 0.65);
  }
  .drawer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 16px; padding-bottom: 14px; border-bottom: 1px solid var(--border); }
  .drawer-head h2 { margin: 0; font-size: 20px; }
  .drawer-head small { display: block; font: 11.5px var(--mono); color: var(--muted); margin-top: 3px; }
  .drawer-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 16px; }
  @media (max-width: 600px) { .drawer-kpis { grid-template-columns: repeat(2, 1fr); } }
  .drawer-kpi { background: var(--panel); border: 1px solid var(--border); border-radius: 6px; padding: 9px 10px; }
  .drawer-kpi small { display: block; font-size: 10px; text-transform: uppercase; color: var(--muted); letter-spacing: 0.07em; }
  .drawer-kpi b { font: 700 16px var(--mono); }

  .auth-wall {
    max-width: 380px; margin: 14vh auto; background: var(--panel); border: 1px solid var(--border2);
    border-radius: 10px; padding: 24px; text-align: center;
  }
  .auth-wall h2 { margin: 0 0 8px; font-size: 17px; }
  .auth-wall p { margin: 0 0 16px; color: var(--muted); font-size: 13px; }
  .auth-wall input { width: 100%; margin-bottom: 10px; }
  .meta-pre { max-width: 340px; overflow: hidden; text-overflow: ellipsis; color: var(--muted); font: 11px var(--mono); }
</style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <div class="brand-mark">NS</div>
      <div>
        <h1>Nightshift Telemetry</h1>
        <small id="gen-at">Admin Analytics · Connecting…</small>
      </div>
      <div class="live-pill" id="live-pill"><i class="live-dot"></i><span>0 online · 0 in match</span></div>
    </div>
    <div class="controls">
      <div class="seg" id="range-seg">
        <button type="button" data-range="24h">24H</button>
        <button type="button" data-range="7d" class="active">7D</button>
        <button type="button" data-range="30d">30D</button>
        <button type="button" data-range="all">ALL</button>
      </div>
      <button type="button" class="btn" id="auto-btn">Auto: 10s</button>
      <button type="button" class="btn primary" id="refresh-btn">Refresh</button>
      <button type="button" class="btn" id="csv-btn">Export CSV</button>
      <button type="button" class="btn" id="json-btn">Export JSON</button>
    </div>
  </header>

  <nav class="tabs" id="tabs">
    <button type="button" class="tab active" data-tab="overview">Overview &amp; Funnels</button>
    <button type="button" class="tab" data-tab="players">Players</button>
    <button type="button" class="tab" data-tab="matches">Matches &amp; Live Rooms</button>
    <button type="button" class="tab" data-tab="perf">Performance &amp; Platform</button>
    <button type="button" class="tab" data-tab="events">Live Event Stream</button>
  </nav>

  <main id="app-main">
    <section id="view-overview" class="view active">
      <div class="kpi-grid" id="kpi-grid"></div>
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2>Core Player Conversion Funnel</h2>
            <span id="funnel-sub">Session → Completed Match</span>
          </div>
          <div id="core-funnel"></div>
        </div>
        <div class="card">
          <div class="card-head">
            <h2>Activity &amp; FPS Trend</h2>
            <div class="chart-legend">
              <span><i style="background:#38d9c8"></i>Sessions</span>
              <span><i style="background:#f5b459"></i>Matches</span>
              <span><i style="background:#a78bfa"></i>Avg FPS</span>
            </div>
          </div>
          <div class="chart-box" id="trend-chart"></div>
        </div>
      </div>

      <div class="grid-3">
        <div class="card">
          <div class="card-head"><h2>Matchmaking Funnel</h2><span>Queue Efficiency</span></div>
          <div id="mm-funnel"></div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Bomb Objective Telemetry</h2><span>Plant / Defuse / Blast</span></div>
          <div id="obj-funnel"></div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Rank Distribution</h2><span id="season-sub">Active Season</span></div>
          <div id="rank-bars" class="bar-list"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Map Balance, Objectives &amp; Performance Matrix</h2><span>All 5 Arena Maps</span></div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Map</th>
                <th class="num">Matches</th>
                <th>Share</th>
                <th class="num">Rounds</th>
                <th>ATK / DEF Win %</th>
                <th class="num">Avg Round</th>
                <th class="num">Plants</th>
                <th class="num">Defuses</th>
                <th class="num">Blasts</th>
                <th class="num">Avg FPS</th>
              </tr>
            </thead>
            <tbody id="map-table"></tbody>
          </table>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-head"><h2>Market Weapon Meta</h2><span id="market-sub">Primary Purchases</span></div>
          <div id="weapon-bars" class="bar-list"></div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Modes &amp; Tactical Utility</h2><span>Play Modes &amp; Grenades</span></div>
          <div id="mode-bars" class="bar-list" style="margin-bottom:14px"></div>
          <div id="nade-bars" class="bar-list"></div>
        </div>
      </div>
    </section>

    <section id="view-players" class="view">
      <div class="card">
        <div class="card-head">
          <h2>Player Directory &amp; Full Telemetry</h2>
          <span id="players-count">Click any player for deep inspector</span>
        </div>
        <div class="toolbar">
          <input id="player-search" class="input" type="search" placeholder="Search callsign, key, country, OS…" />
          <select id="player-rank" class="select">
            <option value="">All Ranks</option>
            <option value="apex">Apex</option>
            <option value="diamond">Diamond</option>
            <option value="platinum">Platinum</option>
            <option value="gold">Gold</option>
            <option value="silver">Silver</option>
            <option value="bronze">Bronze</option>
          </select>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--muted);cursor:pointer;">
            <input id="player-online-only" type="checkbox" /> Online only
          </label>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Status</th>
                <th class="sortable" data-sort="name">Callsign</th>
                <th class="sortable num" data-sort="rp">Rank / RP</th>
                <th class="sortable num" data-sort="peakRp">Peak RP</th>
                <th class="sortable num" data-sort="matches">Matches</th>
                <th class="sortable num" data-sort="winRate">Win %</th>
                <th class="sortable num" data-sort="kd">K/D</th>
                <th class="sortable num" data-sort="frags">Frags</th>
                <th class="sortable num" data-sort="playtimeSec">Playtime</th>
                <th class="sortable num" data-sort="avgFps">Avg FPS</th>
                <th>Device / Geo</th>
                <th class="sortable num" data-sort="lastSeen">Last Seen</th>
              </tr>
            </thead>
            <tbody id="players-tbody"></tbody>
          </table>
        </div>
      </div>
    </section>

    <section id="view-matches" class="view">
      <div class="card">
        <div class="card-head"><h2>Live Active Rooms &amp; Matches</h2><span id="live-rooms-sub">Real-time MatchHub state</span></div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Code</th><th>Map</th><th>Mode</th><th>State</th><th class="num">Humans</th><th class="num">Total</th></tr>
            </thead>
            <tbody id="live-rooms-tbody"></tbody>
          </table>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Recent Completed Matches</h2><span id="matches-sub">Server &amp; Practice log</span></div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th><th>Map</th><th>Mode</th><th>Source</th><th>Score</th>
                <th class="num">Rounds</th><th class="num">Duration</th><th class="num">Humans / Bots</th>
                <th class="num">Frags</th><th class="num">P / D</th><th>Room</th>
              </tr>
            </thead>
            <tbody id="matches-tbody"></tbody>
          </table>
        </div>
      </div>
    </section>

    <section id="view-perf" class="view">
      <div class="grid-2">
        <div class="card">
          <div class="card-head"><h2>Client FPS Distribution</h2><span>Session Average Buckets</span></div>
          <div id="fps-bars" class="bar-list"></div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Graphics Quality &amp; Device Type</h2><span>Client Hardware</span></div>
          <div id="quality-bars" class="bar-list" style="margin-bottom:14px"></div>
          <div id="device-bars" class="bar-list"></div>
        </div>
      </div>
      <div class="grid-3">
        <div class="card">
          <div class="card-head"><h2>Operating Systems</h2><span>Detected OS</span></div>
          <div id="os-bars" class="bar-list"></div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Browsers</h2><span>Engine Mix</span></div>
          <div id="browser-bars" class="bar-list"></div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Countries &amp; Referrers</h2><span>Cloudflare Edge Geo</span></div>
          <div id="country-bars" class="bar-list" style="margin-bottom:14px"></div>
          <div id="ref-bars" class="bar-list"></div>
        </div>
      </div>
    </section>

    <section id="view-events" class="view">
      <div class="card">
        <div class="card-head"><h2>Live Telemetry Event Stream</h2><span id="events-sub">Latest 120 raw events</span></div>
        <div class="toolbar">
          <input id="event-search" class="input" type="search" placeholder="Filter by player, map, metadata…" />
          <select id="event-type" class="select"><option value="">All Event Types</option></select>
          <select id="event-source" class="select">
            <option value="">All Sources</option>
            <option value="client">Client</option>
            <option value="server">Server</option>
          </select>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Time</th><th>Source</th><th>Event</th><th>Player</th><th>Map</th><th>Mode</th><th class="num">Value</th><th>Metadata</th></tr>
            </thead>
            <tbody id="events-tbody"></tbody>
          </table>
        </div>
      </div>
    </section>
  </main>

  <div class="drawer-backdrop" id="drawer-bg">
    <aside class="drawer" id="drawer">
      <div class="drawer-head">
        <div>
          <h2 id="d-name">Player</h2>
          <small id="d-key">—</small>
        </div>
        <button type="button" class="btn" id="drawer-close">Close ✕</button>
      </div>
      <div id="drawer-body"></div>
    </aside>
  </div>

<script>
(() => {
  const qs = new URLSearchParams(location.search)
  let adminToken = qs.get('token') || sessionStorage.getItem('ns_admin_token') || ''
  if (qs.get('token')) sessionStorage.setItem('ns_admin_token', qs.get('token'))

  let state = { range: '7d', tab: 'overview', auto: true, sortKey: 'rp', sortDir: -1, data: null }
  let timer = null

  const $ = (id) => document.getElementById(id)
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const fmtInt = (n) => Number(n || 0).toLocaleString()
  const fmtDur = (sec) => {
    const s = Math.max(0, Math.round(sec || 0))
    if (s < 60) return s + 's'
    const m = Math.floor(s / 60), r = s % 60
    if (m < 60) return m + 'm ' + (r ? r + 's' : '')
    return Math.floor(m / 60) + 'h ' + (m % 60) + 'm'
  }
  const fmtAgo = (ts) => {
    if (!ts) return '—'
    const d = Math.max(0, Math.floor((Date.now() - ts) / 1000))
    if (d < 60) return d + 's ago'
    if (d < 3600) return Math.floor(d / 60) + 'm ago'
    if (d < 86400) return Math.floor(d / 3600) + 'h ago'
    return Math.floor(d / 86400) + 'd ago'
  }
  const fmtTime = (ts) => ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'
  const mapLabel = (m) => ({ drydock: 'Drydock', breakwater: 'Breakwater', blacktop: 'Blacktop', alpine: 'Alpine Outpost', blackwater: 'Blackwater Dam' }[m] || m || '—')

  function apiHeaders() {
    return adminToken ? { 'X-Admin-Token': adminToken } : {}
  }

  async function apiGet(path) {
    const res = await fetch(path, { headers: apiHeaders(), cache: 'no-store' })
    if (res.status === 401) {
      showAuthWall()
      throw new Error('Unauthorized')
    }
    if (!res.ok) throw new Error('HTTP ' + res.status)
    return res.json()
  }

  function showAuthWall() {
    if (timer) clearInterval(timer)
    $('app-main').innerHTML = \`
      <div class="auth-wall">
        <h2>Admin Token Required</h2>
        <p>Enter your Cloudflare ADMIN_TOKEN secret to access Nightshift Telemetry.</p>
        <input id="tok-in" class="input" type="password" placeholder="Admin token" />
        <button id="tok-go" class="btn primary" style="width:100%;justify-content:center">Unlock Dashboard</button>
      </div>\`
    $('tok-go').onclick = () => {
      adminToken = $('tok-in').value.trim()
      sessionStorage.setItem('ns_admin_token', adminToken)
      location.reload()
    }
  }

  function renderBars(el, items, color = '#38d9c8', emptyText = 'No data in window') {
    if (!items || !items.length) { el.innerHTML = '<div class="empty">' + esc(emptyText) + '</div>'; return }
    const max = Math.max(1, ...items.map((x) => x.count || 0))
    el.innerHTML = items.map((x) => {
      const pct = Math.max(2, Math.round(((x.count || 0) / max) * 100))
      const col = x.color || color
      return \`<div class="bar-item">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="\${esc(x.label || x.name)}">\${esc(x.label || x.name)}</span>
        <div class="bar-bg"><div class="bar-fill" style="width:\${pct}%;background:\${col}"></div></div>
        <span class="bar-val">\${fmtInt(x.count)}</span>
      </div>\`
    }).join('')
  }

  function renderTrendChart(series) {
    const box = $('trend-chart')
    if (!series || !series.length) { box.innerHTML = '<div class="empty">No activity yet</div>'; return }
    const w = 620, h = 195, padL = 32, padR = 32, padT = 16, padB = 26
    const innerW = w - padL - padR, innerH = h - padT - padB
    const maxCount = Math.max(4, ...series.map((d) => Math.max(d.sessions, d.matches)))
    const maxFps = Math.max(120, ...series.map((d) => d.avgFps || 0))
    const step = innerW / Math.max(1, series.length)
    const barW = Math.max(4, Math.min(18, step * 0.36))
    let bars = '', labels = '', fpsPts = []
    series.forEach((d, i) => {
      const cx = padL + i * step + step / 2
      const sh = (d.sessions / maxCount) * innerH
      const mh = (d.matches / maxCount) * innerH
      bars += \`<rect x="\${(cx - barW - 1).toFixed(1)}" y="\${(padT + innerH - sh).toFixed(1)}" width="\${barW.toFixed(1)}" height="\${Math.max(1, sh).toFixed(1)}" rx="2" fill="#38d9c8" opacity="0.82"><title>\${esc(d.label)}: \${d.sessions} sessions</title></rect>\`
      bars += \`<rect x="\${(cx + 1).toFixed(1)}" y="\${(padT + innerH - mh).toFixed(1)}" width="\${barW.toFixed(1)}" height="\${Math.max(1, mh).toFixed(1)}" rx="2" fill="#f5b459" opacity="0.9"><title>\${esc(d.label)}: \${d.matches} matches</title></rect>\`
      if (d.avgFps > 0) {
        const fy = padT + innerH - (d.avgFps / maxFps) * innerH
        fpsPts.push(\`\${cx.toFixed(1)},\${fy.toFixed(1)}\`)
      }
      const stride = series.length > 16 ? 4 : series.length > 8 ? 2 : 1
      if (i % stride === 0 || i === series.length - 1) {
        labels += \`<text x="\${cx.toFixed(1)}" y="\${h - 7}" text-anchor="middle" fill="#6f859c" font-size="10" font-family="monospace">\${esc(d.label)}</text>\`
      }
    })
    const grid = [0, 0.5, 1].map((f) => {
      const y = padT + innerH * (1 - f)
      return \`<line x1="\${padL}" y1="\${y.toFixed(1)}" x2="\${w - padR}" y2="\${y.toFixed(1)}" stroke="#1b2938" stroke-dasharray="3,3" /><text x="\${padL - 5}" y="\${(y + 3).toFixed(1)}" text-anchor="end" fill="#5c7188" font-size="9.5" font-family="monospace">\${Math.round(maxCount * f)}</text>\`
    }).join('')
    const fpsLine = fpsPts.length > 1
      ? \`<polyline fill="none" stroke="#a78bfa" stroke-width="2" points="\${fpsPts.join(' ')}" />\`
      : ''
    box.innerHTML = \`<svg viewBox="0 0 \${w} \${h}" width="100%" height="100%">\${grid}\${bars}\${fpsLine}\${labels}</svg>\`
  }

  function renderOverview(d) {
    const k = d.kpis, p = d.presence
    $('gen-at').textContent = \`Admin Analytics · Updated \${fmtTime(d.generatedAt)} · Range \${d.range.toUpperCase()}\`
    $('live-pill').innerHTML = \`<i class="live-dot"></i><span>\${fmtInt(p.activeUsers)} online · \${fmtInt(p.activePlayers)} active · \${fmtInt(p.activeMatches)} live matches</span>\`

    const kpis = [
      { l: 'Live Users Now', v: fmtInt(p.activeUsers), s: \`\${p.inQueue?.competitive || 0} comp · \${p.inQueue?.friendly || 0} friendly queue\`, cls: 'green' },
      { l: 'DAU / WAU / MAU', v: \`\${fmtInt(k.dau)} / \${fmtInt(k.wau)} / \${fmtInt(k.mau)}\`, s: \`\${fmtInt(k.newPlayers)} new · \${fmtInt(k.returningPlayers)} returning\`, cls: 'accent' },
      { l: 'Registered Players', v: fmtInt(k.totalProfiles), s: \`\${fmtInt(k.activeSessions)} sessions in window\` },
      { l: 'Matches & Rounds', v: fmtInt(k.matchesPlayed), s: \`\${fmtInt(k.roundsPlayed)} rounds · \${fmtInt(k.totalFrags)} frags\`, cls: 'amber' },
      { l: 'Avg Session Time', v: fmtDur(k.avgSessionSec), s: \`\${fmtInt(k.eventsInRange)} events captured\` },
      { l: 'Avg Client FPS', v: k.avgFps ? k.avgFps + ' FPS' : '—', s: \`\${k.lowFpsShare}% sessions under 30 FPS\`, cls: k.avgFps >= 55 ? 'green' : k.avgFps > 0 ? 'amber' : '' },
      { l: 'Queue Match Rate', v: d.funnels.matchmaking.matchRate + '%', s: \`Avg wait \${d.funnels.matchmaking.avgWaitSec}s\` },
      { l: 'Bomb Defuse Rate', v: d.funnels.objectives.defuseRate + '%', s: \`\${k.totalPlants} plants · \${k.totalDefuses} defuses\` }
    ]
    $('kpi-grid').innerHTML = kpis.map((x) => \`<div class="kpi \${x.cls || ''}"><small>\${x.l}</small><strong>\${x.v}</strong><span>\${x.s}</span></div>\`).join('')

    // Core Funnel
    const core = d.funnels.core || []
    $('core-funnel').innerHTML = core.map((st, idx) => \`
      <div class="funnel-row">
        <div class="funnel-lbl">\${idx + 1}. \${esc(st.label)}</div>
        <div class="funnel-track">
          <div class="funnel-bar" style="width:\${Math.max(st.count ? 6 : 0, st.overallRate)}%">\${st.overallRate}%</div>
        </div>
        <div class="funnel-meta">\${fmtInt(st.count)}<small>\${idx === 0 ? '100% entry' : st.stepRate + '% step (-' + st.dropoff + ')'}</small></div>
      </div>\`).join('')

    renderTrendChart(d.timeseries)

    // Matchmaking Funnel
    const mm = d.funnels.matchmaking
    renderBars($('mm-funnel'), [
      { label: 'Queue Started', count: mm.started, color: '#60a5fa' },
      { label: 'Match Found', count: mm.matched, color: '#4ade80' },
      { label: 'Cancelled', count: mm.cancelled, color: '#f26457' }
    ], '#38d9c8', 'No queue activity yet')

    // Objective Funnel
    const ob = d.funnels.objectives
    renderBars($('obj-funnel'), [
      { label: 'Bombs Planted', count: ob.plants, color: '#f5b459' },
      { label: 'Defused', count: ob.defuses, color: '#38d9c8' },
      { label: 'Detonated', count: ob.detonations, color: '#f26457' }
    ], '#f5b459', 'No bomb events yet')

    // Ranks
    $('season-sub').textContent = p.season?.label ? \`\${p.season.label} · \${p.season.daysLeft ?? 0}d left\` : 'All Profiles'
    renderBars($('rank-bars'), (d.ranks || []).map((r) => ({ label: r.name, count: r.count, color: r.color })), '#f5b459')

    // Maps Table
    $('map-table').innerHTML = (d.maps || []).map((m) => \`
      <tr>
        <td><b>\${esc(mapLabel(m.map))}</b></td>
        <td class="num">\${fmtInt(m.matches)}</td>
        <td><div class="bar-bg" style="width:70px"><div class="bar-fill" style="width:\${m.sharePct}%"></div></div></td>
        <td class="num">\${fmtInt(m.rounds)}</td>
        <td>
          <div style="display:flex;align-items:center;gap:6px">
            <span class="mono" style="font-size:11px;color:#f5b459">\${m.atkWinPct}%</span>
            <div class="split-bar"><div class="split-atk" style="width:\${m.atkWinPct}%"></div><div class="split-def" style="width:\${m.defWinPct}%"></div></div>
            <span class="mono" style="font-size:11px;color:#38d9c8">\${m.defWinPct}%</span>
          </div>
        </td>
        <td class="num">\${m.avgRoundSec ? m.avgRoundSec + 's' : '—'}</td>
        <td class="num">\${fmtInt(m.plants)}</td>
        <td class="num">\${fmtInt(m.defuses)}</td>
        <td class="num">\${fmtInt(m.detonations)}</td>
        <td class="num">\${m.avgFps ? \`<span class="pill \${m.avgFps >= 55 ? 'good' : m.avgFps >= 30 ? 'warn' : 'bad'}">\${m.avgFps}</span>\` : '—'}</td>
      </tr>\`).join('')

    $('market-sub').textContent = \`\${fmtInt(k.marketOpens)} market opens\`
    renderBars($('weapon-bars'), d.weapons, '#f5b459', 'No weapon buys tracked yet')
    renderBars($('mode-bars'), d.modes, '#38d9c8', 'No mode data yet')
    renderBars($('nade-bars'), [
      { label: 'Frag Bomb', count: d.grenades?.frag || 0, color: '#f26457' },
      { label: 'Smoke Grenade', count: d.grenades?.smoke || 0, color: '#94a3b8' },
      { label: 'Flashbang', count: d.grenades?.flash || 0, color: '#60a5fa' }
    ], '#60a5fa')
  }

  function renderPlayers() {
    const d = state.data
    if (!d) return
    const q = $('player-search').value.trim().toLowerCase()
    const rankFilter = $('player-rank').value
    const onlineOnly = $('player-online-only').checked
    const list = (d.players || []).filter((p) => {
      if (onlineOnly && !p.online) return false
      if (rankFilter && p.rankId !== rankFilter) return false
      if (q && !(p.name.toLowerCase().includes(q) || p.key.toLowerCase().includes(q) || (p.country || '').toLowerCase().includes(q) || (p.os || '').toLowerCase().includes(q))) return false
      return true
    }).sort((a, b) => {
      const k = state.sortKey
      const av = a[k] ?? '', bv = b[k] ?? ''
      if (typeof av === 'string') return av.localeCompare(bv) * state.sortDir
      return (av - bv) * state.sortDir
    })
    $('players-count').textContent = \`Showing \${list.length} of \${d.players.length} profiles · Click row to inspect\`
    if (!list.length) {
      $('players-tbody').innerHTML = '<tr><td colspan="12" class="empty">No matching players</td></tr>'
      return
    }
    $('players-tbody').innerHTML = list.map((p) => \`
      <tr class="clickable" data-key="\${esc(p.key)}">
        <td>\${p.online ? '<span class="pill online">LIVE</span>' : '<span class="pill">OFF</span>'}</td>
        <td><b>\${esc(p.name)}</b> <span class="mono" style="color:var(--dim);font-size:11px">\${esc(p.shortKey)}</span></td>
        <td class="num"><span style="color:\${esc(p.rankColor)};font-weight:700">\${esc(p.rankLabel)}</span> · \${fmtInt(p.rp)}</td>
        <td class="num">\${fmtInt(p.peakRp)}</td>
        <td class="num">\${fmtInt(p.matches)}</td>
        <td class="num">\${p.winRate}%</td>
        <td class="num">\${p.kd}</td>
        <td class="num">\${fmtInt(p.frags)}</td>
        <td class="num">\${fmtDur(p.playtimeSec)}</td>
        <td class="num">\${p.avgFps ? \`<span class="pill \${p.avgFps >= 55 ? 'good' : p.avgFps >= 30 ? 'warn' : 'bad'}">\${p.avgFps}</span>\` : '—'}</td>
        <td style="color:var(--muted)">\${esc(p.device)} · \${esc(p.country)}</td>
        <td class="num" style="color:var(--muted)">\${fmtAgo(p.lastSeen)}</td>
      </tr>\`).join('')
  }

  function renderMatches(d) {
    const live = d.presence?.liveMatches || []
    $('live-rooms-sub').textContent = \`\${live.length} active room(s)\`
    $('live-rooms-tbody').innerHTML = live.length
      ? live.map((r) => \`<tr>
          <td class="mono">\${esc(r.code)}</td>
          <td><b>\${esc(mapLabel(r.map))}</b></td>
          <td><span class="pill \${r.mode === 'competitive' ? 'comp' : 'friendly'}">\${esc(r.mode)}</span></td>
          <td>\${esc(r.state)}</td>
          <td class="num">\${fmtInt(r.humans)}</td>
          <td class="num">\${fmtInt(r.players)} / \${fmtInt(r.capacity)}</td>
        </tr>\`).join('')
      : '<tr><td colspan="6" class="empty">No active online rooms right now</td></tr>'

    const recent = d.recentMatches || []
    $('matches-sub').textContent = \`\${recent.length} completed matches in window\`
    $('matches-tbody').innerHTML = recent.length
      ? recent.map((m) => \`<tr>
          <td style="color:var(--muted)">\${fmtAgo(m.at)}</td>
          <td><b>\${esc(mapLabel(m.map))}</b></td>
          <td><span class="pill \${m.mode === 'competitive' ? 'comp' : 'friendly'}">\${esc(m.mode)}</span></td>
          <td><span class="pill \${m.source === 'server' ? 'server' : 'client'}">\${esc(m.source)}</span></td>
          <td class="mono"><b>\${esc(m.score)}</b></td>
          <td class="num">\${fmtInt(m.rounds)}</td>
          <td class="num">\${fmtDur(m.durationSec)}</td>
          <td class="num">\${m.humans} / \${m.bots}</td>
          <td class="num">\${fmtInt(m.totalFrags)}</td>
          <td class="num">\${m.plants} / \${m.defuses}</td>
          <td class="mono" style="color:var(--dim)">\${esc(m.roomCode || 'local')}</td>
        </tr>\`).join('')
      : '<tr><td colspan="11" class="empty">No completed matches recorded in this range</td></tr>'
  }

  function renderPerf(d) {
    const pf = d.performance || {}
    const b = pf.fpsBuckets || {}
    renderBars($('fps-bars'), [
      { label: '110+ FPS (High Refresh)', count: b.ultra || 0, color: '#4ade80' },
      { label: '60 – 109 FPS (Smooth)', count: b.high || 0, color: '#38d9c8' },
      { label: '30 – 59 FPS (Playable)', count: b.mid || 0, color: '#f5b459' },
      { label: '< 30 FPS (Struggling)', count: b.low || 0, color: '#f26457' }
    ])
    renderBars($('quality-bars'), pf.quality, '#a78bfa', 'No quality telemetry yet')
    renderBars($('device-bars'), pf.devices, '#60a5fa', 'No device telemetry yet')
    renderBars($('os-bars'), pf.os, '#38d9c8', 'No OS data yet')
    renderBars($('browser-bars'), pf.browsers, '#f5b459', 'No browser data yet')
    renderBars($('country-bars'), pf.countries, '#4ade80', 'No geo data yet')
    renderBars($('ref-bars'), pf.referrers, '#60a5fa', 'No referrer data yet')
  }

  function renderEvents() {
    const d = state.data
    if (!d) return
    const all = d.recentEvents || []
    const sel = $('event-type')
    const curType = sel.value
    const types = [...new Set(all.map((e) => e.event))].sort()
    sel.innerHTML = '<option value="">All Event Types</option>' + types.map((t) => \`<option value="\${esc(t)}"\${t === curType ? ' selected' : ''}>\${esc(t)}</option>\`).join('')
    const q = $('event-search').value.trim().toLowerCase()
    const src = $('event-source').value
    const list = all.filter((e) => {
      if (curType && e.event !== curType) return false
      if (src && e.source !== src) return false
      if (q && !(e.playerName.toLowerCase().includes(q) || e.event.toLowerCase().includes(q) || (e.map || '').toLowerCase().includes(q) || JSON.stringify(e.meta).toLowerCase().includes(q))) return false
      return true
    })
    $('events-sub').textContent = \`Showing \${list.length} of \${all.length} latest events\`
    $('events-tbody').innerHTML = list.length
      ? list.map((e) => \`<tr>
          <td class="mono" style="color:var(--muted)">\${fmtTime(e.at)}</td>
          <td><span class="pill \${e.source === 'server' ? 'server' : 'client'}">\${esc(e.source)}</span></td>
          <td class="mono"><b>\${esc(e.event)}</b></td>
          <td>\${esc(e.playerName)}</td>
          <td>\${esc(mapLabel(e.map))}</td>
          <td>\${esc(e.mode || '—')}</td>
          <td class="num">\${e.value ? e.value : '—'}</td>
          <td class="meta-pre" title="\${esc(JSON.stringify(e.meta))}">\${esc(JSON.stringify(e.meta))}</td>
        </tr>\`).join('')
      : '<tr><td colspan="8" class="empty">No matching events</td></tr>'
  }

  async function openPlayerDrawer(key) {
    $('drawer-bg').classList.add('open')
    $('d-name').textContent = 'Loading player…'
    $('d-key').textContent = key
    $('drawer-body').innerHTML = '<div class="empty">Fetching full profile &amp; session history…</div>'
    try {
      const detail = await apiGet('/api/admin/player?key=' + encodeURIComponent(key))
      const p = detail.profile, s = detail.summary
      $('d-name').textContent = p.name
      $('d-key').textContent = \`\${p.key} · \${p.rank.label} (\${p.rp} RP) · Loadout: \${p.loadout.finish} / \${p.loadout.reticle} / \${p.loadout.title}\`

      // RP sparkline
      const rpPts = [...(detail.history || [])].reverse().map((h) => h.rpAfter)
      let spark = ''
      if (rpPts.length > 1) {
        const minR = Math.min(...rpPts) - 20, maxR = Math.max(...rpPts) + 20
        const pts = rpPts.map((v, i) => \`\${((i / (rpPts.length - 1)) * 600).toFixed(1)},\${(68 - ((v - minR) / Math.max(1, maxR - minR)) * 60).toFixed(1)}\`).join(' ')
        spark = \`<div class="card"><div class="card-head"><h2>RP Trajectory</h2><span>Last \${rpPts.length} matches</span></div><svg viewBox="0 0 600 74" width="100%" height="74"><polyline fill="none" stroke="#38d9c8" stroke-width="2.2" points="\${pts}" /></svg></div>\`
      }

      $('drawer-body').innerHTML = \`
        <div class="drawer-kpis">
          <div class="drawer-kpi"><small>RP / Peak</small><b style="color:\${esc(p.rank.color)}">\${p.rp} / \${p.peakRp}</b></div>
          <div class="drawer-kpi"><small>W / L / D</small><b>\${p.wins}-\${p.losses}-\${p.draws} (\${p.winRate}%)</b></div>
          <div class="drawer-kpi"><small>K/D · Frags</small><b>\${p.kd} (\${p.frags}K/\${p.deaths}D)</b></div>
          <div class="drawer-kpi"><small>Playtime</small><b>\${fmtDur(s.playtimeSec)} (\${s.sessions}s)</b></div>
          <div class="drawer-kpi"><small>Avg / Min FPS</small><b>\${s.avgFps || '—'} / \${s.minFps || '—'}</b></div>
          <div class="drawer-kpi"><small>Favorite Map</small><b>\${esc(mapLabel(s.favoriteMap))}</b></div>
          <div class="drawer-kpi"><small>Favorite Gun</small><b>\${esc(s.favoriteWeapon)}</b></div>
          <div class="drawer-kpi"><small>Client</small><b>\${esc(s.lastDevice)} · \${esc(s.lastCountry)}</b></div>
        </div>
        \${spark}
        <div class="card">
          <div class="card-head"><h2>Match History</h2><span>\${detail.history.length} matches</span></div>
          <div class="table-wrap"><table><thead><tr><th>When</th><th>Mode</th><th>Result</th><th>Score</th><th class="num">K/D</th><th class="num">RP Delta</th></tr></thead><tbody>
            \${detail.history.length ? detail.history.slice(0, 20).map((h) => \`<tr>
              <td style="color:var(--muted)">\${fmtAgo(h.at)}</td>
              <td>\${esc(h.mode)}</td>
              <td><span class="pill \${h.won === 1 ? 'good' : h.won === 2 ? 'warn' : 'bad'}">\${h.won === 1 ? 'WIN' : h.won === 2 ? 'DRAW' : 'LOSS'}</span></td>
              <td class="mono">\${esc(h.score)}</td>
              <td class="num">\${h.frags}/\${h.deaths}</td>
              <td class="num" style="color:\${h.delta >= 0 ? '#4ade80' : '#f26457'}">\${h.delta >= 0 ? '+' : ''}\${h.delta}</td>
            </tr>\`).join('') : '<tr><td colspan="6" class="empty">No settled matches yet</td></tr>'}
          </tbody></table></div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Recent Sessions</h2><span>\${detail.sessions.length} sessions</span></div>
          <div class="table-wrap"><table><thead><tr><th>Started</th><th class="num">Dur</th><th>Device / OS</th><th>Screen</th><th class="num">FPS</th><th>Funnel</th></tr></thead><tbody>
            \${detail.sessions.length ? detail.sessions.slice(0, 15).map((se) => {
              const stage = se.reached_match_done ? 'Match Done' : se.reached_round_done ? 'Round Done' : se.reached_match_start ? 'In Match' : se.reached_queue_or_room ? 'Queue/Room' : se.reached_home ? 'Home' : 'Landed'
              return \`<tr>
                <td style="color:var(--muted)">\${fmtAgo(se.started_at)}</td>
                <td class="num">\${fmtDur(se.duration_sec)}</td>
                <td>\${esc(se.device)} · \${esc(se.os || '—')} · \${esc(se.country || '—')}</td>
                <td class="mono" style="color:var(--muted)">\${esc(se.screen || '—')}</td>
                <td class="num">\${se.avg_fps ? Math.round(se.avg_fps) : '—'}</td>
                <td><span class="pill">\${stage}</span></td>
              </tr>\`
            }).join('') : '<tr><td colspan="6" class="empty">No telemetry sessions yet</td></tr>'}
          </tbody></table></div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Recent Events</h2><span>Last \${detail.events.length} events</span></div>
          <div class="table-wrap"><table><thead><tr><th>Time</th><th>Event</th><th>Map</th><th class="num">Val</th><th>Meta</th></tr></thead><tbody>
            \${detail.events.length ? detail.events.slice(0, 30).map((e) => \`<tr>
              <td class="mono" style="color:var(--muted)">\${fmtTime(e.at)}</td>
              <td class="mono"><b>\${esc(e.event)}</b></td>
              <td>\${esc(mapLabel(e.map))}</td>
              <td class="num">\${e.value || '—'}</td>
              <td class="meta-pre">\${esc(JSON.stringify(e.meta))}</td>
            </tr>\`).join('') : '<tr><td colspan="5" class="empty">No events yet</td></tr>'}
          </tbody></table></div>
        </div>\`
    } catch (err) {
      $('drawer-body').innerHTML = '<div class="empty">Failed to load player: ' + esc(err.message) + '</div>'
    }
  }

  async function refresh() {
    try {
      const data = await apiGet('/api/admin/overview?range=' + encodeURIComponent(state.range))
      state.data = data
      renderOverview(data)
      renderPlayers()
      renderMatches(data)
      renderPerf(data)
      renderEvents()
    } catch (err) {
      if (err.message !== 'Unauthorized') $('gen-at').textContent = 'Error loading telemetry: ' + err.message
    }
  }

  // Event wiring
  $('range-seg').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-range]')
    if (!b) return
    state.range = b.dataset.range
    for (const btn of $('range-seg').children) btn.classList.toggle('active', btn === b)
    refresh()
  })
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]')
    if (!b) return
    state.tab = b.dataset.tab
    for (const btn of $('tabs').children) btn.classList.toggle('active', btn === b)
    for (const sec of document.querySelectorAll('.view')) sec.classList.toggle('active', sec.id === 'view-' + state.tab)
  })
  $('refresh-btn').onclick = refresh
  $('auto-btn').onclick = () => {
    state.auto = !state.auto
    $('auto-btn').textContent = state.auto ? 'Auto: 10s' : 'Auto: Off'
    if (timer) clearInterval(timer)
    if (state.auto) timer = setInterval(refresh, 10000)
  }
  $('csv-btn').onclick = () => {
    const u = '/api/admin/export?format=csv&range=' + encodeURIComponent(state.range) + (adminToken ? '&token=' + encodeURIComponent(adminToken) : '')
    location.href = u
  }
  $('json-btn').onclick = () => {
    const u = '/api/admin/export?format=json&range=' + encodeURIComponent(state.range) + (adminToken ? '&token=' + encodeURIComponent(adminToken) : '')
    location.href = u
  }
  $('player-search').oninput = renderPlayers
  $('player-rank').onchange = renderPlayers
  $('player-online-only').onchange = renderPlayers
  document.querySelectorAll('th.sortable').forEach((th) => {
    th.onclick = () => {
      const k = th.dataset.sort
      if (state.sortKey === k) state.sortDir *= -1
      else { state.sortKey = k; state.sortDir = k === 'name' ? 1 : -1 }
      renderPlayers()
    }
  })
  $('players-tbody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]')
    if (tr) openPlayerDrawer(tr.dataset.key)
  })
  $('event-search').oninput = renderEvents
  $('event-type').onchange = renderEvents
  $('event-source').onchange = renderEvents
  $('drawer-close').onclick = () => $('drawer-bg').classList.remove('open')
  $('drawer-bg').addEventListener('click', (e) => { if (e.target === $('drawer-bg')) $('drawer-bg').classList.remove('open') })

  refresh()
  timer = setInterval(refresh, 10000)
})()
</script>
</body>
</html>`
}
