// Map-specific competitive telemetry (win rates, round duration, movement heatmap, FPS)
// plus procedural high-contrast map thumbnails for the arena selector & loading screen.

const STATS_KEY = 'nightshift.arena.mapStats.v1'

function emptyMapStats() {
  return {
    rounds: 0,
    attackerWins: 0,
    defenderWins: 0,
    draws: 0,
    totalRoundSec: 0,
    plantsA: 0,
    plantsB: 0,
    defuses: 0,
    zones: {},
    heatmap: {}, // "gx,gz" -> visits
    fpsSum: 0,
    fpsCount: 0
  }
}

export function loadMapStats(mapId = 'alpine') {
  try {
    const all = JSON.parse(localStorage.getItem(STATS_KEY) || '{}')
    return { ...emptyMapStats(), ...(all[mapId] || {}) }
  } catch {
    return emptyMapStats()
  }
}

function saveMapStats(mapId, stats) {
  try {
    const all = JSON.parse(localStorage.getItem(STATS_KEY) || '{}')
    all[mapId] = stats
    localStorage.setItem(STATS_KEY, JSON.stringify(all))
  } catch {
    /* ignore storage quota or private mode */
  }
}

export class MapTelemetry {
  constructor() {
    this.lastRoundKey = ''
    this.lastSampleAt = 0
    this.fpsAccum = 0
    this.fpsFrames = 0
    this.fpsLastFlush = 0
    this.storageLastFlush = 0
    this.cache = new Map()
    this.dirty = new Set()
    this.currentFps = 60
  }

  _get(mapId) {
    if (!this.cache.has(mapId)) this.cache.set(mapId, loadMapStats(mapId))
    return this.cache.get(mapId)
  }

  flush(force = false) {
    const now = performance.now()
    if (!force && now - this.storageLastFlush < 25000) return
    if (!this.dirty.size) return
    this.storageLastFlush = now
    for (const mapId of this.dirty) saveMapStats(mapId, this._get(mapId))
    this.dirty.clear()
  }

  sampleFrame(dt, mapId, player, zoneName, playing) {
    if (dt > 0.001 && dt < 0.5) {
      this.fpsAccum += 1 / dt
      this.fpsFrames++
    }
    const now = performance.now()
    if (this.fpsFrames >= 30 && now - this.fpsLastFlush >= 1500) {
      this.currentFps = Math.round(this.fpsAccum / this.fpsFrames)
      this.fpsAccum = 0
      this.fpsFrames = 0
      this.fpsLastFlush = now
      if (playing && mapId) {
        const st = this._get(mapId)
        st.fpsSum += this.currentFps
        st.fpsCount += 1
        this.dirty.add(mapId)
      }
    }
    if (playing && mapId && player?.hp > 0 && now - this.lastSampleAt >= 1200) {
      this.lastSampleAt = now
      const st = this._get(mapId)
      if (zoneName) st.zones[zoneName] = (st.zones[zoneName] || 0) + 1
      const gx = Math.round((player.x || 0) / 4)
      const gz = Math.round((player.z || 0) / 4)
      const bin = `${gx},${gz}`
      st.heatmap[bin] = (st.heatmap[bin] || 0) + 1
      // Keep heatmap bounded to top 160 bins
      const keys = Object.keys(st.heatmap)
      if (keys.length > 180) {
        keys.sort((a, b) => st.heatmap[b] - st.heatmap[a])
        const next = {}
        for (const k of keys.slice(0, 140)) next[k] = st.heatmap[k]
        st.heatmap = next
      }
      this.dirty.add(mapId)
      this.flush(false)
    }
  }

  recordRoundEnd(match, now) {
    if (!match || !['result', 'finished'].includes(match.phase)) return
    const key = `${match.map}:${match.round}:${match.score?.[0]}-${match.score?.[1]}`
    if (key === this.lastRoundKey) return
    this.lastRoundKey = key
    const st = this._get(match.map)
    st.rounds++
    const atk = match.attackTeam ?? 0
    if (match.winner < 0) st.draws++
    else if (match.winner === atk) st.attackerWins++
    else st.defenderWins++
    const elapsedSec = match.roundStarted
      ? Math.max(1, Math.min(200, Math.round((now - match.roundStarted) / 1000)))
      : 45
    st.totalRoundSec += elapsedSec
    if (match.bomb?.state === 'planted' || match.bomb?.state === 'detonated') {
      if (match.bomb.siteId === 'A') st.plantsA++
      else if (match.bomb.siteId === 'B') st.plantsB++
    }
    if (match.bomb?.state === 'defused') st.defuses++
    this.dirty.add(match.map)
    this.flush(true)
  }

