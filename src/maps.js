const glyph = {
  floor: '♫',
  dj: '≋',
  bar: 'Y',
  table: '♠',
  exit: '↗',
  club: '♫',
  car: '◆',
  police: '★',
  dispatch: '▣',
  delivery: '✦',
}
export function drawMap(canvas, game, area, large = false, chosen = '') {
  const rect = canvas.getBoundingClientRect()
  if (rect.width < 2 || rect.height < 2) return []
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const width = Math.round(rect.width * dpr),
    height = Math.round(rect.height * dpr)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const c = canvas.getContext('2d'),
    w = rect.width,
    h = rect.height
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.fillStyle = '#171722'
  c.fillRect(0, 0, w, h)
  const club = area === 'club',
    here = game.area === area
  const hero = game.world.hero.root.position,
    car = game.city?.car
  const pos = game.driving && car ? car.root.position : hero
  const scale = large
    ? Math.min((w - 25) / (club ? 34 : 36), (h - 18) / (club ? 29 : 90))
    : club
      ? Math.min(w / 36, h / 19)
      : Math.min(w / 34, h / 21)
  const cx = large ? 0 : pos.x * 0.6,
    cz = large ? 0 : pos.z * (club ? 0.72 : 1)
  const x = (n) => w / 2 + (n - cx) * scale,
    y = (n) => h / 2 + (n - cz) * scale
  const fill = (px, pz, ww, dd, col) => {
    c.fillStyle = col
    c.fillRect(x(px), y(pz), ww * scale, dd * scale)
  }
  const stroke = (px, pz, ww, dd, col, l = 1) => {
    c.strokeStyle = col
    c.lineWidth = l
    c.strokeRect(x(px), y(pz), ww * scale, dd * scale)
  }
  // Streets remain visible around the indoor floor plan.
  for (let i = -5; i < 6; i++)
    for (let j = -9; j < 10; j++) {
      fill(i * 8.7 + 0.5, j * 7.1 + 0.5, 7.5, 5.9, (i + j) % 3 ? '#272733' : '#2c2c37')
      stroke(i * 8.7 + 0.5, j * 7.1 + 0.5, 7.5, 5.9, '#353541', 0.7)
    }
  if (club) {
    fill(-14, -12.5, 28, 25, '#292532')
    stroke(-14, -12.5, 28, 25, '#807685', 1.3)
    fill(-9.22, -12.2, 18.44, 4.6, '#453040')
    stroke(-9.22, -12.2, 18.44, 4.6, '#88677f', 0.95)
    fill(-7.6, -6.62, 15.2, 14.65, '#3a2e42')
    stroke(-7.6, -6.62, 15.2, 14.65, '#75506e', 0.8)
    for (let i = -6; i <= 6; i += 2) fill(i, -6.55, 0.058, 14.4, '#544055')
    for (let j = -6; j <= 7; j += 2) fill(-7.5, j, 15, 0.059, '#544055')
    fill(-13.4, -3.68, 3.0, 9.6, '#594049')
    fill(10.8, -3.1, 2.64, 5.4, '#2b4745')
    for (const [px, pz] of [
      [-12.4, -9.02],
      [11.5, -9.02],
      [-12.3, 8.3],
      [9, 8.3],
    ])
      fill(px, pz, 2.51, 1.18, '#665260')
    fill(-1.35, 11.9, 2.7, 1.08, '#799389')
  } else {
    fill(-6.8, -50, 13.6, 100, '#403d4a')
    for (const s of [-1, 1]) {
      fill(s < 0 ? -12.5 : 6.8, -50, 5.7, 100, '#302e3c')
      fill(s * 6.75, -50, 0.13, 100, '#8d7780')
      for (let j = -11; j < 12; j++) fill(s * 3.34, j * 4.2, 0.1, 1.8, '#666071')
    }
    fill(-0.07, -50, 0.14, 100, '#8d796a')
    for (const j of [-23, 24])
      for (let i = -5; i <= 5; i++) fill(i * 1.15 - 0.28, j, 0.5, 2.35, '#aaa2ad')
    fill(-18.0, -1.8, 5.1, 11.5, '#614052')
  }
  if (here) {
    const crowd = game.world.people.actors
    for (const a of crowd) {
      if (a.role === 'player') continue
      c.fillStyle = a.role === 'police' ? '#74acff' : '#b7a5b188'
      c.beginPath()
      c.arc(x(a.root.position.x), y(a.root.position.z), large ? 1.7 : 1, 0, Math.PI * 2)
      c.fill()
    }
  }
  const places = game.places(area)
  const waypoint = game.waypoint?.area === area ? game.waypoint.id : null
  const pins = []
  for (const place of places) {
    let px = place.x,
      pz = place.z
    if (place.id === 'car' && car) {
      px = car.root.position.x
      pz = car.root.position.z
    }
    if (place.id === 'police' && game.city) {
      px = game.city.police.root.position.x
      pz = game.city.police.root.position.z
    }
    const sx = x(px),
      sy = y(pz)
    if (waypoint === place.id && here) {
      c.strokeStyle = '#dfff7a'
      c.setLineDash([3, 4])
      c.lineWidth = 1.2
      c.beginPath()
      c.moveTo(x(pos.x), y(pos.z))
      c.lineTo(sx, sy)
      c.stroke()
      c.setLineDash([])
    }
    const rad = large ? 9.2 : 5.9
    c.fillStyle = '#191923'
    c.strokeStyle = place.color
    c.lineWidth = 1.15
    c.beginPath()
    c.arc(sx, sy, rad, 0, Math.PI * 2)
    c.fill()
    c.stroke()
    if (chosen === place.id || waypoint === place.id) {
      c.strokeStyle = '#dcff78'
      c.lineWidth = 1.4
      c.beginPath()
      c.arc(sx, sy, rad + 3.5, 0, Math.PI * 2)
      c.stroke()
    }
    c.fillStyle = place.color
    c.font = (large ? '13' : '8') + 'px Arial'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(glyph[place.id] || '•', sx, sy + 0.5)
    pins.push({ x: sx, y: sy, id: place.id })
  }
  if (here) {
    const angle = game.driving ? game.city.car.root.rotation.y : game.world.hero.root.rotation.y
    const xx = x(pos.x),
      yy = y(pos.z)
    c.save()
    c.translate(xx, yy)
    c.rotate(-angle + Math.PI)
    c.shadowColor = '#caff72'
    c.shadowBlur = 5
    c.beginPath()
    c.moveTo(0, -6.2)
    c.lineTo(4.2, 4.4)
    c.lineTo(0, 2.55)
    c.lineTo(-4.2, 4.4)
    c.closePath()
    c.fillStyle = '#e5ff92'
    c.fill()
    c.shadowBlur = 0
    c.strokeStyle = '#151d16'
    c.lineWidth = 1
    c.stroke()
    c.restore()
  }
  c.textAlign = 'left'
  c.textBaseline = 'top'
  c.fillStyle = '#ede7e9'
  c.font = '600 9px Barlow'
  c.fillText('N', 7, 5)
  c.fillStyle = '#e2daea'
  c.beginPath()
  c.moveTo(10.3, 16)
  c.lineTo(7.4, 21.3)
  c.lineTo(13.1, 21.3)
  c.fill()
  return pins
}
export function compass(canvas, yaw) {
  const c = canvas.getContext('2d'),
    w = 324,
    h = 56
  c.clearRect(0, 0, w, h)
  const deg = ((((-yaw * 180) / Math.PI) % 360) + 360) % 360,
    names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  c.textAlign = 'center'
  c.textBaseline = 'bottom'
  for (let i = -6; i <= 6; i++) {
    const d = Math.floor(deg / 15) * 15 + i * 15,
      pos = w / 2 + (d - deg) * 2.35,
      major = d % 45 === 0
    c.fillStyle = major ? '#f3eee9' : '#e0d9e5ad'
    c.fillRect(pos, major ? 28 : 32, 2, major ? 8 : 5)
    if (major) {
      c.font = '600 18px Barlow'
      c.fillText(names[(((d / 45) % 8) + 8) % 8], pos, 25)
    }
  }
  c.fillStyle = '#ddff78'
  c.beginPath()
  c.moveTo(w / 2, 46)
  c.lineTo(w / 2 - 5, 54)
  c.lineTo(w / 2 + 5, 54)
  c.fill()
}
export function albumArt(canvas, idx) {
  const c = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height
  const palettes = [
    ['#321c48', '#ebaece', '#f5639b', '#854fce'],
    ['#102e3a', '#a2edcd', '#52cbd7', '#20758a'],
    ['#482234', '#ffdb8c', '#eb7954', '#a03b59'],
  ]
  const [base, top, mid, end] = palettes[idx]
  c.fillStyle = base
  c.fillRect(0, 0, w, h)
  c.save()
  c.translate(w * 0.53, h * 0.48)
  c.rotate(-0.24)
  const g = c.createLinearGradient(0, -h * 0.35, 0, h * 0.34)
  g.addColorStop(0, top)
  g.addColorStop(0.5, mid)
  g.addColorStop(1, end)
  c.fillStyle = g
  c.beginPath()
  c.arc(0, 0, w * 0.34, 0, Math.PI * 2)
  c.fill()
  c.clip()
  for (let i = 0; i < 17; i++) {
    c.fillStyle = base
    c.fillRect(-w * 0.4, -h * 0.21 + i * h * 0.036, w * 0.8, (i / 20) * h * 0.03)
  }
  c.restore()
  c.strokeStyle = top
  c.lineWidth = w * 0.013
  c.beginPath()
  c.ellipse(w * 0.49, h * 0.53, w * 0.51, h * 0.123, -0.55, 0, Math.PI * 2)
  c.stroke()
  c.fillStyle = top
  c.font = 'italic 800 ' + w * 0.065 + 'px Condensed'
  c.fillText(['LUX VECTOR', 'MIDNIGHT ARRAY', 'ION THEORY'][idx], w * 0.07, h * 0.94)
}
