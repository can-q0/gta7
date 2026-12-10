import { ADMIN_SPECIAL_KNIFE_ID, KNIVES } from '../shared/knives.js'

const ADMIN_KNIFE_CATALOG = KNIVES.map((k) => ({
  id: k.id,
  name: k.name,
  type: k.unlock?.type || 'default'
}))

export function renderAdminHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Nightshift Telemetry · 25-Domain Admin Command Center</title>
<style>
:root{
  --bg:#070c11;--bg2:#0c131b;--panel:#101923;--panel2:#15212f;--border:#213244;--border2:#2e455c;
  --text:#e6edf5;--muted:#889db4;--dim:#5d748c;
  --amber:#f5a623;--amber-soft:rgba(245,166,35,.14);
  --cyan:#38bdf8;--cyan-soft:rgba(56,189,248,.14);
  --green:#34d399;--green-soft:rgba(52,211,153,.14);
  --red:#f87171;--red-soft:rgba(248,113,113,.15);
  --purple:#a78bfa;--purple-soft:rgba(167,139,250,.14);
  --mono:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;
  --sans:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--bg);color:var(--text);font-family:var(--sans);font-size:13px;line-height:1.45;-webkit-font-smoothing:antialiased}
button,input,select{font-family:inherit;font-size:inherit;color:inherit}
a{color:var(--cyan);text-decoration:none}