  summary(mapId) {
    const st = this._get(mapId)
    const decided = Math.max(1, st.attackerWins + st.defenderWins)
    const atkPct = st.rounds ? Math.round((st.attackerWins / decided) * 100) : 50
    const avgSec = st.rounds ? Math.round(st.totalRoundSec / st.rounds) : 0
    const avgFps = st.fpsCount ? Math.round(st.fpsSum / st.fpsCount) : this.currentFps
    const topZone =
      Object.entries(st.zones).sort((a, b) => b[1] - a[1])[0]?.[0] ||
      (mapId === 'blackwater' ? 'Industrial Hall' : 'Skybridge')
    return { ...st, atkPct, defPct: 100 - atkPct, avgSec, avgFps, topZone }
  }
}

// Procedural high-contrast tactical map thumbnails for Home Selector & Loading Screen
export function renderMapThumbnail(canvas, mapId) {
  if (!canvas) return
  const c = canvas.getContext('2d')
  const w = canvas.width
  const h = canvas.height
  c.clearRect(0, 0, w, h)

  if (mapId === 'blackwater') {
    // Moody early-morning overcast valley sky
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#222f35')
    sky.addColorStop(0.55, '#55686b')
    sky.addColorStop(1, '#8c9c9a')
    c.fillStyle = sky
    c.fillRect(0, 0, w, h)

    // Distant forested mountain ridges framing the dam gorge
    c.fillStyle = '#1f3326'
    c.beginPath()
    c.moveTo(0, h * 0.56)
    c.lineTo(w * 0.16, h * 0.24)
    c.lineTo(w * 0.34, h * 0.42)
    c.lineTo(w * 0.66, h * 0.40)
    c.lineTo(w * 0.84, h * 0.22)
    c.lineTo(w, h * 0.48)
    c.lineTo(w, h)
    c.lineTo(0, h)
    c.closePath()
    c.fill()

    // Enormous monumental curved concrete hydroelectric dam spanning center gorge!
    c.fillStyle = '#6c7576'
    c.beginPath()
    c.moveTo(w * 0.22, h * 0.34)
    c.lineTo(w * 0.78, h * 0.34)
    c.lineTo(w * 0.86, h * 0.82)
    c.lineTo(w * 0.14, h * 0.82)
    c.closePath()
    c.fill()
    // Dark vertical concrete buttress ribs
    c.fillStyle = '#474f52'
    for (let i = 0; i < 7; i++) {
      const rx = w * (0.25 + i * 0.082)
      c.fillRect(rx, h * 0.34, w * 0.018, h * 0.48)
    }
    // Cascading whitewater spillway waterfalls plunging down dam center!
    const spill = c.createLinearGradient(0, h * 0.36, 0, h * 0.84)
    spill.addColorStop(0, '#c8d6d6dd')
    spill.addColorStop(1, '#eef5f4ee')
    c.fillStyle = spill
    for (const sx of [0.38, 0.46, 0.54, 0.62]) {
      c.fillRect(w * sx, h * 0.37, w * 0.044, h * 0.44)
    }
    // Warm crest floodlights & industrial gantry crane silhouette
    c.fillStyle = '#c99c38'
    c.fillRect(w * 0.31, h * 0.27, w * 0.06, h * 0.07)
    c.fillStyle = '#ffbe68'
    for (const fx of [0.27, 0.42, 0.58, 0.72]) {
      c.fillRect(w * fx, h * 0.32, 3, 2)
    }

    // Atmospheric mist & deep dark pine silhouette foreground
    const mist = c.createLinearGradient(0, h * 0.62, 0, h)
    mist.addColorStop(0, '#8ba09e00')
    mist.addColorStop(0.45, '#8ba09e88')
    mist.addColorStop(1, '#19261fee')
    c.fillStyle = mist
    c.fillRect(0, h * 0.62, w, h * 0.38)

    // Dark forested pine silhouettes framing left & right edges
    c.fillStyle = '#15251b'
    for (const [tx, th] of [
      [0.05, 0.42],
      [0.12, 0.36],
      [0.19, 0.28],
      [0.82, 0.3],
      [0.89, 0.38],
      [0.95, 0.45]
    ]) {
      c.beginPath()
      c.moveTo(w * tx, h * (1 - th))
      c.lineTo(w * (tx - 0.05), h)
      c.lineTo(w * (tx + 0.05), h)
      c.closePath()
      c.fill()
    }

    // Wet asphalt road & armored 6x6 APC silhouette arriving at bottom center-left with headlights!
    c.fillStyle = '#252c2d'
    c.fillRect(w * 0.24, h * 0.78, w * 0.52, h * 0.22)
    const ax = w * 0.34,
      ay = h * 0.73
    c.fillStyle = '#26342a'
    c.fillRect(ax, ay, 30, 14)
    c.fillStyle = '#c99c38'
    c.fillRect(ax + 2, ay + 6, 24, 2.5)
    c.fillStyle = '#fff0c8'
    c.fillRect(ax + 27, ay + 4, 4, 3)
    c.fillStyle = '#14191a'
    for (const wx of [5, 14, 23]) {
      c.beginPath()
      c.arc(ax + wx, ay + 14, 3.2, 0, Math.PI * 2)
      c.fill()
    }

    // Subtle diagonal morning rain streaks
    c.strokeStyle = '#cfe0de48'
    c.lineWidth = 1
    c.beginPath()
    for (let i = 0; i < 24; i++) {
      const rx = ((i * 47 + 13) % 100) * 0.01 * w
      const ry = ((i * 29 + 7) % 100) * 0.01 * h
      c.moveTo(rx, ry)
      c.lineTo(rx - 2, ry + 7)
    }
    c.stroke()
  } else if (mapId === 'alpine') {
    // High-altitude crisp winter sky gradient
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#122c4f')
    sky.addColorStop(0.55, '#537ea1')
    sky.addColorStop(1, '#c8dae6')
    c.fillStyle = sky
    c.fillRect(0, 0, w, h)

    // Distant jagged snow-capped 3,000m mountain range
    const drawPeaks = (pts, rock, snow) => {
      c.beginPath()
      c.moveTo(0, h)
      for (const [px, py] of pts) c.lineTo(px * w, py * h)
      c.lineTo(w, h)
      c.closePath()
      c.fillStyle = rock
      c.fill()
      // Sunlit snow caps along upper ridge slopes
      c.beginPath()
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i]
        const [x1, y1] = pts[i + 1]
        if (y0 < y1) {
          c.moveTo(x0 * w, y0 * h)
          c.lineTo(x1 * w, y1 * h)
          c.lineTo((x0 + (x1 - x0) * 0.55) * w, (y1 + 0.08) * h)
          c.closePath()
        }
      }
      c.fillStyle = snow
      c.fill()
    }
    drawPeaks(
      [
        [0, 0.58],
        [0.14, 0.24],
        [0.27, 0.45],
        [0.44, 0.16],
        [0.6, 0.42],
        [0.77, 0.2],
        [0.91, 0.38],
        [1, 0.29]
      ],
      '#394c5e',
      '#dfecf5'
    )

    // Deep drifting valley mist
    const mist = c.createLinearGradient(0, h * 0.55, 0, h)
    mist.addColorStop(0, '#bdd3e200')
    mist.addColorStop(0.5, '#c8dce888')
    mist.addColorStop(1, '#253542ee')
    c.fillStyle = mist
    c.fillRect(0, h * 0.55, w, h * 0.45)

    // Cliffside Alpine Outpost architectural silhouette (upper right)
    c.fillStyle = '#24303a'
    c.beginPath()
    c.moveTo(w * 0.42, h)
    c.lineTo(w * 0.48, h * 0.56)
    c.lineTo(w, h * 0.52)
    c.lineTo(w, h)
    c.closePath()
    c.fill()
    // Command Center & Skybridge + Comms Tower silhouette
    c.fillStyle = '#344452'
    c.fillRect(w * 0.54, h * 0.42, w * 0.36, h * 0.15)
    c.fillStyle = '#e7f1f7'
    c.fillRect(w * 0.54, h * 0.41, w * 0.36, h * 0.025)
    // Communications Tower spire & red beacon
    c.strokeStyle = '#7e93a3'
    c.lineWidth = 1.4
    c.beginPath()
    c.moveTo(w * 0.85, h * 0.42)
    c.lineTo(w * 0.865, h * 0.22)
    c.lineTo(w * 0.88, h * 0.42)
    c.stroke()
    c.fillStyle = '#ff4b3e'
    c.beginPath()
    c.arc(w * 0.865, h * 0.21, 2.5, 0, Math.PI * 2)
    c.fill()

    // Warm orange industrial lighting contrast in outpost windows
    c.fillStyle = '#ffab4c'
    for (const [wx, wy, ww] of [
      [0.57, 0.47, 0.06],
      [0.65, 0.47, 0.08],
      [0.76, 0.47, 0.06],
      [0.52, 0.56, 0.05]
    ]) {
      c.fillRect(wx * w, wy * h, ww * w, h * 0.035)
    }

    // Twin steel cables descending from Cable Station across the valley
    c.strokeStyle = '#1b242c'
    c.lineWidth = 1.5
    c.beginPath()
    c.moveTo(0, h * 0.86)
    c.quadraticCurveTo(w * 0.28, h * 0.72, w * 0.55, h * 0.49)
    c.moveTo(0, h * 0.91)
    c.quadraticCurveTo(w * 0.3, h * 0.76, w * 0.57, h * 0.51)
    c.stroke()

    // Signature industrial cable car suspended mid-chasm with warm cabin light!
    const cx = w * 0.27,
      cy = h * 0.67
    c.strokeStyle = '#202a33'
    c.lineWidth = 2
    c.beginPath()
    c.moveTo(cx, cy - 10)
    c.lineTo(cx, cy)
    c.stroke()
    c.fillStyle = '#232e38'
    c.fillRect(cx - 14, cy, 28, 17)
    c.fillStyle = '#ff9f43'
    c.fillRect(cx - 14, cy + 10, 28, 3.5)
    c.fillStyle = '#b9e7ff'
    c.fillRect(cx - 11, cy + 2.5, 9, 6.5)
    c.fillRect(cx + 2, cy + 2.5, 9, 6.5)

    // Light falling snow specks
    c.fillStyle = '#ffffffaa'
    for (let i = 0; i < 28; i++) {
      const sx = ((i * 53 + 17) % 100) * 0.01 * w
      const sy = ((i * 37 + 11) % 100) * 0.01 * h
      c.fillRect(sx, sy, 1.5, 1.5)
    }
  } else if (mapId === 'breakwater') {
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#1a4c74')
    sky.addColorStop(0.55, '#c7b89c')
    sky.addColorStop(0.56, '#275966')
    sky.addColorStop(1, '#193944')
    c.fillStyle = sky
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#4a5d60'
    c.fillRect(w * 0.42, h * 0.44, w * 0.52, h * 0.14)
    c.fillStyle = '#b85c3d'
    c.fillRect(w * 0.54, h * 0.36, w * 0.14, h * 0.08)
    c.fillStyle = '#e8b658'
    c.beginPath()
    c.moveTo(w * 0.14, h * 0.78)
    c.lineTo(w * 0.34, h * 0.72)
    c.lineTo(w * 0.32, h * 0.81)
    c.closePath()
    c.fill()
  } else if (mapId === 'blacktop') {
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#1b456b')
    sky.addColorStop(0.54, '#e4c295')
    sky.addColorStop(0.55, '#4c4c47')
    sky.addColorStop(1, '#2a2f32')
    c.fillStyle = sky
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#333d42'
    c.fillRect(w * 0.12, h * 0.44, w * 0.28, h * 0.13)
    c.fillRect(w * 0.56, h * 0.42, w * 0.3, h * 0.15)
    c.fillStyle = '#ff9b47'
    c.fillRect(w * 0.43, h * 0.47, w * 0.1, h * 0.08)
    // Helicopter silhouette
    c.fillStyle = '#1d262b'
    c.fillRect(w * 0.28, h * 0.24, w * 0.18, h * 0.08)
    c.fillRect(w * 0.2, h * 0.22, w * 0.34, 2)
  } else {
    // Drydock
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#1d4c73')
    sky.addColorStop(0.55, '#dfbe94')
    sky.addColorStop(0.56, '#384346')
    sky.addColorStop(1, '#202a2d')
    c.fillStyle = sky
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#b25235'
    c.fillRect(w * 0.12, h * 0.46, w * 0.28, h * 0.16)
    c.fillStyle = '#377673'
    c.fillRect(w * 0.46, h * 0.43, w * 0.32, h * 0.19)
    c.fillStyle = '#c5b898'
    c.fillRect(w * 0.28, h * 0.38, w * 0.22, h * 0.12)
  }

  // Subtle top/bottom vignette & crisp corner tag
  const vig = c.createLinearGradient(0, 0, 0, h)
  vig.addColorStop(0, '#09111744')
  vig.addColorStop(0.6, '#09111700')
  vig.addColorStop(1, '#091117aa')
  c.fillStyle = vig
  c.fillRect(0, 0, w, h)
}
