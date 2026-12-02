import { mapCrew } from './multiplayer.js'
import {
  routes,
  coastX,
  beachX,
  EDGE,
  WORLD_SIZE,
  makeCell,
  cellIndex,
  CELL_COUNT,
} from './city-layout.js'

let atlas
const detailTiles = new Map()
function coast(c, start, end, offset) {
  c.beginPath()
  for (let z = start; z <= end + 32; z += 32) {
    const x = coastX(z) + offset
    if (z === start) c.moveTo(x, z)
    else c.lineTo(x, z)
  }
}
function streetLines(c, scale) {
  c.lineJoin = 'round'
  c.lineCap = 'butt'
  for (const kind of ['street', 'avenue', 'highway'])
    for (const r of routes) {
      if (r.kind !== kind) continue
      c.beginPath()
      r.path.forEach((v, i) => (i ? c.lineTo(v.x, v.z) : c.moveTo(v.x, v.z)))
      c.strokeStyle = kind === 'highway' ? '#3c302e' : '#252837'
      c.lineWidth = r.width + Math.max(1, 0.95 / scale)
      c.stroke()
      c.strokeStyle = kind === 'highway' ? '#cd9b65' : kind === 'avenue' ? '#8d8995' : '#666777'
      c.lineWidth = Math.max(0.67 / scale, r.width * 0.87)
      c.stroke()
      if (kind === 'highway') {
        c.strokeStyle = '#6f5955'
        c.lineWidth = Math.max(1.3, 0.42 / scale)
        c.stroke()
      }
    }
}
function drawLots(c, tile) {
  c.fillStyle = '#474550'
  for (const b of tile.buildings) c.fillRect(b.x - b.w * 0.5, b.z - b.d * 0.5, b.w, b.d)
}
function baseAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1600
  const c = canvas.getContext('2d'),
    s = canvas.width / WORLD_SIZE
  c.setTransform(s, 0, 0, s, canvas.width / 2, canvas.height / 2)
  c.fillStyle = '#2e343b'
  c.fillRect(-EDGE, -EDGE, WORLD_SIZE, WORLD_SIZE)
  c.fillStyle = '#313a3c'
  c.fillRect(-EDGE, -EDGE, WORLD_SIZE, 1150)
  c.fillStyle = '#37343f'
  c.fillRect(-550, -750, 1410, 1520)
  c.fillStyle = '#393942'
  c.fillRect(-EDGE, 735, 1365, 1265)
  for (let i = 0; i < CELL_COUNT; i++)
    for (let j = 0; j < CELL_COUNT; j++) drawLots(c, makeCell(i, j))
  coast(c, -EDGE, EDGE, -255)
  c.lineTo(EDGE, EDGE + 50)
  c.lineTo(EDGE, -EDGE)
  c.closePath()
  c.fillStyle = '#6a615e'
  c.fill()
  coast(c, -EDGE, EDGE, 0)
  c.lineTo(EDGE, EDGE + 50)
  c.lineTo(EDGE, -EDGE)
  c.closePath()
  c.fillStyle = '#27404c'
  c.fill()
  for (const n of [-18, 0, 31, 68, 119, 174]) {
    coast(c, -EDGE, EDGE, n)
    c.strokeStyle = n === 0 ? '#91b0a9' : n < 0 ? '#84796e' : '#385461'
    c.lineWidth = n === 0 ? 4 : 1.8
    c.stroke()
  }
  for (let i = -2000; i <= 2000; i += 250) {
    c.strokeStyle = '#a9a4ac18'
    c.lineWidth = 1
    c.beginPath()
    c.moveTo(i, -EDGE)
    c.lineTo(i, EDGE)
    c.moveTo(-EDGE, i)
    c.lineTo(EDGE, i)
    c.stroke()
  }
  streetLines(c, s)
  c.fillStyle = '#74717a'
  c.fillRect(1778, 294.2, 32, 15.6)
  c.fillStyle = '#bbb2a4'
  c.fillRect(1632, 239.6, 318, 10.8)
  return canvas
}
const indicators = {
  club: '♫',
  car: '◆',
  police: '★',
  dispatch: '▣',
  highway: '8',
  beach: '≈',
  port: '⚓',
  arcade: '✧',
  delivery: '✦',
}
export function outdoorMap(c, w, h, game, large, chosen) {
  atlas ||= baseAtlas()
  const here = game.area === 'street',
    p = here ? game.position : { x: 0, z: 0 },
    places = game.places('street')
  const selected = places.find((v) => v.id === chosen),
    local = large && game.ui?.mapZoom === 'local',
    overview = large && !local
  const center = overview ? { x: 0, z: 0 } : local && selected ? game.locationOf(selected) : p
  const scale = overview
    ? Math.min((w - 16) / WORLD_SIZE, (h - 16) / WORLD_SIZE)
    : local
      ? Math.min(w / 184, h / 172)
      : game.inCar
        ? Math.min(w / 160, h / 112)
        : Math.min(w / 67, h / 44)
  const cx = center.x,
    cz = center.z,
    x = (n) => w / 2 + (n - cx) * scale,
    y = (n) => h / 2 + (n - cz) * scale
  c.fillStyle = '#20242e'
  c.fillRect(0, 0, w, h)
  c.save()
  c.translate(x(0), y(0))
  c.scale(scale, scale)
  c.drawImage(atlas, -EDGE, -EDGE, WORLD_SIZE, WORLD_SIZE)
  if (!overview) {
    c.fillStyle = '#35343f'
    const left = cx - w / 2 / scale,
      top = cz - h / 2 / scale
    if (cx + w / 2 / scale < beachX(cz) - 35) {
      c.fillRect(left, top, w / scale, h / scale)
      for (let i = cellIndex(left); i <= cellIndex(cx + w / 2 / scale); i++)
        for (let j = cellIndex(top); j <= cellIndex(cz + h / 2 / scale); j++) {
          const key = i + ':' + j
          if (!detailTiles.has(key)) {
            if (detailTiles.size > 20) detailTiles.clear()
            detailTiles.set(key, makeCell(i, j))
          }
          drawLots(c, detailTiles.get(key))
        }
    }
    if (Math.abs(cx) < 150 && Math.abs(cz) < 160) {
      for (let j = -4; j <= 4; j++)
        for (const side of [-1, 1]) {
          c.fillStyle = '#55505f'
          c.fillRect(side < 0 ? -23 : 13, j * 10.7 - 5.2, 10, 10.25)
        }
      c.fillStyle = '#735066'
      c.fillRect(-19, -2.4, 6.4, 12.8)
    }
    streetLines(c, scale)
    c.fillStyle = '#74717a'
    c.fillRect(1778, 294.2, 32, 15.6)
    c.fillStyle = '#ad9a83'
    c.fillRect(1632, 239.6, 318, 10.8)
  }
  c.restore()
  if (overview) {
    c.font = '600 ' + (w < 280 ? 7 : 9) + 'px Barlow'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#bcb8c4'
    for (const [name, px, pz] of [
      ['NORTH HEIGHTS', -390, -1240],
      ['WEST TERRACE', -1320, 160],
      ['PALM GARDENS', 484, 754],
    ])
      c.fillText(name, x(px), y(pz))
  }
  if (here) {
    const route = game.guidance()
    if (route) {
      c.beginPath()
      c.moveTo(x(p.x), y(p.z))
      for (const v of route) c.lineTo(x(v.x), y(v.z))
      c.strokeStyle = '#1c2929'
      c.lineWidth = 4.5
      c.stroke()
      c.strokeStyle = '#dafa87'
      c.lineWidth = 2.2
      c.stroke()
    }
    if (!overview)
      for (const a of game.city.people.actors) {
        if (a.role === 'player') continue
        const pos = a.root.position
        c.fillStyle = a.role === 'police' ? '#86b9ff' : '#c2adc3'
        c.fillRect(x(pos.x) - 1, y(pos.z) - 1, 2, 2)
      }
  }
  const pins = []
  for (const v of places) {
    const loc = game.locationOf(v)
    if (overview && Math.hypot(loc.x, loc.z) < 146 && v.id !== 'club') continue
    const sx = x(loc.x),
      sy = y(loc.z)
    if (sx < 0 || sx > w || sy < 0 || sy > h) continue
    const rad = large ? 8.3 : 5.5
    if (v.id === chosen || game.waypoint?.id === v.id) {
      c.strokeStyle = '#ddff80'
      c.lineWidth = 1
      c.beginPath()
      c.arc(sx, sy, rad + 3.4, 0, 2 * Math.PI)
      c.stroke()
    }
    c.fillStyle = '#1c202a'
    c.strokeStyle = v.color
    c.lineWidth = 1.2
    c.beginPath()
    c.arc(sx, sy, rad, 0, 2 * Math.PI)
    c.fill()
    c.stroke()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = (large ? 12 : 8) + 'px Arial'
    c.fillStyle = v.color
    c.fillText(indicators[v.id] || '•', sx, sy + 0.7)
    pins.push({ x: sx, y: sy, id: v.id, cluster: overview && v.id === 'club' })
    if (overview && ['port', 'beach', 'club'].includes(v.id)) {
      c.textAlign = v.id === 'beach' ? 'right' : 'left'
      c.font = '800 12px Condensed'
      c.fillStyle = '#f5eddf'
      c.shadowColor = '#24242e'
      c.shadowBlur = 3
      c.fillText(
        v.id === 'club' ? 'NEON MILE' : v.name.toUpperCase(),
        sx + (v.id === 'beach' ? -11 : 11),
        sy + 5
      )
      c.shadowBlur = 0
    }
  }
  mapCrew(c,game,'street',x,y)
  if (here) {
    const sx = x(p.x),
      sy = y(p.z),
      angle = game.inCar ? game.city.car.root.rotation.y : game.world.hero.root.rotation.y
    c.save()
    c.translate(sx, sy)
    c.rotate(Math.PI - angle)
    c.fillStyle = '#e0ff82'
    c.strokeStyle = '#26311e'
    c.lineWidth = 1.3
    c.beginPath()
    c.moveTo(0, -6.3)
    c.lineTo(4.2, 4.8)
    c.lineTo(0, 2.6)
    c.lineTo(-4.2, 4.8)
    c.closePath()
    c.fill()
    c.stroke()
    c.restore()
  }
  const unit = overview ? 500 : local ? 40 : game.inCar ? 25 : 10,
    len = scale * unit
  c.fillStyle = '#f1e9db'
  c.font = '600 9px Barlow'
  c.textBaseline = 'top'
  c.textAlign = 'left'
  c.fillText('N', 7, 5)
  c.fillRect(9, 17, 1, 5)
  c.strokeStyle = '#d7d2c9'
  c.lineWidth = 1
  c.beginPath()
  c.moveTo(8, h - 8)
  c.lineTo(8, h - 5)
  c.lineTo(8 + len, h - 5)
  c.lineTo(8 + len, h - 8)
  c.stroke()
  c.textBaseline = 'bottom'
  c.fillText(unit + ' m', 8, h - 8)
  return pins
}