.app{display:grid;grid-template-columns:236px 1fr;min-height:100vh}
.side{position:sticky;top:0;height:100vh;overflow-y:auto;background:var(--bg2);border-right:1px solid var(--border);display:flex;flex-direction:column;padding:14px 10px 18px}
.brand{display:flex;align-items:center;gap:10px;padding:6px 10px 14px;border-bottom:1px solid var(--border);margin-bottom:10px}
.brand-mark{width:30px;height:30px;border-radius:7px;background:linear-gradient(135deg,#f59e0b,#ef4444);display:grid;place-items:center;font-weight:900;color:#0b1016;font-size:14px;flex:none}
.brand h1{margin:0;font-size:14px;font-weight:800;letter-spacing:.02em;line-height:1.15}
.brand small{display:block;font-size:10px;color:var(--muted);letter-spacing:.06em;text-transform:uppercase;margin-top:2px}
.nav-sec{font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--dim);padding:10px 10px 5px}
.nav-btn{width:100%;text-align:left;border:1px solid transparent;background:transparent;color:var(--muted);padding:7px 10px;border-radius:6px;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;font-weight:600;margin-bottom:2px;transition:.12s}
.nav-btn:hover{background:rgba(255,255,255,.04);color:var(--text)}
.nav-btn.on{background:var(--amber-soft);border-color:rgba(245,166,35,.35);color:#ffd280}
.nav-btn .tag{font-size:10px;font-family:var(--mono);padding:1px 5px;border-radius:99px;background:rgba(255,255,255,.06);color:var(--muted)}
.nav-btn.on .tag{background:rgba(245,166,35,.22);color:#ffd280}
.nav-btn .tag.alert{background:var(--red-soft);color:var(--red)}
.side-foot{margin-top:auto;padding:12px 10px 0;border-top:1px solid var(--border);font-size:11px;color:var(--dim)}

.main{min-width:0;display:flex;flex-direction:column}
.topbar{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 20px;background:rgba(7,12,17,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--border)}
.pulse-pill{display:inline-flex;align-items:center;gap:8px;padding:5px 11px;border-radius:99px;background:var(--panel);border:1px solid var(--border);font-size:12px;font-weight:600}
.dot{width:8px;height:8px;border-radius:50%;background:var(--green);box-shadow:0 0 8px var(--green)}
.controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.seg{display:inline-flex;background:var(--panel);border:1px solid var(--border);border-radius:6px;overflow:hidden}
.seg button{border:0;background:transparent;color:var(--muted);padding:5px 10px;font-size:11.5px;font-weight:700;cursor:pointer}
.seg button.on{background:var(--amber);color:#0b1016}
.btn{border:1px solid var(--border2);background:var(--panel);color:var(--text);padding:5px 10px;border-radius:6px;font-size:11.5px;font-weight:600;cursor:pointer;transition:.12s}
.btn:hover{border-color:var(--amber);color:var(--amber)}
.btn.primary{background:var(--amber);border-color:var(--amber);color:#0b1016;font-weight:700}
.btn.danger{border-color:rgba(248,113,113,.45);color:var(--red);background:var(--red-soft)}
.btn.sm{padding:3px 7px;font-size:11px}

.prem-top-pill{display:inline-flex;align-items:center;gap:8px;padding:4px 10px 4px 11px;border-radius:99px;background:var(--panel);border:1px solid var(--border2);font-size:11.5px;font-weight:700;transition:.15s}
.prem-top-pill.on{border-color:rgba(167,139,250,.55);background:rgba(167,139,250,.12);color:#e9ddff}
.prem-top-pill.off{border-color:rgba(52,211,153,.4);background:rgba(52,211,153,.09);color:#b9f6df}
.sw{position:relative;display:inline-flex;align-items:center;width:40px;height:22px;cursor:pointer;flex:none}
.sw.sm{width:34px;height:18px}
.sw input{opacity:0;width:0;height:0;position:absolute}
.sw-track{position:absolute;inset:0;border-radius:99px;background:#223142;border:1px solid var(--border2);transition:.18s}
.sw-track:before{content:"";position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:50%;background:#9cb2c9;transition:.18s;box-shadow:0 1px 3px rgba(0,0,0,.45)}
.sw.sm .sw-track:before{width:12px;height:12px;left:2px;top:2px}
.sw input:checked+.sw-track{background:linear-gradient(135deg,#a855f7,#f5a623);border-color:rgba(245,166,35,.7);box-shadow:0 0 12px rgba(168,85,247,.38)}
.sw input:checked+.sw-track:before{transform:translateX(18px);background:#fff}
.sw.sm input:checked+.sw-track:before{transform:translateX(16px)}
.sw input:disabled+.sw-track{opacity:.5;cursor:wait}
.prem-card{border-color:rgba(167,139,250,.4);background:linear-gradient(135deg,rgba(19,22,36,.98),rgba(14,22,33,.96))}
.prem-card.is-off{border-color:rgba(52,211,153,.35);background:linear-gradient(135deg,rgba(12,27,26,.96),rgba(14,22,33,.96))}
.prem-ctrl-row{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:12px}
.prem-toggle-box{display:flex;align-items:center;gap:12px;padding:8px 13px;border-radius:8px;background:rgba(7,12,17,.6);border:1px solid var(--border2)}
.prem-limit-box{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.prem-limit-in{width:68px;background:var(--bg2);border:1px solid var(--border2);border-radius:6px;padding:5px 8px;font-family:var(--mono);font-weight:700;text-align:center}

.content{padding:18px 20px 44px;max-width:1540px;width:100%}
.page-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin-bottom:14px;flex-wrap:wrap}
.page-head h2{margin:0;font-size:19px;font-weight:800;letter-spacing:-.01em}
.page-head p{margin:3px 0 0;color:var(--muted);font-size:12px}

.kpi-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:10px;margin-bottom:14px}
.kpi{background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:11px 13px;position:relative;overflow:hidden}
.kpi label{display:block;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.kpi .val{font-size:22px;font-weight:800;font-family:var(--mono);margin:4px 0 2px;letter-spacing:-.02em}
.kpi .sub{font-size:11px;color:var(--dim)}
.kpi.ok .val{color:var(--green)}
.kpi.warn .val{color:var(--amber)}
.kpi.crit .val{color:var(--red)}
.kpi.cyan .val{color:var(--cyan)}

.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-bottom:14px}
.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:14px}
.card{background:var(--panel);border:1px solid var(--border);border-radius:9px;padding:14px 16px;margin-bottom:14px}
.grid2>.card,.grid3>.card{margin-bottom:0}
.card-h{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:11px;flex-wrap:wrap}
.card-h h3{margin:0;font-size:13.5px;font-weight:800;letter-spacing:.01em}
.card-h small{font-size:11px;color:var(--muted)}

.tbl-wrap{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:12px}
th{text-align:left;padding:7px 9px;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);border-bottom:1px solid var(--border);white-space:nowrap}
td{padding:7px 9px;border-bottom:1px solid rgba(33,50,68,.55);vertical-align:middle}
tr.click{cursor:pointer;transition:background .1s}
tr.click:hover{background:rgba(56,189,248,.07)}
.mono{font-family:var(--mono);font-variant-numeric:tabular-nums}
.num{text-align:right;font-family:var(--mono);font-variant-numeric:tabular-nums}

.badge{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:99px;font-size:10.5px;font-weight:700;white-space:nowrap}
.badge.ok{background:var(--green-soft);color:var(--green)}
.badge.warn{background:var(--amber-soft);color:var(--amber)}
.badge.crit{background:var(--red-soft);color:var(--red)}
.badge.info{background:var(--cyan-soft);color:var(--cyan)}
.badge.purple{background:var(--purple-soft);color:var(--purple)}
.badge.muted{background:rgba(255,255,255,.06);color:var(--muted)}

.bar-row{display:grid;grid-template-columns:130px 1fr 56px;align-items:center;gap:10px;margin-bottom:7px;font-size:12px}
.bar-track{height:8px;background:rgba(255,255,255,.07);border-radius:99px;overflow:hidden}
.bar-fill{height:100%;border-radius:99px;background:linear-gradient(90deg,var(--cyan),var(--amber))}

.funnel-step{display:grid;grid-template-columns:180px 1fr 110px 84px;align-items:center;gap:10px;margin-bottom:8px}
.funnel-track{height:22px;background:rgba(255,255,255,.05);border-radius:5px;overflow:hidden;position:relative}
.funnel-fill{height:100%;background:linear-gradient(90deg,rgba(56,189,248,.75),rgba(245,166,35,.85));display:flex;align-items:center;padding-left:8px;font-size:11px;font-weight:800;color:#071018;min-width:2px}

.alert-item{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:10px 12px;border-radius:7px;border:1px solid var(--border);background:var(--bg2);margin-bottom:8px}
.alert-item.crit{border-color:rgba(248,113,113,.45);background:rgba(248,113,113,.07)}
.alert-item.warn{border-color:rgba(245,166,35,.4);background:rgba(245,166,35,.06)}
.alert-item.ok{border-color:rgba(52,211,153,.35);background:rgba(52,211,153,.05)}

.kv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(195px,1fr));gap:8px}
.kv{background:var(--bg2);border:1px solid rgba(33,50,68,.75);border-radius:6px;padding:8px 10px}
.kv span{display:block;font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
.kv b{display:block;font-size:13.5px;margin-top:2px;font-family:var(--mono);word-break:break-word}

.filters{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.input{background:var(--bg2);border:1px solid var(--border2);border-radius:6px;padding:6px 10px;color:var(--text);min-width:190px}
.input:focus{outline:none;border-color:var(--cyan)}

.heat-cell{display:inline-block;min-width:44px;text-align:center;padding:3px 6px;border-radius:4px;font-family:var(--mono);font-size:11px;font-weight:700}

.drawer-bg{position:fixed;inset:0;background:rgba(3,7,11,.74);backdrop-filter:blur(4px);z-index:60;display:none;justify-content:flex-end}
.drawer-bg.open{display:flex}
.drawer{width:min(760px,96vw);height:100vh;background:var(--bg2);border-left:1px solid var(--border2);display:flex;flex-direction:column;box-shadow:-20px 0 60px rgba(0,0,0,.6)}
.drawer-head{padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:12px}
.drawer-tabs{display:flex;gap:6px;padding:10px 20px;border-bottom:1px solid var(--border);flex-wrap:wrap;background:rgba(0,0,0,.18)}
.drawer-tabs button{border:1px solid var(--border);background:var(--panel);color:var(--muted);padding:5px 10px;border-radius:6px;font-size:11.5px;font-weight:700;cursor:pointer}
.drawer-tabs button.on{background:var(--cyan-soft);border-color:var(--cyan);color:var(--cyan)}
.drawer-body{flex:1;overflow-y:auto;padding:16px 20px 28px}

.token-gate{max-width:420px;margin:14vh auto;background:var(--panel);border:1px solid var(--border2);border-radius:10px;padding:24px;text-align:center}
.empty{padding:20px;text-align:center;color:var(--dim);font-size:12px}
.chart-box svg{width:100%;height:auto;display:block}

@media(max-width:980px){
  .app{grid-template-columns:1fr}
  .side{position:static;height:auto;border-right:0;border-bottom:1px solid var(--border)}
  .grid2,.grid3{grid-template-columns:1fr}
  .funnel-step{grid-template-columns:130px 1fr 78px}
  .funnel-step>:last-child{display:none}
}
</style>
</head>
<body>
<div id="gate" class="token-gate" style="display:none">
  <h2 style="margin:0 0 8px">Admin Telemetry Access</h2>
  <p style="color:var(--muted);margin:0 0 14px">Enter your Cloudflare <code>ADMIN_TOKEN</code> to unlock the telemetry dashboard.</p>
  <input id="tok-in" class="input" type="password" placeholder="Admin token" style="width:100%;margin-bottom:10px">
  <button id="tok-go" class="btn primary" style="width:100%">Unlock Dashboard</button>
  <div id="tok-err" style="color:var(--red);margin-top:8px;font-size:12px"></div>
</div>

<div id="app" class="app">
  <aside class="side">
    <div class="brand">
      <div class="brand-mark">NS</div>
      <div><h1>Nightshift Telemetry</h1><small>25-Domain Admin Suite</small></div>
    </div>
    <div class="nav-sec">Command</div>
    <button class="nav-btn on" data-v="overview"><span>Overview &amp; Alerts</span><span id="nav-alerts" class="tag">0</span></button>
    <button class="nav-btn" data-v="onboarding"><span>Onboarding Funnel</span><span class="tag">D7</span></button>
    <button class="nav-btn" data-v="retention"><span>Retention &amp; Cohorts</span><span class="tag">D5</span></button>
    <button class="nav-btn" data-v="churn"><span>Churn &amp; Risk Intel</span><span id="nav-risk" class="tag">D6</span></button>
    <div class="nav-sec">Players &amp; Gameplay</div>
    <button class="nav-btn" data-v="engagement"><span>Playtime &amp; Segments</span><span class="tag">D4·8</span></button>
    <button class="nav-btn" data-v="players"><span>Players Directory</span><span id="nav-players" class="tag">0</span></button>
    <button class="nav-btn" data-v="competitive"><span>Matches, Ranked &amp; MM</span><span class="tag">D10-12</span></button>
    <button class="nav-btn" data-v="maps"><span>Maps &amp; Balance</span><span class="tag">D13-14</span></button>
    <div class="nav-sec">Business &amp; Platform</div>
    <button class="nav-btn" data-v="monetization"><span>Monetization &amp; Economy</span><span class="tag">D15·18</span></button>
    <button class="nav-btn" data-v="social"><span>Features, Social &amp; Events</span><span class="tag">D17·19·20</span></button>
    <button class="nav-btn" data-v="technical"><span>Tech, Security &amp; Versions</span><span class="tag">D21-23</span></button>
    <button class="nav-btn" data-v="explorer"><span>All 25 Domains &amp; Stream</span><span class="tag">25/25</span></button>
    <div class="side-foot">
      <div id="ver-foot">Build v1.5.0 · SQLite Edge</div>
      <div id="upd-foot" style="margin-top:3px">Syncing…</div>
    </div>
  </aside>

  <main class="main">
    <header class="topbar">
      <div class="pulse-pill">
        <span class="dot"></span>
        <span id="pulse-txt">Loading live pulse…</span>
      </div>
      <div class="controls">
        <div id="prem-top-pill" class="prem-top-pill on" title="Universal Premium System Toggle — Open/close 6/day freemium cap &amp; all Premium gates">
          <span id="prem-top-lbl">PREMIUM: ON · 6/day</span>
          <label class="sw sm" aria-label="Universal Premium System Toggle">
            <input id="prem-top-sw" type="checkbox" checked>
            <span class="sw-track"></span>
          </label>
        </div>
        <div class="seg" id="range-seg">
          <button data-r="24h">24H</button>
          <button data-r="7d" class="on">7D</button>
          <button data-r="30d">30D</button>
          <button data-r="all">ALL</button>
        </div>
        <button id="auto-btn" class="btn">Auto 10s: ON</button>
        <button id="ref-btn" class="btn">Refresh</button>
        <select id="exp-ds" class="btn" title="CSV Export Dataset">
          <option value="players">CSV: Players</option>
          <option value="matches">CSV: Matches</option>
          <option value="events">CSV: Events</option>
        </select>
        <button id="csv-btn" class="btn">Export CSV</button>
        <button id="json-btn" class="btn">JSON</button>
      </div>
    </header>
    <div id="view" class="content"><div class="empty">Loading telemetry…</div></div>
  </main>
</div>

<div id="drawer-bg" class="drawer-bg">
  <div class="drawer">
    <div class="drawer-head">
      <div>
        <h3 id="dr-title" style="margin:0;font-size:16px">Inspector</h3>
        <div id="dr-sub" style="font-size:11.5px;color:var(--muted);margin-top:2px"></div>
      </div>
      <button id="dr-close" class="btn">Close ✕</button>
    </div>
    <div id="dr-tabs" class="drawer-tabs"></div>
    <div id="dr-body" class="drawer-body"></div>
  </div>
</div>

<script>
const S = {
  view: 'overview',
  range: '7d',
  auto: true,
  token: sessionStorage.getItem('ns.admin.token') || new URLSearchParams(location.search).get('token') || '',
  data: null,
  playerFilter: { q: '', seg: '', rank: '', tier: '', acctType: '', acctState: '', bot: '', sort: 'rp' },
  eventFilter: { q: '', ev: '', src: '' },
  domainSearch: '',
  drawer: { type: null, data: null, tab: 'info' }
};

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = (n) => Number.isFinite(Number(n)) ? Number(n).toLocaleString('en-US') : '0';
const fmtUsd = (n) => '$' + (Number(n) || 0).toFixed(2);
const fmtDur = (sec) => {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) return s + 's';
  if (s < 3600) return Math.floor(s / 60) + 'm ' + (s % 60) + 's';
  return Math.floor(s / 3600) + 'h ' + Math.floor((s % 3600) / 60) + 'm';
};
const fmtTime = (ts) => ts ? new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const fmtAgo = (ts) => {
  if (!ts) return '—';
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
};
const kpi = (label, val, sub = '', cls = '') =>
  '<div class="kpi ' + cls + '"><label>' + esc(label) + '</label><div class="val">' + esc(val) + '</div>' + (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>';
const kv = (label, val) => '<div class="kv"><span>' + esc(label) + '</span><b>' + esc(val) + '</b></div>';
const barList = (items, unit = '') => {
  if (!items || !items.length) return '<div class="empty">No data yet in selected range.</div>';
  const max = Math.max(1, ...items.map((i) => Number(i.count ?? i.value ?? 0)));
  return items.map((i) => {
    const v = Number(i.count ?? i.value ?? 0);
    const w = Math.max(2, Math.round((v / max) * 100));
    return '<div class="bar-row"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(i.label || i.name) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + w + '%"></div></div><span class="num">' + esc(fmtNum(v)) + unit + '</span></div>';
  }).join('');
};

function svgLineChart(points, xKey, yKey, color = '#38bdf8', h = 150) {
  if (!points || !points.length) return '<div class="empty">Waiting for time-series points.</div>';
  const w = 640, pad = 26;
  const vals = points.map((p) => Number(p[yKey]) || 0);
  const max = Math.max(1, ...vals);
  const step = points.length > 1 ? (w - pad * 2) / (points.length - 1) : 0;
  const coords = points.map((p, i) => [pad + i * step, h - pad - ((Number(p[yKey]) || 0) / max) * (h - pad * 2)]);
  const line = coords.map((c) => c[0].toFixed(1) + ',' + c[1].toFixed(1)).join(' ');
  const area = pad + ',' + (h - pad) + ' ' + line + ' ' + (pad + (points.length - 1) * step).toFixed(1) + ',' + (h - pad);
  const labels = points.filter((_, i) => i === 0 || i === points.length - 1 || i % Math.max(1, Math.floor(points.length / 6)) === 0)
    .map((p) => {
      const idx = points.indexOf(p);
      return '<text x="' + (pad + idx * step).toFixed(1) + '" y="' + (h - 6) + '" fill="#6b829b" font-size="10" text-anchor="middle">' + esc(p[xKey]) + '</text>';
    }).join('');
  return '<div class="chart-box"><svg viewBox="0 0 ' + w + ' ' + h + '"><line x1="' + pad + '" y1="' + (h - pad) + '" x2="' + (w - pad) + '" y2="' + (h - pad) + '" stroke="#213244"/><polygon points="' + area + '" fill="' + color + '" opacity="0.16"/><polyline points="' + line + '" fill="none" stroke="' + color + '" stroke-width="2.2"/>' +
    coords.map((c) => '<circle cx="' + c[0].toFixed(1) + '" cy="' + c[1].toFixed(1) + '" r="2.8" fill="' + color + '"/>').join('') +
    '<text x="' + pad + '" y="14" fill="#889db4" font-size="10">Peak: ' + max + '</text>' + labels + '</svg></div>';
}

function svgBars(items, xKey, yKey, color = '#f5a623', h = 135) {
  if (!items || !items.length) return '<div class="empty">No samples yet.</div>';
  const w = 640, pad = 22;
  const max = Math.max(1, ...items.map((p) => Number(p[yKey]) || 0));
  const bw = Math.max(4, (w - pad * 2) / items.length - 3);
  const bars = items.map((p, i) => {
    const v = Number(p[yKey]) || 0;
    const bh = Math.max(2, (v / max) * (h - pad * 2));
    const x = pad + i * ((w - pad * 2) / items.length);
    const y = h - pad - bh;
    return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="2" fill="' + color + '" opacity="0.85"><title>' + esc(p[xKey] + ': ' + v) + '</title></rect>' +
      (i % Math.max(1, Math.ceil(items.length / 8)) === 0 ? '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (h - 5) + '" fill="#6b829b" font-size="9" text-anchor="middle">' + esc(p[xKey]) + '</text>' : '');
  }).join('');
  return '<div class="chart-box"><svg viewBox="0 0 ' + w + ' ' + h + '"><line x1="' + pad + '" y1="' + (h - pad) + '" x2="' + (w - pad) + '" y2="' + (h - pad) + '" stroke="#213244"/>' + bars + '</svg></div>';
}

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (S.token) headers['X-Admin-Token'] = S.token;
  const res = await fetch(path, { ...opts, headers, cache: 'no-store' });
  if (res.status === 401) {
    document.getElementById('app').style.display = 'none';
    document.getElementById('gate').style.display = 'block';
    throw new Error('Unauthorized');
  }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function loadOverview() {
  try {
    const data = await api('/api/admin/overview?range=' + encodeURIComponent(S.range));
    document.getElementById('gate').style.display = 'none';
    document.getElementById('app').style.display = 'grid';
    S.data = data;
    updateChrome(data);
    renderView();
  } catch (e) {
    if (e.message !== 'Unauthorized') {
      document.getElementById('pulse-txt').textContent = 'Sync error: ' + e.message;
    }
  }
}

function updateChrome(d) {
  const rt = d.realtime || {};
  document.getElementById('pulse-txt').innerHTML =
    '<b>' + fmtNum(rt.currentlyOnline) + '</b> online · <b>' + fmtNum(rt.currentlyPlaying) + '</b> playing · <b>' +
    fmtNum(rt.currentlyMatchmaking) + '</b> queued · <b>' + fmtNum(rt.activeMatches) + '</b> matches · Health <b>' + (d.alerts?.healthScore ?? 100) + '/100</b>';
  const alertEl = document.getElementById('nav-alerts');
  const ac = (d.alerts?.criticalCount || 0) + (d.alerts?.warningCount || 0);
  alertEl.textContent = String(ac);
  alertEl.className = 'tag' + (ac > 0 ? ' alert' : '');
  document.getElementById('nav-risk').textContent = String(d.churn?.atRiskCount || 0);
  document.getElementById('nav-players').textContent = fmtNum(d.globalMetrics?.totalProfiles || d.players?.length || 0);
  document.getElementById('ver-foot').textContent = 'Build v' + (d.gameVersion || '1.5.0') + ' · 25 Domains Active';
  document.getElementById('upd-foot').textContent = 'Updated ' + new Date(d.generatedAt).toLocaleTimeString();
  const ps = d.premiumSystem || { enabled: true, dailyFreeMatchLimit: 6 };
  const pill = document.getElementById('prem-top-pill');
  const lbl = document.getElementById('prem-top-lbl');
  const sw = document.getElementById('prem-top-sw');
  if (pill && lbl && sw) {
    pill.className = 'prem-top-pill ' + (ps.enabled ? 'on' : 'off');
    lbl.textContent = ps.enabled
      ? 'PREMIUM: OPEN · ' + ps.dailyFreeMatchLimit + '/day free'
      : 'PREMIUM: CLOSED · ALL UNLIMITED';
    sw.checked = !!ps.enabled;
    sw.disabled = false;
  }
}

async function saveUniversalPremium(patch) {
  const topSw = document.getElementById('prem-top-sw');
  if (topSw) topSw.disabled = true;
  try {
    const res = await api('/api/admin/premium-settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    });
    if (res?.premiumSystem && S.data) {
      S.data.premiumSystem = res.premiumSystem;
      updateChrome(S.data);
    }
    await loadOverview();
  } catch (err) {
    alert('Could not update Premium System setting: ' + err.message);
    if (S.data) updateChrome(S.data);
  }
}

function renderPremiumControlCard(d) {
  const ps = d.premiumSystem || { enabled: true, dailyFreeMatchLimit: 6, premiumAccounts: 0, freemiumAccounts: 0, atCapToday: 0, matchesTodayTotal: 0, day: '' };
  const on = !!ps.enabled;
  return '<div class="card prem-card' + (on ? '' : ' is-off') + '">' +
    '<div class="card-h">' +
      '<div>' +
        '<h3>Universal Premium System &amp; Daily Match Limit</h3>' +
        '<small>Master switch for freemium daily match cap (' + ps.dailyFreeMatchLimit + '/day vs Unlimited Premium), Premium knives (Karambit · Solar Fade), &amp; Premium gates</small>' +
      '</div>' +
      '<span class="badge ' + (on ? 'purple' : 'ok') + '">' + (on ? 'SYSTEM OPEN · ENFORCED' : 'SYSTEM CLOSED · ALL FREE &amp; UNLIMITED') + '</span>' +
    '</div>' +
    '<div class="prem-ctrl-row">' +
      '<div class="prem-toggle-box">' +
        '<label class="sw" aria-label="Toggle Universal Premium System">' +
          '<input type="checkbox" data-prem-universal="1"' + (on ? ' checked' : '') + '>' +
          '<span class="sw-track"></span>' +
        '</label>' +
        '<div>' +
          '<div style="font-weight:800;font-size:13px">' + (on ? 'Premium Gate is OPEN' : 'Premium Gate is CLOSED (Open Access)') + '</div>' +
          '<div style="font-size:11.5px;color:var(--muted)">' +
            (on
              ? 'Freemium accounts limited to ' + ps.dailyFreeMatchLimit + ' matches/UTC day · Premium &amp; Admin unlimited · Premium perks gated'
              : 'All accounts have unlimited matches/day · Premium knives &amp; perks unlocked for everyone') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="prem-limit-box">' +
        '<label style="font-size:11.5px;color:var(--muted);font-weight:600">Freemium Cap / Day</label>' +
        '<input type="number" class="prem-limit-in" data-prem-limit-in="1" min="1" max="100" value="' + esc(ps.dailyFreeMatchLimit) + '">' +
        '<button type="button" class="btn primary" data-prem-limit-save="1">Save Limit</button>' +
      '</div>' +
    '</div>' +
    '<div class="kv-grid">' +
      kv('Mode', on ? 'Enforced (' + ps.dailyFreeMatchLimit + '/day free)' : 'Closed (All Unlimited)') +
      kv('Premium Accounts', fmtNum(ps.premiumAccounts || 0)) +
      kv('Freemium Accounts', fmtNum(ps.freemiumAccounts || 0)) +
      kv('Freemium At Cap Today', fmtNum(ps.atCapToday || 0) + (ps.day ? ' (' + ps.day + ' UTC)' : '')) +
      kv('Matches Logged Today', fmtNum(ps.matchesTodayTotal || 0)) +
    '</div>' +
  '</div>';
}

function drawFunnelSteps(steps) {
  return (steps || []).map((s) =>
    '<div class="funnel-step"><span style="font-weight:600">' + esc(s.label) + '</span><div class="funnel-track"><div class="funnel-fill" style="width:' + Math.max(2, s.overallRate) + '%">' + s.overallRate + '%</div></div><span class="num">' + fmtNum(s.count) + ' (' + s.stepRate + '%)</span><span class="num" style="color:' + (s.dropoff > 0 ? 'var(--red)' : 'var(--dim)') + '">-' + fmtNum(s.dropoff) + '</span></div>'
  ).join('');
}

function acctTypeBadge(t) {
  if (t === 'clerk') return '<span class="badge ok">CLERK</span>';
  if (t === 'local') return '<span class="badge info">LOCAL</span>';
  return '<span class="badge muted">GUEST</span>';
}

function botBadgeHtml(p) {
  if (!p) return '';
  if (p.botStatus === 'bot') {
    return '<span class="badge crit" style="margin-left:6px;vertical-align:middle" title="' + esc(p.botSummary || 'Confirmed bot') + '">BOT</span>';
  }
  if (p.botStatus === 'suspected') {
    return '<span class="badge warn" style="margin-left:6px;vertical-align:middle" title="' + esc(p.botSummary || 'Likely automated guest') + '">BOT · LIKELY</span>';
  }
  return '';
}

function acctStateLabel(s) {
  const map = {
    guest_browsing: 'Guest · Browsing',
    guest_playing: 'Guest · Playing',
    registered_unverified: 'Unverified',
    verified_idle: 'Verified · Idle',
    verified_active: 'Verified · Active',
    ranked_competitor: 'Ranked Competitor',
    dormant: 'Dormant (7–13d)',
    churned: 'Churned (14d+)',
    moderated: 'Moderated'
  };
  return map[s] || s || '—';
}

function renderAccountFunnelBlock(af) {
  if (!af) return '';
  const sm = af.summary || {};
  const stateItems = (af.byState || []).map((s) => ({ label: s.label, count: s.count }));
  return '<div class="card" style="border-color:rgba(245,166,35,.32);margin-bottom:14px">' +
      '<div class="card-h"><h3>Account Types &amp; States Funnel</h3><small>Guest → Account → Verified → Ranked · ' + sm.guestToAccountPct + '% conversion · ' + sm.clerkShareOfAccountsPct + '% Clerk</small></div>' +
      '<div class="kv-grid" style="margin-bottom:14px">' +
        kv('Guests (No Account)', fmtNum(sm.guestCount) + ' (' + (100 - (sm.guestToAccountPct || 0)).toFixed(1) + '%)') +
        kv('Clerk Accounts', fmtNum(sm.clerkCount) + ' (' + sm.clerkShareOfAccountsPct + '% of accts)') +
        kv('Legacy Local Accounts', fmtNum(sm.localCount)) +
        kv('Verified / Unverified', fmtNum(sm.verifiedCount) + ' / ' + fmtNum(sm.unverifiedCount) + ' (' + sm.accountToVerifiedPct + '%)') +
        kv('Sign-Up Start → Done', sm.signupStartToCompletePct + '%') +
        kv('Verified → Ranked', fmtNum(sm.rankedAccountCount) + ' (' + sm.verifiedToRankedPct + '%)') +
      '</div>' +
      '<div class="grid2">' +
        '<div><h4 style="margin:0 0 8px;font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em">Account Conversion Funnel</h4>' + drawFunnelSteps(af.steps) + '</div>' +
        '<div><h4 style="margin:0 0 8px;font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em">Account States Breakdown</h4>' + barList(stateItems, 'var(--cyan)') + '</div>' +
      '</div>' +
      '<div class="tbl-wrap" style="margin-top:12px"><table><thead><tr><th>Account Type</th><th class="num">Players</th><th class="num">Share</th><th class="num">Verified</th><th class="num">1+ Match</th><th class="num">Ranked</th><th class="num">Avg Matches</th><th class="num">Avg RP</th></tr></thead><tbody>' +
        (af.byType || []).map((t) =>
          '<tr><td>' + acctTypeBadge(t.id) + ' <b style="margin-left:6px">' + esc(t.label) + '</b></td><td class="num">' + fmtNum(t.count) + '</td><td class="num">' + t.sharePct + '%</td><td class="num">' + fmtNum(t.verified) + '</td><td class="num">' + fmtNum(t.activated) + '</td><td class="num">' + fmtNum(t.ranked) + '</td><td class="num">' + t.avgMatches + '</td><td class="num">' + (t.avgRp || '—') + '</td></tr>'
        ).join('') +
      '</tbody></table></div>' +
    '</div>';
}

function renderOverview(d) {
  const g = d.globalMetrics, rt = d.realtime, al = d.alerts;
  const hCls = al.healthScore >= 85 ? 'ok' : al.healthScore >= 65 ? 'warn' : 'crit';
  return '<div class="page-head"><div><h2>Executive Command Overview &amp; Live Activity</h2><p>Domains 2 (Global Metrics), 3 (Real-Time Activity), and 25 (Automated Intelligence &amp; 36 Alert Rules)</p></div>' +
    '<span class="badge ' + hCls + '">Daily Health: ' + al.healthScore + '/100 · ' + esc(al.dailySummary.status) + '</span></div>' +

    renderPremiumControlCard(d) +

    '<div class="card" style="border-color:rgba(56,189,248,.35);background:linear-gradient(135deg,rgba(16,25,35,.98),rgba(13,26,38,.95))">' +
      '<div class="card-h"><h3>Automated Daily &amp; Weekly Health Digest</h3><small>' + esc(al.dailySummary.date) + ' · Week ' + esc(al.weeklySummary.week) + '</small></div>' +
      '<div style="font-size:13.5px;font-weight:600;margin-bottom:8px">' + esc(al.dailySummary.headline) + '</div>' +
      '<div class="kv-grid">' +
        kv('Weekly Active (WAU)', fmtNum(al.weeklySummary.wau) + ' (' + (al.weeklySummary.weeklyGrowthRate >= 0 ? '+' : '') + al.weeklySummary.weeklyGrowthRate + '%)') +
        kv('Day-7 Retention', al.weeklySummary.d7Retention + '%') +
        kv('Weekly Churn', al.weeklySummary.weeklyChurnRate + '%') +
        kv('Top Map / Weapon', al.weeklySummary.topMap + ' · ' + al.weeklySummary.topWeapon) +
        kv('Weekly Revenue', fmtUsd(al.weeklySummary.weeklyRevenueUsd)) +
      '</div></div>' +

    '<div class="kpi-grid">' +
      kpi('Registered Users', fmtNum(g.totalRegisteredUsers), 'All profiles: ' + fmtNum(g.totalProfiles)) +
      kpi('Activated Players', fmtNum(g.totalActivatedPlayers), g.registeredToActivatedRate + '% reg→active', 'cyan') +
      kpi('Free / Premium', fmtNum(g.totalFreePlayers) + ' / ' + fmtNum(g.totalPremiumPlayers), 'Paid share ' + d.monetization.conversion.lifetime + '%') +
      kpi('DAU / WAU / MAU', fmtNum(g.dau) + ' / ' + fmtNum(g.wau) + ' / ' + fmtNum(g.mau), 'Stickiness ' + g.dauMauRatio + '%', 'ok') +
      kpi('DAU/WAU · WAU/MAU', g.dauWauRatio + '% · ' + g.wauMauRatio + '%', 'Avg age ' + g.avgAccountAgeDays + 'd') +
      kpi('Growth D / W / M', (g.dailyGrowthRate >= 0 ? '+' : '') + g.dailyGrowthRate + '% / ' + g.weeklyGrowthRate + '% / ' + g.monthlyGrowthRate + '%', 'New 24h: ' + g.dailyNewRegistrations) +
      kpi('Returning / Reactiv.', fmtNum(g.dailyReturning) + ' / ' + fmtNum(g.dailyReactivated), 'Lost today: ' + g.dailyLost) +
      kpi('Live CCU / Peak', fmtNum(rt.currentlyOnline) + ' / ' + fmtNum(rt.peakConcurrent), 'Avg ' + rt.avgConcurrent + ' · Min ' + rt.minConcurrent, 'warn') +
    '</div>' +

    renderAccountFunnelBlock(d.accountFunnel || d.onboarding?.accountFunnel) +

    '<div class="grid2">' +
      '<div class="card"><div class="card-h"><h3>Real-Time Activity Breakdown (Domain 3)</h3><small>Live MatchHub Presence</small></div>' +
        '<div class="kv-grid">' +
          kv('Online Now', fmtNum(rt.currentlyOnline)) +
          kv('In-Match Playing', fmtNum(rt.currentlyPlaying)) +
          kv('Matchmaking Queue', fmtNum(rt.currentlyMatchmaking)) +
          kv('Spectating', fmtNum(rt.currentlySpectating)) +
          kv('Browsing Menus', fmtNum(rt.currentlyMenus)) +
          kv('Private Lobbies', fmtNum(rt.currentlyPrivateLobbies)) +
          kv('Tutorials Active', fmtNum(rt.currentlyTutorials)) +
          kv('Inactive / AFK', fmtNum(rt.currentlyAfk)) +
          kv('Active Matches', fmtNum(rt.activeMatches)) +
          kv('Available MM Pool', fmtNum(rt.availableMatchmakingPop)) +
          kv('Most Active Hours', (rt.mostActiveHours || []).map((h) => h.label).join(', ') || '—') +
          kv('Least Active Hours', (rt.leastActiveHours || []).map((h) => h.label).join(', ') || '—') +
        '</div></div>' +
      '<div class="card"><div class="card-h"><h3>Automated Intelligence &amp; Alerts (36 Rules)</h3><small>' + al.criticalCount + ' critical · ' + al.warningCount + ' warning</small></div>' +
        (al.items.length ? al.items.map((a) =>
          '<div class="alert-item ' + a.severity + '"><div><span class="badge ' + a.severity + '">' + esc(a.category) + '</span> <b style="margin-left:5px">' + esc(a.title) + '</b><div style="color:var(--muted);font-size:11.5px;margin-top:3px">' + esc(a.detail) + '</div></div><span class="mono" style="font-weight:800">' + esc(a.metric) + '</span></div>'
        ).join('') : '<div class="empty">All 36 automated health rules nominal — zero active alerts.</div>') +
      '</div></div>' +

    '<div class="grid2">' +
      '<div class="card"><div class="card-h"><h3>Sessions &amp; Activity Trend</h3><small>Range: ' + esc(d.range.toUpperCase()) + '</small></div>' + svgLineChart(d.timeseries, 'label', 'sessions', '#38bdf8') + '</div>' +
      '<div class="card"><div class="card-h"><h3>Concurrent Users by Hour (UTC)</h3><small>Peak CCU per hour</small></div>' + svgBars(rt.byHour, 'label', 'peak', '#f5a623') + '</div>' +
    '</div>' +

    '<div class="grid3">' +
      '<div class="card"><div class="card-h"><h3>Active Players by Country</h3></div>' + barList(g.activeByCountry) + '</div>' +
      '<div class="card"><div class="card-h"><h3>Active Players by Device</h3></div>' + barList(g.activeByDevice) + '</div>' +
      '<div class="card"><div class="card-h"><h3>Active Players by Version</h3></div>' + barList(g.activeByVersion) + '</div>' +
    '</div>';
}

function renderOnboarding(d) {
  const ob = d.onboarding, m = ob.metrics;
  return '<div class="page-head"><div><h2>Onboarding &amp; Activation Funnel</h2><p>Domain 7 · Acquisition, account types &amp; states, registration, verification, and early match activation metrics</p></div></div>' +
    '<div class="kpi-grid">' +
      kpi('Game Opened', fmtNum(m.gameOpened), 'Landing: ' + fmtNum(m.landingViewed)) +
      kpi('Reg Started / Done', fmtNum(m.regStarted) + ' / ' + fmtNum(m.regCompleted), 'Abandoned: ' + fmtNum(m.regAbandoned), 'cyan') +
      kpi('Email Verified', fmtNum(m.emailVerified), 'First login: ' + fmtNum(m.firstLogin)) +
      kpi('1+ Match Completed', m.pctCompleted1Match + '%', fmtNum(m.firstMatchCompleted) + ' players', 'ok') +
      kpi('5+ / 10+ Matches', m.pctCompleted5Matches + '% / ' + m.pctCompleted10Matches + '%', '5th: ' + m.fifthMatchCompleted + ' · 10th: ' + m.tenthMatchCompleted) +
      kpi('1st Match Won / Lost', fmtNum(m.firstMatchWon) + ' / ' + fmtNum(m.firstMatchLost), 'Abandoned: ' + m.firstMatchAbandoned) +
      kpi('Time Reg → 1st Match', fmtDur(m.avgTimeRegToFirstMatchSec), 'To activation: ' + fmtDur(m.avgTimeRegToActivationSec)) +
      kpi('1st Session Avg', fmtDur(m.avgFirstSessionDurationSec), m.avgFirstSessionMatchCount + ' matches/1st sess') +
    '</div>' +
    renderAccountFunnelBlock(d.accountFunnel || ob.accountFunnel) +
    '<div class="grid2">' +
      '<div class="card"><div class="card-h"><h3>Full 9-Stage Onboarding &amp; Milestone Funnel</h3><small>Step Rate &amp; Drop-off</small></div>' + drawFunnelSteps(ob.stages) + '</div>' +
      '<div class="card"><div class="card-h"><h3>Session Core Conversion Funnel</h3><small>Single-session progression</small></div>' + drawFunnelSteps(ob.core6) + '</div>' +
    '</div>' +
    '<div class="card"><div class="card-h"><h3>Tutorial &amp; Early Matchmaking Telemetry</h3></div>' +
      '<div class="kv-grid">' +
        kv('Tutorial Started', fmtNum(m.tutStarted)) + kv('Tutorial Completed', fmtNum(m.tutCompleted)) +
        kv('Tutorial Skipped', fmtNum(m.tutSkipped)) + kv('Tutorial Abandoned', fmtNum(m.tutAbandoned)) +
        kv('Tutorial Completion Rate', m.tutCompletionRate + '%') + kv('Avg Tutorial Time', fmtDur(m.tutCompletionTimeSec)) +
        kv('1st Queue Started', fmtNum(m.firstQueueStarted)) + kv('1st Queue Cancelled', fmtNum(m.firstQueueCancelled)) +
        kv('1st Match Found', fmtNum(m.firstMatchFound)) + kv('2nd / 3rd Match Done', m.secondMatchCompleted + ' / ' + m.thirdMatchCompleted) +
        kv('1st Ranked Match', fmtNum(m.firstRanked)) + kv('Time Between 1st & 2nd', fmtDur(m.avgTimeBetween1stAnd2ndSec)) +
      '</div></div>';
}

function renderRetention(d) {
  const r = d.retention;
  const heat = (v) => {
    const bg = v >= 50 ? 'rgba(52,211,153,.32)' : v >= 25 ? 'rgba(56,189,248,.26)' : v > 0 ? 'rgba(245,166,35,.22)' : 'rgba(255,255,255,.04)';
    return '<span class="heat-cell" style="background:' + bg + '">' + v + '%</span>';
  };
  const sliceTable = (title, rows) =>
    '<div class="card"><div class="card-h"><h3>' + esc(title) + '</h3></div><div class="tbl-wrap"><table><thead><tr><th>Segment</th><th class="num">Players</th><th class="num">D1</th><th class="num">D7</th><th class="num">D30</th></tr></thead><tbody>' +
    (rows && rows.length ? rows.map((x) => '<tr><td><b>' + esc(x.label) + '</b></td><td class="num">' + fmtNum(x.players) + '</td><td class="num">' + heat(x.d1) + '</td><td class="num">' + heat(x.d7) + '</td><td class="num">' + heat(x.d30) + '</td></tr>').join('') : '<tr><td colspan="5" class="empty">Accumulating cohort age…</td></tr>') +
    '</tbody></table></div></div>';

  return '<div class="page-head"><div><h2>Retention &amp; Cohort Analytics</h2><p>Domain 5 · All 33 D1–D180, rolling, cohort, behavioral, and post-event retention metrics</p></div></div>' +
    '<div class="kpi-grid">' +
      kpi('D1 / D2 / D3', (r.days.d1?.rate ?? 0) + '% / ' + (r.days.d2?.rate ?? 0) + '% / ' + (r.days.d3?.rate ?? 0) + '%', 'Exact day returns', 'cyan') +
      kpi('D7 / D14 / D21', (r.days.d7?.rate ?? 0) + '% / ' + (r.days.d14?.rate ?? 0) + '% / ' + (r.days.d21?.rate ?? 0) + '%', 'Weekly rolling: ' + r.weeklyRetention + '%', 'ok') +
      kpi('D30 / D60 / D90 / D180', (r.days.d30?.rate ?? 0) + '% / ' + (r.days.d60?.rate ?? 0) + '% / ' + (r.days.d90?.rate ?? 0) + '% / ' + (r.days.d180?.rate ?? 0) + '%', 'Monthly rolling: ' + r.monthlyRetention + '%') +
      kpi('Free vs Premium D7', r.freeRetention + '% vs ' + r.premiumRetention + '%', '7-day rolling') +
      kpi('After 1st Win / Loss', r.afterFirstWin + '% / ' + r.afterFirstLoss + '%', '7-day post-match') +
      kpi('After Promo / Demotion', r.afterPromotion + '% / ' + r.afterDemotion + '%', 'Rank impact') +
      kpi('After 1st Purchase', r.afterFirstPurchase + '%', 'Reactivated: ' + r.reactivatedRetention + '%') +
    '</div>' +
    '<div class="grid2">' +
      '<div class="card"><div class="card-h"><h3>Rolling Retention Curve (D1 → D180)</h3></div>' + svgLineChart(r.rolling.map((x) => ({ label: 'D' + x.day, rate: x.rate })), 'label', 'rate', '#34d399') + '</div>' +
      '<div class="card"><div class="card-h"><h3>Registration Cohort Matrix</h3><small>Weekly cohorts</small></div><div class="tbl-wrap"><table><thead><tr><th>Cohort Week</th><th class="num">Size</th><th class="num">D1</th><th class="num">D7</th><th class="num">D14</th><th class="num">D30</th></tr></thead><tbody>' +
        (r.registrationCohorts.length ? r.registrationCohorts.map((c) => '<tr><td class="mono">' + esc(c.cohort) + '</td><td class="num">' + c.size + '</td><td class="num">' + heat(c.d1) + '</td><td class="num">' + heat(c.d7) + '</td><td class="num">' + heat(c.d14) + '</td><td class="num">' + heat(c.d30) + '</td></tr>').join('') : '<tr><td colspan="6" class="empty">No cohorts yet.</td></tr>') +
      '</tbody></table></div></div>' +
    '</div>' +
    '<div class="grid3">' +
      sliceTable('Retention by Country', r.byCountry) +
      sliceTable('Retention by Device', r.byDevice) +
      sliceTable('Retention by Rank', r.byRank) +
    '</div>' +
    '<div class="grid3">' +
      sliceTable('Retention by Matches Played', r.byMatchesPlayed) +
      sliceTable('Retention by Cumulative Playtime', r.byCumulativePlaytime) +
      sliceTable('Retention by Game Version', r.byVersion) +
    '</div>';
}

function renderChurn(d) {
  const c = d.churn;
  return '<div class="page-head"><div><h2>Churn &amp; Player Risk Intelligence</h2><p>Domain 6 · All 19 Churn KPIs + All 33 Automated Early Churn Signals</p></div></div>' +
    '<div class="kpi-grid">' +
      kpi('Daily / Weekly / Monthly Churn', c.dailyChurnRate + '% / ' + c.weeklyChurnRate + '% / ' + c.monthlyChurnRate + '%', c.churnedCount + ' churned (14d+)', c.monthlyChurnRate >= 30 ? 'crit' : '') +
      kpi('At-Risk / Dormant', fmtNum(c.atRiskCount) + ' / ' + fmtNum(c.dormantCount), 'Dormant = 7–13d inactive', c.atRiskCount > 0 ? 'warn' : 'ok') +
      kpi('Free / Premium Churn', c.freeChurnRate + '% / ' + c.premiumChurnRate + '%', 'Core: ' + c.coreChurnRate + '% · New: ' + c.newPlayerChurnRate + '%') +
      kpi('Avg Player Lifespan', c.avgPlayerLifespanDays + 'd', 'Avg days inactive: ' + c.avgDaysSinceLastActivity + 'd') +
      kpi('Before Churn Avg', c.avgMatchesBeforeChurn + ' matches', fmtDur(c.avgPlaytimeBeforeChurnSec) + ' playtime') +
      kpi('Reactivation Rate', c.reactivationRate + '%', 'Avg time back: ' + c.avgTimeUntilReactivationDays + 'd', 'ok') +
    '</div>' +
    '<div class="grid2">' +
      '<div class="card"><div class="card-h"><h3>High-Risk Player Watchlist</h3><small>Click player to open Inspector</small></div><div class="tbl-wrap"><table><thead><tr><th>Player</th><th>Rank</th><th>Segment</th><th class="num">Inactive</th><th class="num">Risk</th><th>Triggered Signals</th></tr></thead><tbody>' +
        (c.watchlist.length ? c.watchlist.map((w) =>
          '<tr class="click" data-open-player="' + esc(w.key) + '"><td><b>' + esc(w.name) + '</b></td><td style="color:' + esc(w.rankColor) + '">' + esc(w.rankLabel) + '</td><td><span class="badge muted">' + esc(w.segment) + '</span></td><td class="num">' + w.daysSinceLast + 'd</td><td class="num"><span class="badge ' + (w.riskScore >= 50 ? 'crit' : 'warn') + '">' + w.riskScore + '</span></td><td style="font-size:11px;color:var(--muted)">' + esc(w.signalLabels.slice(0, 3).join(', ')) + '</td></tr>'
        ).join('') : '<tr><td colspan="6" class="empty">No at-risk players flagged.</td></tr>') +
      '</tbody></table></div></div>' +
      '<div class="card"><div class="card-h"><h3>All 33 Churn Signal Detectors</h3><small>Live affected player counts</small></div><div class="tbl-wrap" style="max-height:420px;overflow-y:auto"><table><thead><tr><th>#</th><th>Churn Signal</th><th>Severity</th><th class="num">Affected</th></tr></thead><tbody>' +
        c.signals.map((s, i) => '<tr><td class="mono" style="color:var(--dim)">' + (i + 1) + '</td><td>' + esc(s.label) + '</td><td><span class="badge ' + s.severity + '">' + s.severity.toUpperCase() + '</span></td><td class="num"><b>' + fmtNum(s.affectedPlayers) + '</b></td></tr>').join('') +
      '</tbody></table></div></div>' +
    '</div>' +
    '<div class="grid3">' +
      '<div class="card"><div class="card-h"><h3>Last Action Before Churn</h3></div>' + barList(c.lastActionBeforeChurn) + '</div>' +
      '<div class="card"><div class="card-h"><h3>Last Match Result Before Churn</h3></div>' + barList(c.lastMatchResultBeforeChurn) + '</div>' +
      '<div class="card"><div class="card-h"><h3>Churn by Rank</h3></div>' + barList(c.byRank.map((x) => ({ label: x.label, count: x.churnRate })), '%') + '</div>' +
    '</div>';
}

function renderEngagement(d) {
  const pt = d.playtime, seg = d.segments;
  return '<div class="page-head"><div><h2>Playtime, Sessions &amp; Player Segmentation</h2><p>Domains 4 (All 33 Playtime &amp; Session Metrics) and 8 (All 27 Engagement Segments)</p></div></div>' +
    '<div class="kpi-grid">' +
      kpi('Lifetime Playtime', fmtDur(pt.lifetimePlaytimeSec), 'Gameplay: ' + fmtDur(pt.lifetimeGameplaySec), 'cyan') +
      kpi('Queue / Menu / AFK', fmtDur(pt.lifetimeQueueSec) + ' / ' + fmtDur(pt.lifetimeMenuSec) + ' / ' + fmtDur(pt.lifetimeInactiveSec), 'Time allocation') +
      kpi('Avg / Median Session', fmtDur(pt.avgSessionDurationSec) + ' / ' + fmtDur(pt.medianSessionDurationSec), 'Min ' + fmtDur(pt.shortestSessionSec) + ' · Max ' + fmtDur(pt.longestSessionSec)) +
      kpi('Sessions D / W / M', pt.sessionsPerDay + ' / ' + pt.sessionsPerWeek + ' / ' + pt.sessionsPerMonth, 'Total in range: ' + fmtNum(pt.totalSessions)) +
      kpi('Matches / Session', pt.matchesPerSession, 'No-match sess: ' + pt.sessionsWithoutMatchPct + '%') +
      kpi('Streak Avg / Longest', pt.avgCurrentStreakDays + 'd / ' + pt.longestStreakDays + 'd', '% active days: ' + pt.avgPctDaysActiveSinceReg + '%', 'ok') +
      kpi('Playtime Trend', (pt.playtimeTrendPct >= 0 ? '+' : '') + pt.playtimeTrendPct + '%', 'Weekday ' + pt.weekdayVsWeekend.weekdayPct + '% · Wknd ' + pt.weekdayVsWeekend.weekendPct + '%') +
      kpi('Avg Days to Core', seg.avgDaysToCore + 'd', 'Avg gap between sess: ' + fmtDur(pt.avgTimeBetweenSessionsSec)) +
    '</div>' +
    '<div class="grid2">' +
      '<div class="card"><div class="card-h"><h3>Preferred Playing Hours (UTC)</h3></div>' + svgBars(pt.hourlyDistribution, 'label', 'sessions', '#38bdf8') + '</div>' +
      '<div class="card"><div class="card-h"><h3>Activity by Day of Week</h3></div>' + svgBars(pt.dailyDistribution, 'label', 'sessions', '#a78bfa') + '</div>' +
    '</div>' +
    '<div class="card"><div class="card-h"><h3>All 21 Engagement Segments Matrix (Domain 8)</h3><small>Playtime, retention, conversion &amp; revenue per segment</small></div><div class="tbl-wrap"><table><thead><tr><th>Segment</th><th class="num">Players</th><th class="num">Share</th><th class="num">Avg Playtime</th><th class="num">7d Active</th><th class="num">Prem Conv</th><th class="num">Revenue</th></tr></thead><tbody>' +
      seg.rows.map((s) => '<tr><td><b>' + esc(s.label) + '</b></td><td class="num">' + fmtNum(s.count) + '</td><td class="num">' + s.sharePct + '%</td><td class="num">' + fmtDur(s.avgPlaytimeSec) + '</td><td class="num">' + s.retentionPct + '%</td><td class="num">' + s.premiumConversionPct + '%</td><td class="num">' + fmtUsd(s.revenueUsd) + '</td></tr>').join('') +
    '</tbody></table></div></div>' +
    '<div class="grid3">' +
      '<div class="card"><div class="card-h"><h3>Segment Progression Transitions</h3></div>' + barList(seg.transitions.map((t) => ({ label: t.from + ' → ' + t.to, count: t.ratePct })), '%') + '</div>' +
      '<div class="card"><div class="card-h"><h3>Time Spent per Page (sec)</h3></div>' + barList(pt.timePerPage, 's') + '</div>' +
      '<div class="card"><div class="card-h"><h3>Session Ending Reasons</h3></div>' + barList(pt.sessionEndReasons) + '</div>' +
    '</div>';
}

function renderPlayers(d) {
  const f = S.playerFilter;
  const ps = d.premiumSystem || { enabled: true, dailyFreeMatchLimit: 6 };
  const allPlayers = d.players || [];
  const totalBots = allPlayers.filter((p) => p.isBot).length;
  const totalHumans = Math.max(0, allPlayers.length - totalBots);
  const totalPrem = allPlayers.filter((p) => p.isPremium || p.tierStatus === 'premium').length;
  const rows = allPlayers.filter((p) => {
    if (f.q && !(p.name + ' ' + p.key + ' ' + p.country + ' ' + p.rankLabel + ' ' + (p.botLabel || '') + ' ' + (p.botStatus || '') + ' ' + (p.botSummary || '')).toLowerCase().includes(f.q.toLowerCase())) return false;
    if (f.seg && p.segment !== f.seg) return false;
    if (f.rank && p.rankId !== f.rank) return false;
    const isPrem = !!(p.isPremium || p.tierStatus === 'premium');
    if (f.tier === 'premium' && !isPrem) return false;
    if (f.tier === 'freemium' && isPrem) return false;
    if (f.tier === 'at_cap' && !p.atDailyCap) return false;
    if (f.acctType && (p.accountType || (p.hasAccount ? 'local' : 'guest')) !== f.acctType) return false;
    if (f.acctState && p.accountState !== f.acctState) return false;
    if (f.bot === 'human' && p.isBot) return false;
    if (f.bot === 'any_bot' && !p.isBot) return false;
    if (f.bot === 'bot' && p.botStatus !== 'bot') return false;
    if (f.bot === 'suspected' && p.botStatus !== 'suspected') return false;
    return true;
  }).sort((a, b) => (b[f.sort] || 0) - (a[f.sort] || 0));

  return '<div class="page-head"><div><h2>Players Directory &amp; Deep Inspector</h2><p>Domains 1 (20 Player Info), 9 (45 Gameplay Stats), 16 (21 Financial), and 24 (47 Timeline Events) — Toggle Premium inline or click any row to inspect</p></div>' +
      '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">' +
        '<span class="badge purple">◆ ' + fmtNum(totalPrem) + ' Premium</span>' +
        '<span class="badge ok">' + fmtNum(totalHumans) + ' Humans</span>' +
        '<span class="badge ' + (totalBots ? 'warn' : 'muted') + '">' + fmtNum(totalBots) + ' Bots</span>' +
      '</div></div>' +
    '<div class="filters">' +
      '<input id="pl-q" class="input" placeholder="Search callsign, key, country, bot…" value="' + esc(f.q) + '">' +
      '<select id="pl-tier" class="btn"><option value="">All Tiers</option>' +
        [['premium', 'Premium Accounts'], ['freemium', 'Freemium Accounts'], ['at_cap', 'At Daily Cap (' + ps.dailyFreeMatchLimit + '/' + ps.dailyFreeMatchLimit + ')']].map(([k, l]) => '<option value="' + k + '"' + (f.tier === k ? ' selected' : '') + '>' + l + '</option>').join('') +
      '</select>' +
      '<select id="pl-bot" class="btn"><option value="">All Traffic</option>' +
        [['human', 'Humans Only'], ['any_bot', 'Bots & Likely Bots'], ['bot', 'Confirmed Bots'], ['suspected', 'Likely Bots (Guests)']].map(([k, l]) => '<option value="' + k + '"' + (f.bot === k ? ' selected' : '') + '>' + l + '</option>').join('') +
      '</select>' +
      '<select id="pl-acct-type" class="btn"><option value="">All Account Types</option>' +
        [['clerk', 'Clerk Account'], ['local', 'Legacy Local'], ['guest', 'Guest']].map(([k, l]) => '<option value="' + k + '"' + (f.acctType === k ? ' selected' : '') + '>' + l + '</option>').join('') +
      '</select>' +
      '<select id="pl-acct-state" class="btn"><option value="">All Account States</option>' +
        ['guest_browsing', 'guest_playing', 'registered_unverified', 'verified_idle', 'verified_active', 'ranked_competitor', 'dormant', 'churned', 'moderated'].map((s) => '<option value="' + s + '"' + (f.acctState === s ? ' selected' : '') + '>' + acctStateLabel(s) + '</option>').join('') +
      '</select>' +
      '<select id="pl-seg" class="btn"><option value="">All Segments</option>' +
        ['registered_never_played', 'trial', 'casual', 'engaged', 'core', 'power'].map((s) => '<option value="' + s + '"' + (f.seg === s ? ' selected' : '') + '>' + s + '</option>').join('') +
      '</select>' +
      '<select id="pl-rank" class="btn"><option value="">All Ranks</option>' +
        ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'apex'].map((r) => '<option value="' + r + '"' + (f.rank === r ? ' selected' : '') + '>' + r.toUpperCase() + '</option>').join('') +
      '</select>' +
      '<select id="pl-sort" class="btn">' +
        [['rp', 'Sort: RP'], ['matchesToday', 'Sort: Today Matches'], ['matches', 'Sort: Matches'], ['kd', 'Sort: K/D'], ['playtimeSec', 'Sort: Playtime'], ['riskScore', 'Sort: Churn Risk'], ['lastSeen', 'Sort: Last Seen']].map(([k, l]) => '<option value="' + k + '"' + (f.sort === k ? ' selected' : '') + '>' + l + '</option>').join('') +
      '</select>' +
    '</div>' +
    '<div class="card"><div class="tbl-wrap"><table><thead><tr><th>Player</th><th>Account &amp; State</th><th>Premium</th><th class="num">Today</th><th>Rank / RP</th><th>Segment</th><th class="num">Matches</th><th class="num">W-L (WR)</th><th class="num">K/D</th><th class="num">Playtime</th><th class="num">Risk</th><th>Geo / Device</th><th>Last Seen</th></tr></thead><tbody>' +
      (rows.length ? rows.map((p) => {
        const aType = p.accountType || (p.hasAccount ? 'local' : 'guest');
        const isPrem = !!(p.isPremium || p.tierStatus === 'premium');
        const usedToday = Number(p.matchesToday) || 0;
        const dm = p.dailyMatches || {};
        const todayCell = dm.unlimited
          ? '<span class="badge ' + (isPrem ? 'purple' : 'ok') + '">' + usedToday + ' / ∞</span>'
          : '<span class="badge ' + (p.atDailyCap ? 'crit' : usedToday >= Math.max(1, ps.dailyFreeMatchLimit - 1) ? 'warn' : 'muted') + '">' + usedToday + ' / ' + ps.dailyFreeMatchLimit + '</span>';
        return '<tr class="click" data-open-player="' + esc(p.key) + '">' +
          '<td><b>' + esc(p.name) + '</b>' + (isPrem ? ' <span class="badge purple">PREM</span>' : '') + botBadgeHtml(p) + '<div class="mono" style="font-size:10.5px;color:var(--dim)">' + esc(p.shortKey) + (p.online ? ' · <span style="color:var(--ok)">ONLINE</span>' : '') + '</div></td>' +
          '<td>' + acctTypeBadge(aType) + '<div style="font-size:10.5px;color:var(--muted);margin-top:3px">' + esc(acctStateLabel(p.accountState)) + '</div></td>' +
          '<td data-stop-row="1">' +
            '<label class="sw sm" title="Toggle Premium membership for ' + esc(p.name) + '">' +
              '<input type="checkbox" data-row-prem="' + esc(p.key) + '"' + (isPrem ? ' checked' : '') + '>' +
              '<span class="sw-track"></span>' +
            '</label>' +
          '</td>' +
          '<td class="num">' + todayCell + '</td>' +
          '<td><b style="color:' + esc(p.rankColor) + '">' + esc(p.rankLabel) + '</b><div class="mono" style="font-size:11px">' + p.rp + ' RP</div></td>' +
          '<td><span class="badge info">' + esc(p.segment) + '</span></td>' +
          '<td class="num">' + p.matches + '</td>' +
          '<td class="num">' + p.wins + '-' + p.losses + ' (' + p.winRate + '%)</td>' +
          '<td class="num">' + p.kd + '</td>' +
          '<td class="num">' + fmtDur(p.playtimeSec) + '</td>' +
          '<td class="num"><span class="badge ' + (p.riskScore >= 50 ? 'crit' : p.riskScore >= 25 ? 'warn' : 'ok') + '">' + p.riskScore + '</span></td>' +
          '<td>' + esc(p.country) + ' · ' + esc(p.device) + '</td>' +
          '<td style="color:var(--muted)">' + fmtAgo(p.lastSeen) + '</td>' +
        '</tr>';
      }).join('') : '<tr><td colspan="13" class="empty">No matching players.</td></tr>') +
    '</tbody></table></div></div>';
}

function renderCompetitive(d) {
  const rk = d.ranked, mm = d.matchmaking;
  return '<div class="page-head"><div><h2>Matches, Ranked &amp; Matchmaking</h2><p>Domains 10 (45-Field Match Telemetry), 11 (40 Ranked Metrics), and 12 (31 Matchmaking Metrics)</p></div></div>' +
    '<div class="kpi-grid">' +
      kpi('Avg / Peak / Low RP', rk.avgRating + ' / ' + rk.peakRatingGlobal + ' / ' + rk.lowestRatingGlobal, 'Inflation +' + rk.ratingInflation + ' / Defl -' + rk.ratingDeflation) +
      kpi('Avg Gain / Loss RP', '+' + rk.avgRatingGainedPerWin + ' / -' + rk.avgRatingLostPerLoss, 'Promos ' + rk.totalPromotions + ' · Demos ' + rk.totalDemotions, 'cyan') +
      kpi('Ranked Participation', rk.rankedParticipationRate + '%', 'Season eligible: ' + rk.rewardEligibleCount + ' · Placements: ' + rk.placementCompletedCount) +
      kpi('MM Requests / Rate', fmtNum(mm.totalRequests) + ' (' + mm.matchRate + '%)', 'Cancel ' + mm.cancellationRate + '% · Fail ' + mm.failedRequests, 'ok') +
      kpi('Wait Avg / Med / P95', mm.avgWaitSec + 's / ' + mm.medianWaitSec + 's / ' + mm.p95WaitSec + 's', 'P90 ' + mm.p90WaitSec + 's · P99 ' + mm.p99WaitSec + 's · Max ' + mm.maxWaitSec + 's') +
      kpi('Fairness / Rating Diff', mm.fairnessScore + '/100', 'Avg diff ' + mm.avgOpponentRatingDiff + ' RP · Exp win ' + mm.expectedVsActualWinPct + '%') +
      kpi('Human vs Bot Ratio', mm.humanToHumanRatio + '% / ' + mm.humanToBotRatio + '%', 'Bot fallback ' + mm.botFallbackFrequency + '% · Repeat opp ' + mm.repeatedOpponentPct + '%') +
      kpi('Smurf / Manip Flags', rk.suspectedSmurfs + ' / ' + rk.suspectedRankManipulation, 'Improvement rate ' + rk.competitiveImprovementRate + '%', rk.suspectedSmurfs ? 'warn' : '') +
    '</div>' +
    '<div class="grid2">' +
      '<div class="card"><div class="card-h"><h3>Global Rank Distribution &amp; Performance (Domain 11)</h3></div><div class="tbl-wrap"><table><thead><tr><th>Tier</th><th class="num">Total</th><th class="num">Active 7d</th><th class="num">Win Rate</th><th class="num">Avg Matches</th><th class="num">Avg Playtime</th></tr></thead><tbody>' +
        rk.rankDistribution.map((t) => '<tr><td><b style="color:' + esc(t.color) + '">' + esc(t.name) + '</b></td><td class="num">' + t.count + '</td><td class="num">' + t.activePlayers + '</td><td class="num">' + t.winRate + '%</td><td class="num">' + t.avgMatches + '</td><td class="num">' + fmtDur(t.avgPlaytimeSec) + '</td></tr>').join('') +
      '</tbody></table></div></div>' +
      '<div class="card"><div class="card-h"><h3>Matchmaking Wait &amp; Rating Diff Distribution (Domain 12)</h3></div>' +
        '<div style="margin-bottom:10px;font-weight:700;font-size:11.5px;color:var(--muted)">OPPONENT RATING DIFFERENCE</div>' + barList(mm.ratingDiffDistribution) +
        '<div style="margin:12px 0 8px;font-weight:700;font-size:11.5px;color:var(--muted)">AVG WAIT BY MODE (SEC)</div>' + barList(mm.waitByMode.map((w) => ({ label: w.label, count: w.avgSec })), 's') +
      '</div>' +
    '</div>' +
    '<div class="card"><div class="card-h"><h3>Recent Matches Log (Domain 10 · Click any row for 45-Field Match Inspector)</h3><small>Live Rooms: ' + (d.realtime.liveMatches?.length || 0) + ' · Logged: ' + (d.recentMatches?.length || 0) + '</small></div><div class="tbl-wrap"><table><thead><tr><th>Match ID</th><th>Map</th><th>Mode</th><th>Score</th><th class="num">Rounds</th><th class="num">Duration</th><th class="num">Humans/Bots</th><th class="num">Frags</th><th class="num">RP Diff</th><th>Status</th><th>When</th></tr></thead><tbody>' +
      (d.recentMatches.length ? d.recentMatches.map((m) =>
        '<tr class="click" data-open-match="' + esc(m.id) + '"><td class="mono">' + esc(m.matchId) + '</td><td><b>' + esc(m.map) + '</b></td><td><span class="badge info">' + esc(m.mode) + '</span></td><td class="mono"><b>' + esc(m.score || '—') + '</b></td><td class="num">' + m.rounds + '</td><td class="num">' + fmtDur(m.durationSec) + '</td><td class="num">' + m.humans + ' / ' + m.bots + '</td><td class="num">' + m.totalFrags + '</td><td class="num">' + m.ratingDiff + '</td><td><span class="badge ' + (m.terminationReason === 'completed' ? 'ok' : 'warn') + '">' + esc(m.terminationReason) + '</span></td><td style="color:var(--muted)">' + fmtAgo(m.at) + '</td></tr>'
      ).join('') : '<tr><td colspan="11" class="empty">No completed matches logged yet in range.</td></tr>') +
    '</tbody></table></div></div>';
}

function renderMaps(d) {
  const b = d.balance;
  return '<div class="page-head"><div><h2>Map Analytics &amp; Gameplay Balancing</h2><p>Domains 13 (All 26 Map Metrics) and 14 (All 35 Mechanics, Weapons &amp; Balancing Metrics)</p></div></div>' +
    '<div class="kpi-grid">' +
      kpi('Strategy Diversity', b.strategyDiversityScore + '/100', 'Higher = healthier weapon spread', 'cyan') +
      kpi('Advantage → Win', b.advantageToVictoryPct + '%', 'Comeback prob: ' + b.comebackProbabilityPct + '%') +
      kpi('Avg APM / Decision', b.avgApm + ' APM', 'Decision: ' + b.avgDecisionTimeMs + 'ms') +
      kpi('C4 Plants / Defuses', b.objectives.plants + ' / ' + b.objectives.defuses, 'Defuse rate ' + b.objectives.defuseRate + '% · Deton: ' + b.objectives.detonations, 'warn') +
      kpi('Grenades (S/F/Frag)', b.grenades.smoke + ' / ' + b.grenades.flash + ' / ' + b.grenades.frag, 'Vehicles entered: ' + b.vehicles.enters) +
      kpi('Unbalanced Maps', String(b.unbalancedMaps.length), b.dominantMechanics.length ? 'Dominant: ' + b.dominantMechanics.join(', ') : 'No dominant weapons', b.unbalancedMaps.length ? 'warn' : 'ok') +
    '</div>' +
    '<div class="card"><div class="card-h"><h3>5-Map Complete Balance &amp; Stability Matrix (Domain 13)</h3></div><div class="tbl-wrap"><table><thead><tr><th>Map</th><th class="num">Matches (Share)</th><th class="num">Select / Reject</th><th class="num">Complete / Aband</th><th class="num">ATK / DEF Win</th><th class="num">Avg Match / Rd</th><th class="num">Plants / Def / Det</th><th class="num">Avg FPS</th><th class="num">Load ms</th><th class="num">Post-Map Ret</th></tr></thead><tbody>' +
      d.maps.map((m) =>
        '<tr><td><b>' + esc(m.map.toUpperCase()) + '</b></td><td class="num">' + m.matches + ' (' + m.sharePct + '%)</td><td class="num">' + m.selectionRate + '% / ' + m.rejectionRate + '%</td><td class="num">' + m.completionRate + '% / ' + m.abandonmentRate + '%</td><td class="num"><span class="badge ' + (Math.abs(m.atkWinPct - 50) >= 12 && m.rounds >= 5 ? 'warn' : 'ok') + '">' + m.atkWinPct + '% / ' + m.defWinPct + '%</span></td><td class="num">' + fmtDur(m.avgMatchDurationSec) + ' / ' + m.avgRoundSec + 's</td><td class="num">' + m.plants + ' / ' + m.defuses + ' / ' + m.detonations + '</td><td class="num">' + (m.avgFps || '—') + '</td><td class="num">' + (m.avgLoadTimeMs || '—') + '</td><td class="num">' + m.retentionAfterMapPct + '%</td></tr>'
      ).join('') +
    '</tbody></table></div></div>' +
    '<div class="card"><div class="card-h"><h3>Arsenal &amp; Mechanics Meta Balance (Domain 14)</h3></div><div class="tbl-wrap"><table><thead><tr><th>Weapon</th><th>Family</th><th class="num">Buys</th><th class="num">Pick Share</th><th class="num">Kills</th><th class="num">Kills / Buy</th><th>Balance Flag</th></tr></thead><tbody>' +
      b.weapons.map((w) => '<tr><td><b>' + esc(w.name) + '</b></td><td style="color:var(--muted)">' + esc(w.family) + '</td><td class="num">' + fmtNum(w.buys) + '</td><td class="num">' + w.selectionRate + '%</td><td class="num">' + fmtNum(w.kills) + '</td><td class="num">' + w.killPerBuy + '</td><td><span class="badge ' + (w.status === 'dominant' ? 'warn' : w.status === 'underutilized' ? 'info' : 'ok') + '">' + w.status.toUpperCase() + '</span></td></tr>').join('') +
    '</tbody></table></div></div>';
}

function renderMonetization(d) {
  const m = d.monetization, pr = d.progression;
  const bp = d.billingProvider || { provider: 'polar', configured: false, webhookConfigured: false, sandbox: false, priceLabel: '$4.99/mo', activeSubscribers: 0, webhookEventsProcessed: 0 };
  const bpCls = bp.configured && bp.webhookConfigured ? 'ok' : bp.configured ? 'warn' : 'muted';
  const bpState = bp.configured && bp.webhookConfigured
    ? (bp.sandbox ? 'POLAR.SH · SANDBOX LIVE' : 'POLAR.SH · LIVE')
    : bp.configured
      ? 'POLAR.SH · MISSING WEBHOOK SECRET'
      : 'POLAR.SH · AWAITING SECRETS';
  const whUrl = location.origin + '/api/webhooks/polar';
  return '<div class="page-head"><div><h2>Monetization, Subscriptions &amp; Economy</h2><p>Domains 15 (All 86 Financial, Conversion, Funnel &amp; Subscription Metrics) and 18 (All 31 Progression, Cosmetics &amp; Economy Metrics)</p></div></div>' +
    renderPremiumControlCard(d) +
    '<div class="card" style="border-color:rgba(56,189,248,.35)">' +
      '<div class="card-h"><div><h3>Polar.sh Billing Integration (' + esc(bp.priceLabel || '$4.99/mo') + ')</h3><small>Hosted Checkout, Customer Portal &amp; Standard Webhooks auto-syncing Premium accounts</small></div><span class="badge ' + bpCls + '">' + esc(bpState) + '</span></div>' +
      '<div class="kv-grid">' +
        kv('Checkout API', bp.configured ? (bp.sandbox ? 'Configured (Sandbox)' : 'Configured (Production)') : 'Token ' + (bp.hasAccessToken ? '✓' : '✗') + ' · Product ' + (bp.hasProductId ? '✓' : '✗')) +
        kv('Webhook Verification', bp.webhookConfigured ? 'Active (HMAC-SHA256)' : 'Missing POLAR_WEBHOOK_SECRET') +
        kv('Webhook Endpoint', whUrl) +
        kv('Active Polar Subscribers', fmtNum(bp.activeSubscribers || 0)) +
        kv('Webhooks Processed', fmtNum(bp.webhookEventsProcessed || 0)) +
      '</div>' +
    '</div>' +
    '<div class="kpi-grid">' +
      kpi('Lifetime Net / Gross', fmtUsd(m.revenue.lifetimeNet) + ' / ' + fmtUsd(m.revenue.lifetimeGross), 'Daily ' + fmtUsd(m.revenue.dailyRevenue) + ' · Monthly ' + fmtUsd(m.revenue.monthlyRevenue), 'ok') +
      kpi('MRR / ARR', fmtUsd(m.revenue.mrr) + ' / ' + fmtUsd(m.revenue.arr), 'Growth ' + m.revenue.growthRatePct + '%', 'cyan') +
      kpi('ARPU / ARPDAU / ARPPU', fmtUsd(m.revenue.arpu) + ' / ' + fmtUsd(m.revenue.arpdau) + ' / ' + fmtUsd(m.revenue.arppu), 'LTV ' + fmtUsd(m.revenue.ltv)) +
      kpi('Reg→Prem / Act→Prem', m.conversion.regToPremiumPct + '% / ' + m.conversion.activatedToPremiumPct + '%', 'D7: ' + m.conversion.d7 + '% · D30: ' + m.conversion.d30 + '%') +
      kpi('Active Subs / Renew', fmtNum(m.subscriptions.active) + ' (' + m.subscriptions.renewalRatePct + '%)', 'Cancelled ' + m.subscriptions.cancelled + ' · Churn ' + m.subscriptions.churnRatePct + '%') +
      kpi('Checkout Conv / Pay OK', m.funnel.checkoutConversionPct + '% / ' + m.funnel.paymentSuccessPct + '%', 'Refund ' + m.funnel.refundRatePct + '% · Chargeback ' + m.funnel.chargebackRatePct + '%') +
      kpi('Profile Customization', pr.profileCustomizationPct + '%', 'Cosmetic equips: ' + pr.cosmeticEquipsInRange, 'warn') +
      kpi('In-Game Currency Flow', '+' + fmtNum(pr.currencyEarned) + ' / -' + fmtNum(pr.currencySpent), 'Net ' + fmtNum(pr.currencyNetFlow) + ' · Infl ' + pr.economyInflationPct + '%') +
    '</div>' +
    '<div class="grid2">' +
      '<div class="card"><div class="card-h"><h3>Purchase Funnel &amp; Subscriptions (Domain 15)</h3></div><div class="kv-grid">' +
        kv('Offer Impressions', fmtNum(m.funnel.offerImpressions)) + kv('Premium Page Views', fmtNum(m.funnel.premiumViews)) +
        kv('Unique Prem Visitors', fmtNum(m.funnel.uniquePremiumVisitors)) + kv('Pricing Page Views', fmtNum(m.funnel.pricingViews)) +
        kv('Checkout Started / Done', m.funnel.checkoutStarted + ' / ' + m.funnel.checkoutCompleted) + kv('Checkout Abandoned', fmtNum(m.funnel.checkoutAbandoned)) +
        kv('Avg Transaction', fmtUsd(m.funnel.avgTransactionUsd)) + kv('Repeat Purchase Rate', m.funnel.repeatPurchasePct + '%') +
        kv('Top-10% Spender Share', m.revenue.topSpenderConcentrationPct + '%') + kv('Avg Sub Duration', m.subscriptions.avgDurationDays + 'd') +
        kv('M1 / M3 / M6 / M12 Renew', m.subscriptions.m1RenewalPct + '% / ' + m.subscriptions.m3RenewalPct + '% / ' + m.subscriptions.m6RenewalPct + '% / ' + m.subscriptions.annualRenewalPct + '%') +
        kv('Unused Memberships', fmtNum(m.subscriptions.unusedMemberships)) +
      '</div></div>' +
      '<div class="card"><div class="card-h"><h3>Progression, Rewards &amp; Cosmetics (Domain 18)</h3></div><div class="kv-grid">' +
        kv('Achievements Unlocked', fmtNum(pr.achievementsUnlocked)) + kv('Achievement Comp Rate', pr.achievementCompletionPct + '%') +
        kv('Rewards Earned / Claimed', pr.rewardsEarned + ' / ' + pr.rewardsClaimed) + kv('Unclaimed Rewards', fmtNum(pr.unclaimedRewards)) +
        kv('Challenge Participation', fmtNum(pr.challengeParticipation)) + kv('Challenge Comp Rate', pr.challengeCompletionPct + '%') +
        kv('Season Reward Winners', fmtNum(pr.seasonalRewardRecipients)) + kv('Discount Usage Rate', m.funnel.discountUsagePct + '%') +
      '</div><div style="margin-top:12px;font-weight:700;font-size:11px;color:var(--muted)">EQUIPPED WEAPON FINISHES</div>' + barList(pr.finishesEquipped) + '</div>' +
    '</div>' +
    '<div class="grid3">' +
      '<div class="card"><div class="card-h"><h3>Equipped Reticles</h3></div>' + barList(pr.reticlesEquipped) + '</div>' +
      '<div class="card"><div class="card-h"><h3>Equipped Titles</h3></div>' + barList(pr.titlesEquipped) + '</div>' +
      '<div class="card"><div class="card-h"><h3>Revenue by Product</h3></div>' + barList(m.revenue.byProduct, ' USD') + '</div>' +
    '</div>';
}

function renderSocial(d) {
  const fa = d.featureAnalytics, so = d.social, tr = d.tournaments;
  return '<div class="page-head"><div><h2>Features, UI, Social &amp; Tournaments</h2><p>Domains 17 (33 Feature/UI Metrics), 19 (29 Social &amp; Organic Growth Metrics), and 20 (22 Tournament &amp; Event Metrics)</p></div></div>' +
    '<div class="kpi-grid">' +
      kpi('Modal Opens / Dismiss', fmtNum(fa.modalImpressions), 'Dismiss rate ' + fa.modalDismissalRatePct + '%') +
      kpi('Searches / Failed', fa.searchQueries + ' / ' + fa.failedSearches, 'Fail rate ' + fa.searchFailureRatePct + '%') +
      kpi('Rage Clicks / UI Errors', fa.rageClicks + ' / ' + fa.uiErrors, 'UX friction indicator', fa.rageClicks >= 5 ? 'warn' : 'ok') +
      kpi('Invites Sent / Accepted', so.invitationsSent + ' / ' + so.invitationsAccepted, 'K-Factor: ' + so.referralCoefficientK, 'cyan') +
      kpi('Private Lobbies', so.privateLobbiesCreated + ' created / ' + so.privateLobbiesJoined + ' joined', 'Spectator sessions: ' + so.spectatorSessions) +
      kpi('Season / Tourney Players', fmtNum(tr.seasonParticipants) + ' / ' + fmtNum(tr.uniqueParticipants), 'Rewards: ' + fmtUsd(tr.rewardsDistributedUsd), 'ok') +
    '</div>' +
    '<div class="grid2">' +
      '<div class="card"><div class="card-h"><h3>Feature Adoption &amp; Active Users (Domain 17)</h3></div><div class="tbl-wrap"><table><thead><tr><th>Feature</th><th class="num">Uses</th><th class="num">Users</th><th class="num">Adoption</th><th class="num">DAU / WAU / MAU</th></tr></thead><tbody>' +
        (fa.features.length ? fa.features.map((f) => '<tr><td><b>' + esc(f.name) + '</b></td><td class="num">' + fmtNum(f.uses) + '</td><td class="num">' + f.uniqueUsers + '</td><td class="num">' + f.adoptionPct + '%</td><td class="num">' + f.dau + ' / ' + f.wau + ' / ' + f.mau + '</td></tr>').join('') : '<tr><td colspan="5" class="empty">No feature events yet.</td></tr>') +
      '</tbody></table></div></div>' +
      '<div class="card"><div class="card-h"><h3>Pages Performance (Views, Visitors, Dwell, Exit)</h3></div><div class="tbl-wrap"><table><thead><tr><th>Page</th><th class="num">Views</th><th class="num">Unique</th><th class="num">Avg Time</th><th class="num">Exit Rate</th></tr></thead><tbody>' +
        (fa.pages.length ? fa.pages.map((p) => '<tr><td><b>' + esc(p.page) + '</b></td><td class="num">' + fmtNum(p.views) + '</td><td class="num">' + p.uniqueVisitors + '</td><td class="num">' + fmtDur(p.avgTimeSec) + '</td><td class="num">' + p.exitRatePct + '%</td></tr>').join('') : '<tr><td colspan="5" class="empty">No page views logged yet.</td></tr>') +
      '</tbody></table></div></div>' +
    '</div>' +
    '<div class="grid3">' +
      '<div class="card"><div class="card-h"><h3>Settings Changes</h3></div>' + barList(fa.settingsChanges) + '</div>' +
      '<div class="card"><div class="card-h"><h3>Social &amp; Organic Growth (Domain 19)</h3></div><div class="kv-grid">' +
        kv('Friend Reqs Sent / Acc', so.friendRequestsSent + ' / ' + so.friendRequestsAccepted) +
        kv('Friend Accept Rate', so.friendAcceptancePct + '%') +
        kv('Players Inviting', so.pctPlayersInviting + '%') +
        kv('Shares (Prof/Match/Ach/LB)', so.sharesProfile + '/' + so.sharesMatch + '/' + so.sharesAchievement + '/' + so.sharesLeaderboard) +
      '</div></div>' +
      '<div class="card"><div class="card-h"><h3>Tournaments &amp; Events (Domain 20)</h3></div><div class="kv-grid">' +
        kv('Registrations', fmtNum(tr.registrations)) +
        kv('Reg → Participation', tr.regToParticipationPct + '%') +
        kv('Completion / Abandon', tr.completionRatePct + '% / ' + tr.abandonmentRatePct + '%') +
        kv('Tourney Matches Done', fmtNum(tr.matchesCompleted)) +
      '</div></div>' +
    '</div>';
}

function renderTechnical(d) {
  const tc = d.technical.client, tn = d.technical.network, tb = d.technical.backend, sec = d.security;
  return '<div class="page-head"><div><h2>Technical Performance, Security &amp; Versions</h2><p>Domains 21 (61 Client/Network/Backend Metrics), 22 (27 Integrity &amp; Security Metrics), and 23 (23 Version Analytics)</p></div></div>' +
    '<div class="kpi-grid">' +
      kpi('Avg / Min FPS', (tc.avgFps || '—') + ' / ' + (tc.minFps || '—'), 'FPS drops: ' + tc.fpsDrops + ' · Freezes: ' + tc.uiFreezes, tc.avgFps > 0 && tc.avgFps < 45 ? 'warn' : 'ok') +
      kpi('Load / TTI / Mem', tc.avgGameLoadMs + 'ms / ' + tc.avgTtiMs + 'ms', 'Avg JS Heap: ' + (tc.avgMemoryMb ? tc.avgMemoryMb + ' MB' : '—')) +
      kpi('Errors / Crashes', tc.clientErrors + ' / ' + tc.crashes, 'Crash rate: ' + tc.crashRatePct + '% · Render: ' + tc.renderErrors, tc.crashes ? 'crit' : 'ok') +
      kpi('Latency Avg / P95', tn.avgLatencyMs + 'ms / ' + tn.p95LatencyMs + 'ms', 'Med ' + tn.medianLatencyMs + 'ms · Jitter ' + tn.avgJitterMs + 'ms', tn.p95LatencyMs >= 160 ? 'warn' : 'cyan') +
      kpi('WS Disc / Reconnect', tn.wsDisconnects + ' / ' + tn.wsReconnects, 'Reconnect OK: ' + tn.reconnectSuccessPct + '% · Sync err: ' + tn.syncErrors) +
      kpi('API Vol / Latency', fmtNum(tb.apiRequestVolume) + ' (' + tb.avgApiResponseMs + 'ms)', 'Err ' + tb.apiErrorRatePct + '% · Est infra ' + fmtUsd(tb.estMonthlyInfraUsd) + '/mo') +
      kpi('Open Reports / Susp.', sec.reportsOpen + ' / ' + sec.suspiciousAccounts, 'Warns ' + sec.warnings + ' · Susp ' + sec.suspensions + ' · Bans ' + sec.permanentBans, sec.reportsOpen ? 'warn' : 'ok') +
    '</div>' +
    '<div class="grid2">' +
      '<div class="card"><div class="card-h"><h3>Game Version Adoption &amp; Stability (Domain 23)</h3></div><div class="tbl-wrap"><table><thead><tr><th>Version</th><th class="num">Adoption</th><th class="num">Active</th><th class="num">Avg FPS</th><th class="num">Load ms</th><th class="num">Err %</th><th class="num">Crash %</th><th class="num">Ret %</th></tr></thead><tbody>' +
        (d.versions.length ? d.versions.map((v) => '<tr><td class="mono"><b>v' + esc(v.version) + '</b></td><td class="num">' + v.adoptionPct + '%</td><td class="num">' + v.activePlayers + '</td><td class="num">' + (v.avgFps || '—') + '</td><td class="num">' + (v.avgLoadMs || '—') + '</td><td class="num">' + v.errorRatePct + '%</td><td class="num">' + v.crashRatePct + '%</td><td class="num">' + v.retentionPct + '%</td></tr>').join('') : '<tr><td colspan="8" class="empty">No version sessions yet.</td></tr>') +
      '</tbody></table></div></div>' +
      '<div class="card"><div class="card-h"><h3>Performance by Device &amp; Browser (Domain 21)</h3></div><div class="tbl-wrap"><table><thead><tr><th>Browser</th><th class="num">Sessions</th><th class="num">Avg FPS</th><th class="num">Avg RTT</th><th class="num">Errors</th></tr></thead><tbody>' +
        (tc.byBrowser.length ? tc.byBrowser.map((b) => '<tr><td><b>' + esc(b.label) + '</b></td><td class="num">' + b.sessions + '</td><td class="num">' + (b.avgFps || '—') + '</td><td class="num">' + (b.avgLatencyMs ? b.avgLatencyMs + 'ms' : '—') + '</td><td class="num">' + b.errors + '</td></tr>').join('') : '<tr><td colspan="5" class="empty">No browser samples yet.</td></tr>') +
      '</tbody></table></div></div>' +
    '</div>' +
    '<div class="grid2">' +
      '<div class="card"><div class="card-h"><h3>Competitive Integrity &amp; Security Metrics (Domain 22)</h3></div><div class="kv-grid">' +
        kv('Suspicious Accounts', fmtNum(sec.suspiciousAccounts)) + kv('Suspected / Confirmed Cheat', sec.suspectedCheating + ' / ' + sec.confirmedCheating) +
        kv('Suspected Smurfs', fmtNum(sec.suspectedSmurfs)) + kv('Suspected Automation', fmtNum(sec.suspectedAutomation)) +
        kv('Impossible Actions', fmtNum(sec.impossibleActions)) + kv('Invalid State Transitions', fmtNum(sec.invalidStateTransitions)) +
        kv('Unauthorized Requests', fmtNum(sec.unauthorizedRequests)) + kv('Duplicate Claims', fmtNum(sec.duplicateClaims)) +
        kv('Reports Open / Resolved', sec.reportsOpen + ' / ' + sec.reportsResolved) + kv('False-Positive Rate', sec.falsePositiveRatePct + '%') +
      '</div></div>' +
      '<div class="card"><div class="card-h"><h3>Moderation &amp; Reports Queue</h3><small>Live admin actions</small></div><div class="tbl-wrap"><table><thead><tr><th>Category</th><th>Target</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
        (sec.recentReports.length ? sec.recentReports.map((r) =>
          '<tr><td><span class="badge warn">' + esc(r.category) + '</span></td><td class="mono">' + esc((r.target_key || '').slice(0, 10)) + '</td><td><span class="badge ' + (r.status === 'open' ? 'crit' : 'ok') + '">' + esc(r.status) + '</span></td><td>' +
            (r.status === 'open' ? '<button class="btn sm" data-mod="resolve:' + r.id + ':' + esc(r.target_key) + '">Resolve</button> <button class="btn sm danger" data-mod="warn:' + r.id + ':' + esc(r.target_key) + '">Warn</button>' : esc(r.action_taken || 'done')) +
          '</td></tr>'
        ).join('') : '<tr><td colspan="4" class="empty">Zero player reports submitted.</td></tr>') +
      '</tbody></table></div></div>' +
    '</div>';
}

function renderExplorer(d) {
  const q = S.domainSearch.toLowerCase();
  const ef = S.eventFilter;
  const doms = (d.domainsCatalog || []).filter((x) => !q || (x.id + ' ' + x.name).toLowerCase().includes(q));
  const evs = (d.recentEvents || []).filter((e) => {
    if (ef.ev && e.event !== ef.ev) return false;
    if (ef.src && e.source !== ef.src) return false;
    if (ef.q && !(e.event + ' ' + e.playerName + ' ' + e.map + ' ' + JSON.stringify(e.meta)).toLowerCase().includes(ef.q.toLowerCase())) return false;
    return true;
  });
  const evNames = [...new Set((d.recentEvents || []).map((e) => e.event))].sort();

  return '<div class="page-head"><div><h2>All 25 Telemetry Domains &amp; Live Event Stream</h2><p>Complete checklist coverage map + real-time filterable telemetry event firehose</p></div></div>' +
    '<div class="card"><div class="card-h"><h3>25-Domain Coverage Matrix</h3><input id="dom-q" class="input" placeholder="Filter 25 domains…" value="' + esc(S.domainSearch) + '"></div>' +
      '<div class="kpi-grid">' +
        doms.map((dm) =>
          '<div class="kpi" style="cursor:pointer" data-jump="' + esc(dm.view) + '"><label>Domain ' + dm.id + ' · ' + dm.count + ' Metrics</label><div style="font-size:13.5px;font-weight:800;margin:5px 0 4px">' + esc(dm.name) + '</div><div class="sub"><span class="badge ok">ACTIVE</span> · Open workspace →</div></div>'
        ).join('') +
      '</div></div>' +
    '<div class="card"><div class="card-h"><h3>Live Event Stream</h3><div class="filters" style="margin:0">' +
      '<input id="ev-q" class="input" placeholder="Search player, map, meta…" value="' + esc(ef.q) + '">' +
      '<select id="ev-type" class="btn"><option value="">All Events</option>' + evNames.map((n) => '<option value="' + esc(n) + '"' + (ef.ev === n ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' +
      '<select id="ev-src" class="btn"><option value="">All Sources</option><option value="client"' + (ef.src === 'client' ? ' selected' : '') + '>Client</option><option value="server"' + (ef.src === 'server' ? ' selected' : '') + '>Server</option></select>' +
    '</div></div><div class="tbl-wrap"><table><thead><tr><th>Time</th><th>Event</th><th>Src</th><th>Player</th><th>Map / Mode</th><th class="num">Value</th><th>Meta</th></tr></thead><tbody>' +
      (evs.length ? evs.slice(0, 120).map((e) =>
        '<tr><td class="mono" style="color:var(--muted);white-space:nowrap">' + fmtTime(e.at) + '</td><td><span class="badge info">' + esc(e.event) + '</span></td><td>' + esc(e.source) + '</td><td><b>' + esc(e.playerName) + '</b></td><td>' + esc(e.map || '—') + (e.mode ? ' · ' + esc(e.mode) : '') + '</td><td class="num">' + (e.value || '—') + '</td><td class="mono" style="font-size:11px;color:var(--muted);max-width:320px;overflow:hidden;text-overflow:ellipsis">' + esc(JSON.stringify(e.meta || {})) + '</td></tr>'
      ).join('') : '<tr><td colspan="7" class="empty">No events matching filter.</td></tr>') +
    '</tbody></table></div></div>';
}

function renderView() {
  if (!S.data) return;
  const el = document.getElementById('view');
  const map = {
    overview: renderOverview,
    onboarding: renderOnboarding,
    retention: renderRetention,
    churn: renderChurn,
    engagement: renderEngagement,
    players: renderPlayers,
    competitive: renderCompetitive,
    maps: renderMaps,
    monetization: renderMonetization,
    social: renderSocial,
    technical: renderTechnical,
    explorer: renderExplorer
  };
  el.innerHTML = (map[S.view] || renderOverview)(S.data);
  bindViewEvents();
}

function bindViewEvents() {
  document.querySelectorAll('[data-open-player]').forEach((el) => el.onclick = () => openPlayerDrawer(el.dataset.openPlayer));
  document.querySelectorAll('[data-stop-row]').forEach((el) => el.onclick = (e) => e.stopPropagation());
  document.querySelectorAll('[data-row-prem]').forEach((input) => {
    input.onclick = (e) => e.stopPropagation();
    input.onchange = async (e) => {
      e.stopPropagation();
      const playerKey = input.dataset.rowPrem;
      const active = !!input.checked;
      input.disabled = true;
      try {
        await api('/api/admin/player/entitlements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerKey, action: 'set_premium', active })
        });
        await loadOverview();
      } catch (err) {
        input.checked = !active;
        input.disabled = false;
        alert('Could not update Premium account status: ' + err.message);
      }
    };
  });
  document.querySelectorAll('[data-prem-universal]').forEach((input) => {
    input.onchange = () => {
      input.disabled = true;
      saveUniversalPremium({ enabled: !!input.checked });
    };
  });
  document.querySelectorAll('[data-prem-limit-save]').forEach((btn) => {
    btn.onclick = () => {
      const box = btn.closest('.prem-limit-box');
      const lim = Number(box?.querySelector('[data-prem-limit-in]')?.value || 6);
      btn.disabled = true;
      saveUniversalPremium({ dailyFreeMatchLimit: lim });
    };
  });
  document.querySelectorAll('[data-open-match]').forEach((el) => el.onclick = () => openMatchDrawer(el.dataset.openMatch));
  document.querySelectorAll('[data-jump]').forEach((el) => el.onclick = () => switchView(el.dataset.jump));
  document.querySelectorAll('[data-mod]').forEach((el) => el.onclick = async () => {
    const [action, reportId, targetKey] = el.dataset.mod.split(':');
    await api('/api/admin/moderation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, reportId: Number(reportId), targetKey })
    });
    loadOverview();
  });
  const bindIn = (id, fn) => { const n = document.getElementById(id); if (n) n.oninput = (e) => { fn(e.target.value); renderView(); }; };
  const bindCh = (id, fn) => { const n = document.getElementById(id); if (n) n.onchange = (e) => { fn(e.target.value); renderView(); }; };
  bindIn('pl-q', (v) => S.playerFilter.q = v);
  bindCh('pl-tier', (v) => S.playerFilter.tier = v);
  bindCh('pl-bot', (v) => S.playerFilter.bot = v);
  bindCh('pl-acct-type', (v) => S.playerFilter.acctType = v);
  bindCh('pl-acct-state', (v) => S.playerFilter.acctState = v);
  bindCh('pl-seg', (v) => S.playerFilter.seg = v);
  bindCh('pl-rank', (v) => S.playerFilter.rank = v);
  bindCh('pl-sort', (v) => S.playerFilter.sort = v);
  bindIn('ev-q', (v) => S.eventFilter.q = v);
  bindCh('ev-type', (v) => S.eventFilter.ev = v);
  bindCh('ev-src', (v) => S.eventFilter.src = v);
  bindIn('dom-q', (v) => S.domainSearch = v);
}

async function openPlayerDrawer(key) {
  document.getElementById('drawer-bg').classList.add('open');
  document.getElementById('dr-title').textContent = 'Loading player…';
  document.getElementById('dr-sub').textContent = key;
  document.getElementById('dr-tabs').innerHTML = '';
  document.getElementById('dr-body').innerHTML = '<div class="empty">Fetching complete player telemetry…</div>';
  try {
    const p = await api('/api/admin/player?key=' + encodeURIComponent(key));
    S.drawer = { type: 'player', data: p, tab: 'info' };
    renderDrawer();
  } catch (e) {
    document.getElementById('dr-body').innerHTML = '<div class="empty">Failed to load player: ' + esc(e.message) + '</div>';
  }
}

async function openMatchDrawer(id) {
  document.getElementById('drawer-bg').classList.add('open');
  document.getElementById('dr-title').textContent = 'Loading match…';
  document.getElementById('dr-sub').textContent = 'Match #' + id;
  document.getElementById('dr-tabs').innerHTML = '';
  document.getElementById('dr-body').innerHTML = '<div class="empty">Fetching 45-field match telemetry…</div>';
  try {
    const m = await api('/api/admin/match?id=' + encodeURIComponent(id));
    S.drawer = { type: 'match', data: m, tab: 'overview' };
    renderDrawer();
  } catch (e) {
    document.getElementById('dr-body').innerHTML = '<div class="empty">Failed to load match: ' + esc(e.message) + '</div>';
  }
}

function renderDrawer() {
  const { type, data, tab } = S.drawer;
  if (!data) return;
  const tabsEl = document.getElementById('dr-tabs');
  const bodyEl = document.getElementById('dr-body');

  if (type === 'match') {
    const m = data;
    document.getElementById('dr-title').textContent = 'Match ' + m.matchId + ' · ' + m.map.toUpperCase();
    document.getElementById('dr-sub').textContent = m.mode.toUpperCase() + ' · Score ' + m.score + ' · ' + fmtTime(m.endedAt);
    tabsEl.innerHTML = '';
    bodyEl.innerHTML =
      '<div class="kv-grid" style="margin-bottom:14px">' +
        kv('Match ID', m.matchId) + kv('Room Code', m.roomCode || 'Local') + kv('Map / Mode', m.map + ' / ' + m.mode) +
        kv('Game Version', 'v' + m.gameVersion) + kv('Server Region', m.serverRegion) + kv('Termination', m.terminationReason) +
        kv('Created', fmtTime(m.createdAt)) + kv('Started', fmtTime(m.startedAt)) + kv('Ended', fmtTime(m.endedAt)) +
        kv('Duration / Queue Wait', fmtDur(m.durationSec) + ' / ' + m.queueWaitSec + 's') + kv('Score / Rounds', m.score + ' (' + m.rounds + ' rds)') +
        kv('Humans / Bots', m.humans + ' / ' + m.bots) + kv('Total Frags / Actions', m.totalFrags + ' / ' + m.totalActions) +
        kv('Plants / Def / Deton', m.plants + ' / ' + m.defuses + ' / ' + m.detonations) + kv('Rating Diff / Exp Win', m.ratingDiff + ' RP / ' + Math.round(m.expectedWinProb * 100) + '%') +
        kv('Comeback / Lead Chg', (m.comeback ? 'Yes' : 'No') + ' / ' + m.leadChanges) + kv('Disconnects / Reconn', m.disconnects + ' / ' + m.reconnects) +
        kv('Surrenders / Abandons', m.surrenders + ' / ' + m.abandons) + kv('Spectators Peak', m.spectatorsPeak) +
        kv('Suspicious / Errors', m.suspiciousFlags + ' / ' + m.techErrors) + kv('Replay Events', m.replayAvailable ? m.events.length + ' logged' : 'None') +
      '</div>' +
      '<h4 style="margin:0 0 8px">Participating Players</h4>' +
      '<div class="tbl-wrap"><table><thead><tr><th>Player</th><th>Team</th><th class="num">RP Before → After</th><th class="num">Delta</th><th class="num">K / D</th><th>Type</th></tr></thead><tbody>' +
        m.players.map((p) => '<tr><td><b>' + esc(p.name) + '</b></td><td>Team ' + (p.team + 1) + '</td><td class="num">' + (p.rpBefore ?? p.rp ?? '—') + ' → ' + (p.rpAfter ?? p.rp ?? '—') + '</td><td class="num">' + ((p.delta || 0) >= 0 ? '+' : '') + (p.delta || 0) + '</td><td class="num">' + p.frags + ' / ' + p.deaths + '</td><td>' + (p.isBot ? 'Bot' : 'Human') + '</td></tr>').join('') +
      '</tbody></table></div>';
    return;
  }

  // Player Inspector Drawer (5 Tabs covering Domains 1, 9, 6, 16, 24)
  const p = data, pi = p.playerInfo, pr = p.profile, gs = p.gameplayStats, fin = p.financial;
  document.getElementById('dr-title').innerHTML = esc(pi.username + ' · ' + pr.rank.label + ' (' + pr.rp + ' RP)') + botBadgeHtml(pi);
  document.getElementById('dr-sub').textContent = 'ID ' + pi.playerId + ' · Rank #' + pr.globalPos + ' (Top ' + (100 - pr.percentile).toFixed(1) + '%) · Risk ' + p.risk.score + '/100';

  const tabs = [['info', 'Identity (D1)'], ['gameplay', 'Gameplay (D9)'], ['risk', 'Risk & Sessions (D4·6)'], ['finance', 'Financial (D16)'], ['timeline', 'Timeline (D24)']];
  tabsEl.innerHTML = tabs.map(([id, lbl]) => '<button data-dr-tab="' + id + '" class="' + (tab === id ? 'on' : '') + '">' + lbl + '</button>').join('');
  tabsEl.querySelectorAll('[data-dr-tab]').forEach((b) => b.onclick = () => { S.drawer.tab = b.dataset.drTab; renderDrawer(); });

  if (tab === 'info') {
    const KNIFE_CAT = ${JSON.stringify(ADMIN_KNIFE_CATALOG)};
    const SPECIAL_ID = ${JSON.stringify(ADMIN_SPECIAL_KNIFE_ID)};
    const grantedList = Array.isArray(pr.grantedKnives) ? pr.grantedKnives : [];
    const unlockedList = Array.isArray(pr.unlockedKnives) ? pr.unlockedKnives : ['tactical'];
    const hasSpecial = grantedList.includes(SPECIAL_ID);
    const isPrem = !!(pr.isPremium || pi.tierStatus === 'premium');
    const isAdm = !!pr.isAdmin;
    const dm = p.dailyMatches || pr.dailyMatches || { used: 0, limit: 6, unlimited: isPrem || isAdm, enforced: true };
    const dailyTxt = dm.unlimited
      ? dm.used + ' played today · UNLIMITED (' + (dm.enforced ? (isAdm ? 'Admin' : 'Premium') : 'System Closed') + ')'
      : dm.used + ' / ' + dm.limit + ' matches today · ' + (dm.remaining ?? 0) + ' left';
    const customKnives = KNIFE_CAT.filter((k) => k.type !== 'default');
    const knifeName = (id) => (KNIFE_CAT.find((k) => k.id === id)?.name || id || 'tactical');

    bodyEl.innerHTML =
      '<div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap">' +
        '<button class="btn sm" data-p-mod="warn">Warn Player</button>' +
        '<button class="btn sm danger" data-p-mod="suspend">Suspend</button>' +
        '<button class="btn sm danger" data-p-mod="ban">Ban</button>' +
        '<button class="btn sm" data-p-mod="reactivate">Reactivate</button>' +
      '</div>' +
      '<div class="card" style="margin-bottom:12px;padding:12px 14px;background:var(--panel2);border:1px solid var(--border2)">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap">' +
          '<h4 style="margin:0;font-size:13px;letter-spacing:.04em;text-transform:uppercase;color:var(--amber)">Premium Account, Daily Quota &amp; Entitlements</h4>' +
          '<span class="badge info">' + unlockedList.length + ' / ' + KNIFE_CAT.length + ' Knives Unlocked</span>' +
        '</div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:9px 11px;border-radius:7px;background:var(--bg2);border:1px solid ' + (isPrem ? 'rgba(167,139,250,.5)' : 'var(--border)') + ';margin-bottom:10px">' +
          '<div style="display:flex;align-items:center;gap:10px">' +
            '<label class="sw" aria-label="Toggle Premium Membership">' +
              '<input type="checkbox" id="dr-prem-sw"' + (isPrem ? ' checked' : '') + '>' +
              '<span class="sw-track"></span>' +
            '</label>' +
            '<div>' +
              '<div style="font-weight:800;font-size:12.5px">' + (isPrem ? '◆ Premium Account ACTIVE' : 'Freemium Account') + '</div>' +
              '<div style="font-size:11px;color:var(--muted)">' + esc(dailyTxt) + '</div>' +
            '</div>' +
          '</div>' +
          '<button class="btn sm" data-p-ent="reset_daily_matches" title="Reset daily match counter to 0">Reset Today (' + dm.used + ')</button>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">' +
          '<button class="btn sm ' + (isAdm ? 'danger' : '') + '" data-p-ent="' + (isAdm ? 'revoke_admin' : 'grant_admin') + '" style="' + (!isAdm ? 'border-color:var(--amber);color:var(--amber)' : '') + '">' +
            (isAdm ? 'Revoke Admin (Sovereign Void)' : '★ Grant Admin (Sovereign · Void Relic)') +
          '</button>' +
          '<button class="btn sm ' + (hasSpecial ? 'danger' : '') + '" data-p-ent="' + (hasSpecial ? 'revoke_special' : 'grant_special') + '" style="' + (!hasSpecial ? 'border-color:var(--amber);color:var(--amber)' : '') + '">' +
            (hasSpecial ? 'Revoke Sovereign Grant' : '★ Grant Sovereign · Void Relic') +
          '</button>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px">' +
          '<select id="dr-knife-pick" style="background:var(--bg2);border:1px solid var(--border2);border-radius:5px;padding:5px 8px;font-size:12px">' +
            customKnives.map((k) => '<option value="' + esc(k.id) + '">' + esc(k.name) + ' (' + esc(k.type) + ')</option>').join('') +
          '</select>' +
          '<button class="btn sm" data-p-ent="grant_pick">Grant Selected</button>' +
          '<button class="btn sm" data-p-ent="revoke_pick">Revoke Selected</button>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px">' +
          '<input id="dr-rp-delta" type="number" value="100" step="25" min="-5000" max="5000" style="width:96px;background:var(--bg2);border:1px solid var(--border2);border-radius:5px;padding:5px 8px;font-size:12px;color:var(--text)" />' +
          '<button class="btn sm" data-p-ent="adjust_rp">Adjust RP</button>' +
        '</div>' +
        '<div style="font-size:11.5px;color:var(--muted)">' +
          '<b>Admin (Sovereign Void):</b> <span class="badge ' + (isAdm ? 'ok' : 'muted') + '">' + (isAdm ? 'ADMIN' : 'LOCKED') + '</span>' +
          ' · <b>Premium (Karambit Fade):</b> <span class="badge ' + (isPrem ? 'ok' : 'muted') + '">' + (isPrem ? 'ACTIVE' : 'FREE') + '</span>' +
          ' · <b>Sovereign Void:</b> <span class="badge ' + (hasSpecial || isAdm ? 'ok' : 'muted') + '">' + (isAdm ? 'ADMIN' : hasSpecial ? 'GRANTED' : 'LOCKED') + '</span>' +
          ' · <b>Equipped Knife:</b> ' + esc(knifeName(pr.loadout?.knife)) +
          (grantedList.length ? '<div style="margin-top:5px"><b>Admin Knife Grants:</b> ' + grantedList.map((id) => '<span class="badge warn" style="margin-right:4px">' + esc(knifeName(id)) + '</span>').join('') + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="kv-grid">' +
        kv('Player ID', pi.playerId) + kv('Username', pi.username) +
        kv('Traffic Type', pi.botStatus === 'bot' ? 'Confirmed Bot' : pi.botStatus === 'suspected' ? 'Likely Bot (Guest)' : 'Human') +
        (pi.botSummary ? kv('Bot Signals', pi.botSummary) : '') +
        (pi.asnOrg ? kv('Network / ASN', pi.asnOrg) : '') +
        (pi.userAgent ? kv('User-Agent', pi.userAgent.slice(0, 96)) : '') +
        kv('Account Type', (pi.accountType || (pi.hasAccount ? 'local' : 'guest')).toUpperCase()) +
        kv('Account State', acctStateLabel(pi.accountState)) + kv('Email Verification', pi.hasAccount ? (pi.emailVerified ? 'Verified' : 'Unverified') : 'N/A (Guest)') +
        kv('Account Status', pi.accountStatus) + kv('Tier Status', pi.tierStatus) + kv('Account Created', fmtTime(pi.accountCreatedAt)) +
        kv('Account Age', pi.accountAgeDays + ' days') + kv('First Login', fmtTime(pi.firstLoginAt)) + kv('First Played', fmtTime(pi.firstPlayedAt)) +
        kv('First Completed Match', fmtTime(pi.firstCompletedMatchAt)) + kv('Last Login', fmtTime(pi.lastLoginAt)) + kv('Last Played', fmtTime(pi.lastPlayedAt)) +
        kv('Country / Region', pi.country + ' / ' + pi.region) + kv('Timezone', pi.timezone) + kv('Language', pi.language) +
        kv('Device / OS', pi.device + ' / ' + pi.os) + kv('Browser', pi.browser) + kv('Game Version', 'v' + pi.gameVersion) +
        kv('Screen', p.summary.lastScreen) + kv('Loadout', pr.loadout.finish + ' · ' + pr.loadout.reticle + ' · ' + pr.loadout.title + ' · ' + knifeName(pr.loadout.knife)) +
      '</div>';
    bodyEl.querySelectorAll('[data-p-mod]').forEach((b) => b.onclick = async () => {
      await api('/api/admin/moderation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: b.dataset.pMod, targetKey: pi.playerId, details: 'Admin Inspector action' })
      });
      openPlayerDrawer(pi.playerId);
      loadOverview();
    });
    const drPremSw = document.getElementById('dr-prem-sw');
    if (drPremSw) {
      drPremSw.onchange = async () => {
        const active = !!drPremSw.checked;
        drPremSw.disabled = true;
        try {
          const res = await api('/api/admin/player/entitlements', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ playerKey: pi.playerId, action: 'set_premium', active })
          });
          if (res?.detail) {
            S.drawer = { type: 'player', data: res.detail, tab: 'info' };
            renderDrawer();
          } else {
            openPlayerDrawer(pi.playerId);
          }
          loadOverview();
        } catch (err) {
          drPremSw.checked = !active;
          drPremSw.disabled = false;
          alert('Premium update failed: ' + err.message);
        }
      };
    }
    bodyEl.querySelectorAll('[data-p-ent]').forEach((b) => b.onclick = async () => {
      const mode = b.dataset.pEnt;
      const pick = document.getElementById('dr-knife-pick')?.value || SPECIAL_ID;
      let payload = { playerKey: pi.playerId };
      if (mode === 'grant_admin') payload = { playerKey: pi.playerId, action: 'set_admin', active: true };
      else if (mode === 'revoke_admin') payload = { playerKey: pi.playerId, action: 'set_admin', active: false };
      else if (mode === 'grant_special') payload = { playerKey: pi.playerId, action: 'grant_knife', knifeId: SPECIAL_ID };
      else if (mode === 'revoke_special') payload = { playerKey: pi.playerId, action: 'revoke_knife', knifeId: SPECIAL_ID };
      else if (mode === 'grant_premium') payload = { playerKey: pi.playerId, action: 'set_premium', active: true };
      else if (mode === 'revoke_premium') payload = { playerKey: pi.playerId, action: 'set_premium', active: false };
      else if (mode === 'reset_daily_matches') payload = { playerKey: pi.playerId, action: 'reset_daily_matches' };
      else if (mode === 'grant_pick') payload = { playerKey: pi.playerId, action: 'grant_knife', knifeId: pick };
      else if (mode === 'revoke_pick') payload = { playerKey: pi.playerId, action: 'revoke_knife', knifeId: pick };
      else if (mode === 'adjust_rp') payload = { playerKey: pi.playerId, action: 'adjust_rp', delta: Number(document.getElementById('dr-rp-delta')?.value || 0) };
      b.disabled = true;
      try {
        const res = await api('/api/admin/player/entitlements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res?.detail) {
          S.drawer = { type: 'player', data: res.detail, tab: 'info' };
          renderDrawer();
        } else {
          openPlayerDrawer(pi.playerId);
        }
        loadOverview();
      } catch (err) {
        alert('Entitlement update failed: ' + err.message);
        b.disabled = false;
      }
    });
  } else if (tab === 'gameplay') {
    bodyEl.innerHTML =
      '<div class="kv-grid" style="margin-bottom:14px">' +
        kv('Lifetime / Ranked / Casual', gs.lifetimeMatches + ' / ' + gs.rankedMatches + ' / ' + gs.casualMatches) +
        kv('Private / Bot / Human', gs.privateMatches + ' / ' + gs.botMatches + ' / ' + gs.humanMatches) +
        kv('W / L / D (WR)', gs.wins + ' / ' + gs.losses + ' / ' + gs.draws + ' (' + gs.overallWinRate + '%)') +
        kv('Ranked / Casual WR', gs.rankedWinRate + '% / ' + gs.casualWinRate + '%') +
        kv('Last 10 / 20 / 50 WR', gs.last10WinRate + '% / ' + gs.last20WinRate + '% / ' + gs.last50WinRate + '%') +
        kv('Win Streak Cur / Best', gs.currentWinStreak + ' / ' + gs.longestWinStreak) +
        kv('Loss Streak Cur / Worst', gs.currentLossStreak + ' / ' + gs.longestLossStreak) +
        kv('Avg / Min / Max Match', fmtDur(gs.avgMatchDurationSec) + ' / ' + fmtDur(gs.shortestMatchSec) + ' / ' + fmtDur(gs.longestMatchSec)) +
        kv('Completion / Abandon / Surr', gs.completionRatePct + '% / ' + gs.abandonmentRatePct + '% / ' + gs.surrenderRatePct + '%') +
        kv('Disconnects / Rate', gs.disconnectedMatches + ' (' + gs.disconnectRatePct + '%)') +
        kv('Comebacks / Lead Lost', gs.comebackVictories + ' (' + gs.comebackRatePct + '%) / ' + gs.lossesAfterLead) +
        kv('Opp Avg / Best Beat / Low Lost', gs.avgOpponentRp + ' / ' + gs.highestDefeatedRp + ' / ' + gs.lowestLostToRp) +
        kv('Favorite Map / Best / Worst', gs.favoriteMap + ' / ' + gs.mostSuccessfulMap + ' / ' + gs.leastSuccessfulMap) +
        kv('Favorite Mode / Weapon', gs.favoriteMode + ' / ' + gs.favoriteWeapon) +
        kv('Avg APM / Decision', gs.avgApm + ' / ' + gs.avgDecisionTimeMs + 'ms') +
        kv('Promotions / Demotions', gs.promotions + ' / ' + gs.demotions) +
      '</div>' +
      '<h4 style="margin:0 0 8px">Recent Ranked Match History</h4>' +
      '<div class="tbl-wrap"><table><thead><tr><th>Result</th><th>Score</th><th class="num">K/D</th><th class="num">Opp RP</th><th class="num">RP Delta</th><th>When</th></tr></thead><tbody>' +
        (p.history.length ? p.history.slice(0, 20).map((h) => '<tr><td><span class="badge ' + (h.won === 1 ? 'ok' : h.won === 2 ? 'muted' : 'crit') + '">' + (h.won === 1 ? 'WIN' : h.won === 2 ? 'DRAW' : 'LOSS') + '</span></td><td class="mono">' + esc(h.score) + '</td><td class="num">' + h.frags + '/' + h.deaths + '</td><td class="num">' + h.oppRp + '</td><td class="num">' + (h.delta >= 0 ? '+' : '') + h.delta + '</td><td style="color:var(--muted)">' + fmtAgo(h.at) + '</td></tr>').join('') : '<tr><td colspan="6" class="empty">No ranked history yet.</td></tr>') +
      '</tbody></table></div>';
  } else if (tab === 'risk') {
    bodyEl.innerHTML =
      '<div class="kv-grid" style="margin-bottom:14px">' +
        kv('Churn Risk Score', p.risk.score + ' / 100') + kv('Segment', p.risk.segment) + kv('Days Inactive', p.risk.daysSinceLast + 'd') +
        kv('Total Playtime', fmtDur(p.summary.playtimeSec)) + kv('Gameplay / Queue / Menu', fmtDur(p.summary.gameplaySec) + ' / ' + fmtDur(p.summary.queueSec) + ' / ' + fmtDur(p.summary.menuSec)) +
        kv('Active Days / Streaks', p.summary.activeDays + 'd (' + p.summary.currentStreakDays + ' cur / ' + p.summary.longestStreakDays + ' max)') +
        kv('Avg / Min FPS', (p.summary.avgFps || '—') + ' / ' + (p.summary.minFps || '—')) + kv('Avg Latency', p.summary.avgLatencyMs ? p.summary.avgLatencyMs + 'ms' : '—') +
      '</div>' +
      '<h4 style="margin:0 0 8px">Triggered Churn Signals (' + p.risk.signals.length + ')</h4>' +
      (p.risk.signals.length ? p.risk.signals.map((s) => '<div class="alert-item ' + s.severity + '"><b>' + esc(s.label) + '</b><span class="badge ' + s.severity + '">' + s.severity.toUpperCase() + '</span></div>').join('') : '<div class="empty">No churn risk signals triggered for this player.</div>') +
      '<h4 style="margin:14px 0 8px">Recent Sessions</h4><div class="tbl-wrap"><table><thead><tr><th>Started</th><th class="num">Duration</th><th class="num">Matches</th><th class="num">Avg FPS</th><th class="num">RTT</th><th>End Reason</th></tr></thead><tbody>' +
        (p.sessions.length ? p.sessions.slice(0, 20).map((s) => '<tr><td>' + fmtTime(s.started_at) + '</td><td class="num">' + fmtDur(s.duration_sec) + '</td><td class="num">' + (s.matches_played || 0) + '</td><td class="num">' + (s.avg_fps || '—') + '</td><td class="num">' + (s.avg_latency_ms ? Math.round(s.avg_latency_ms) + 'ms' : '—') + '</td><td>' + esc(s.end_reason || 'active') + '</td></tr>').join('') : '<tr><td colspan="6" class="empty">No sessions recorded.</td></tr>') +
      '</tbody></table></div>';
  } else if (tab === 'finance') {
    bodyEl.innerHTML =
      '<div class="kv-grid" style="margin-bottom:14px">' +
        kv('Lifetime Spending', fmtUsd(fin.lifetimeSpendingUsd)) + kv('Lifetime Net Revenue', fmtUsd(fin.lifetimeNetRevenueUsd)) +
        kv('Total Purchases', fmtNum(fin.totalPurchases)) + kv('Avg / Highest Purchase', fmtUsd(fin.avgPurchaseUsd) + ' / ' + fmtUsd(fin.highestPurchaseUsd)) +
        kv('First Purchase', fmtTime(fin.firstPurchaseAt)) + kv('Last Purchase', fmtTime(fin.lastPurchaseAt)) +
        kv('Payment Status', fin.paymentStatus) + kv('Total Refunds', fmtNum(fin.totalRefunds)) +
        kv('Current Subscription', fin.currentSubscription ? fin.currentSubscription.plan_name + ' (' + fin.currentSubscription.status + ')' : 'None') +
        kv('Products Owned', fin.purchasedProducts.join(', ') || 'None') +
      '</div>' +
      '<h4 style="margin:0 0 8px">Transaction History</h4><div class="tbl-wrap"><table><thead><tr><th>When</th><th>Type</th><th>Product</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>' +
        (fin.transactions.length ? fin.transactions.map((t) => '<tr><td>' + fmtTime(t.at) + '</td><td>' + esc(t.tx_type) + '</td><td>' + esc(t.product_name || t.product_id) + '</td><td class="num">' + fmtUsd((t.net_cents ?? t.gross_cents) / 100) + '</td><td><span class="badge ' + (t.status === 'succeeded' ? 'ok' : 'crit') + '">' + esc(t.status) + '</span></td></tr>').join('') : '<tr><td colspan="5" class="empty">No purchases or billing transactions for this player.</td></tr>') +
      '</tbody></table></div>';
  } else {
    bodyEl.innerHTML =
      '<h4 style="margin:0 0 8px">Complete Player Activity Timeline (Domain 24 · Latest 200 Events)</h4>' +
      '<div class="tbl-wrap"><table><thead><tr><th>Time</th><th>Event</th><th>Map / Mode</th><th class="num">Val</th><th>Details</th></tr></thead><tbody>' +
        (p.events.length ? p.events.map((e) => '<tr><td class="mono" style="white-space:nowrap;color:var(--muted)">' + fmtTime(e.at) + '</td><td><span class="badge info">' + esc(e.event) + '</span></td><td>' + esc(e.map || '—') + (e.mode ? ' · ' + esc(e.mode) : '') + '</td><td class="num">' + (e.value || '—') + '</td><td class="mono" style="font-size:11px;color:var(--muted)">' + esc(JSON.stringify(e.meta || {})) + '</td></tr>').join('') : '<tr><td colspan="5" class="empty">No timeline events yet.</td></tr>') +
      '</tbody></table></div>';
  }
}

function switchView(v) {
  S.view = v;
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  renderView();
}

document.querySelectorAll('.nav-btn').forEach((b) => b.onclick = () => switchView(b.dataset.v));
document.querySelectorAll('#range-seg button').forEach((b) => b.onclick = () => {
  S.range = b.dataset.r;
  document.querySelectorAll('#range-seg button').forEach((x) => x.classList.toggle('on', x === b));
  loadOverview();
});
document.getElementById('ref-btn').onclick = () => loadOverview();
document.getElementById('prem-top-sw').onchange = (e) => {
  saveUniversalPremium({ enabled: !!e.target.checked });
};
document.getElementById('auto-btn').onclick = (e) => {
  S.auto = !S.auto;
  e.target.textContent = 'Auto 10s: ' + (S.auto ? 'ON' : 'OFF');
};
document.getElementById('csv-btn').onclick = () => {
  const ds = document.getElementById('exp-ds').value;
  const tok = S.token ? '&token=' + encodeURIComponent(S.token) : '';
  location.href = '/api/admin/export?format=csv&range=' + S.range + '&dataset=' + ds + tok;
};
document.getElementById('json-btn').onclick = () => {
  const tok = S.token ? '&token=' + encodeURIComponent(S.token) : '';
  location.href = '/api/admin/export?format=json&range=' + S.range + tok;
};
document.getElementById('dr-close').onclick = () => document.getElementById('drawer-bg').classList.remove('open');
document.getElementById('drawer-bg').onclick = (e) => { if (e.target.id === 'drawer-bg') e.target.classList.remove('open'); };
document.getElementById('tok-go').onclick = () => {
  S.token = document.getElementById('tok-in').value.trim();
  sessionStorage.setItem('ns.admin.token', S.token);
  loadOverview();
};

loadOverview();
setInterval(() => { if (S.auto && !document.hidden) loadOverview(); }, 10000);
</script>
</body>
</html>`
}
