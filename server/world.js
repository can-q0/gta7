import { EDGE, isWater, barrierClear, floorHeight } from '../src/city-layout.js'
import { clamp } from '../src/random.js'
import { clubPlaces, streetPlaces, stations, loadout } from '../shared/places.js'
import { capacity, crewNames } from '../shared/network.js'
import { routesOnFoot, walkerAt } from '../shared/pedestrians.js'
import { clubCast, clubReach, socialDistance, guestRoam, onDanceFloor, fiveDuration, nextDropBeat } from '../shared/club.js'
import { emptyTable, tableAction, tableTick, viewTable } from '../shared/table.js'

const near = (p, x, z, radius) => Math.hypot(p.x - x, p.z - z) < radius
const bartender = clubCast.find((npc) => npc.role === 'bar')
const dealer = clubCast.find((npc) => npc.role === 'dealer')
function withinClubReach(npc, p) {
  // Clients resolve crowd contacts locally, within each guest's home radius.
  const offset = npc.role === 'guest' ? guestRoam : 0
  return socialDistance(npc, p) <= clubReach + offset + 0.05
}
const bpms = [126, 118, 136]
const deckPos = { x: 10.9, z: -1.1 }
const delivery = { pickup: [9.7, -31.7], drop: [9.7, 21.2] }
export const elapsed = (w, now) => (now - w.started) / 1000

export function newWorld(now) {
  return {
    started: now,
    lastTick: now,
    players: {},
    keys: {},
    car: {
      at: now,
      x: -5.16,
      y: 0.022,
      z: 1,
      yaw: Math.PI,
      speed: 0,
      steer: 0,
      driver: null,
      passenger: null
    },
    police: { x: -8.68, z: 0.3, yaw: -0.61, speed: 0, target: null },
    music: { track: 0, since: now, show: 'orbit' },
    job: { stage: '', team: [] },
    targets: Array(15).fill(0),
    walkers: {},
    table: emptyTable()
  }
}

export function join(w, key, online, now, slotLimit = capacity) {
  if (online.size >= capacity) return null
  let p = w.players[w.keys[key]]
  const occupied = new Set([...online].map((id) => w.players[id]?.slot))
  const slot = crewNames.findIndex((_, i) => i < slotLimit && !occupied.has(i))
  if (slot < 0) return null
  if (!p) {
    const id = crypto.randomUUID()
    p = {
      id,
      cash: 2500,
      seen: {},
      heat: 0,
      tags: 0,
      weapon: 0,
      energy: 100,
      lastShot: 0,
      lastNoise: 0,
      lastReport: 0,
      lastFine: 0,
      soda: 0,
      fizz: 0,
      talk: null,
      area: 'club',
      x: (slot % 4 - 1.5) * 0.85,
      y: 0,
      z: 4.2 + Math.floor(slot / 4) * 1.2,
      yaw: Math.PI,
      anim: 'idle',
      style: 0,
      rev: 0,
      speed: 0,
      nextTip: 0
    }
    w.players[id] = p
    w.keys[key] = id
  }
  p.slot = slot
  p.name = crewNames[slot]
  stopTalking(w, p, now)
  p.speed = 0
  p.anim = 'idle'
  p.social = null
  p.nextTip = 0
  p.lastPose = now
  p.driveTime = null
  p.credit = 1
  p.rev++
  return p
}
function stopTalking(w, p, now) {
  if (p.talk != null && w.walkers[p.talk]?.talker === p.id) {
    const old = w.walkers[p.talk]
    w.walkers[p.talk] = { z: old.z, dir: old.dir, at: elapsed(w, now) }
  }
  p.talk = null
}
function park(w, now) {
  if (w.car.passenger) dismount(w, w.players[w.car.passenger], now)
  w.car.driver = null
  w.car.at = now
  w.car.speed = 0
  w.car.steer = 0
  w.car.brake = false
  w.car.slip = 0
}
function relocate(w, p, area, x, z, yaw, now) {
  stopTalking(w, p, now)
  Object.assign(p, {
    social: null,
    area,
    x,
    z,
    y: area === 'street' ? floorHeight(x, z) : 0,
    yaw,
    anim: 'idle',
    speed: 0,
    nextTip: 0,
    lastPose: now,
    driveTime: null,
    credit: 1,
    rev: p.rev + 1
  })
}
function dismount(w, p, now) {
  const c = w.car
  const side = c.passenger === p.id ? -1.75 : 1.75
  if (c.passenger === p.id) c.passenger = null
  else park(w, now)
  relocate(w, p, 'street', c.x + Math.cos(c.yaw) * side, c.z - Math.sin(c.yaw) * side, c.yaw, now)
}
export function disconnect(w, p, now) {
  if (w.car.driver === p.id || w.car.passenger === p.id) dismount(w, p, now)
  stopTalking(w, p, now)
  p.social = null
  p.anim = 'idle'
  p.speed = 0
  p.nextTip = 0
}

function travel(w, p, m, now) {
  const area = m.area
  if (!['street', 'club'].includes(area)) return 'Choose a map destination.'
  let place = (area === 'street' ? streetPlaces : clubPlaces).find((v) => v.id === m.place)
  if (area === 'street' && m.place === 'delivery' && w.job.stage) {
    const [x, z] = delivery[w.job.stage]
    place = { arrival: [x - 0.58, z, -Math.PI / 2] }
  }
  if (m.place === 'door') {
    if (area === 'club' && p.area === 'street' && near(p, -12.25, 4, 3))
      place = { arrival: [0, 10, 0] }
    if (area === 'street' && p.area === 'club' && near(p, 0, 12.2, 2.8))
      place = { arrival: [-9.13, 4, -1.36] }
  }
  if (!place) return 'That destination is unavailable.'
  const car = w.car
  if (place.parking && (m.drive || car.driver === p.id)) {
    if (car.driver && car.driver !== p.id) return 'A crew member is driving the Comet.'
    const [x, z, yaw] = place.parking
    Object.assign(car, {
      at: now,
      x,
      z,
      y: floorHeight(x, z) + 0.022,
      yaw,
      speed: 0,
      steer: 0,
      driver: p.id
    })
    relocate(w, p, 'street', x, z, yaw, now)
    if (car.passenger) relocate(w, w.players[car.passenger], 'street', x, z, yaw, now)
    p.seen.drive = true
    return
  }
  if (car.driver === p.id) park(w, now)
  else if (car.passenger === p.id) car.passenger = null
  let [x, z, yaw] = place.arrival
  if (area === 'street' && m.place === 'car') {
    x = car.x + Math.cos(car.yaw) * 1.75
    z = car.z - Math.sin(car.yaw) * 1.75
    yaw = car.yaw + Math.PI * 0.5
  }
  if (area === 'street' && m.place === 'police') {
    x = w.police.x - 1.26
    z = w.police.z + 0.73
  }
  relocate(w, p, area, x, z, yaw + Math.PI, now)
}

// Anchor the driver's monotonic sample clock to room time. Packets delayed in
// transit can then arrive together and still describe distinct moments. Only
// playback uses this timestamp; movement credit and collisions use server time.
function carSampleTime(p, car, driveTime, now) {
  const previous = p.driveTime
  p.driveTime = Number.isSafeInteger(driveTime) && driveTime >= 0 ? driveTime : null
  if (p.driveTime === null || previous == null || driveTime < previous || car.at == null) return now
  const earliest = Math.min(now, Math.max(car.at, now - 1500))
  return clamp(car.at + (driveTime - previous), earliest, now)
}

export function move(w, p, m, now) {
  if (m.rev !== p.rev) return false
  const { x, y, z, yaw, speed } = m
  if (![x, y, z, yaw, speed].every(Number.isFinite) || Math.abs(yaw) > 1e6 || y < -2 || y > 4.5)
    return false
  if (w.car.passenger === p.id) return true
  const car = w.car.driver === p.id
  const club = p.area === 'club'
  if (Math.abs(x) > (club ? 13.38 : EDGE) || Math.abs(z) > (club ? 12 : EDGE)) return false
  if (car && (isWater(x, z) || !barrierClear(x, z, 1.05))) return false
  const max = car ? 55 : p.soda > now ? 7.1 : 5.6
  const dt = clamp((now - p.lastPose) / 1000, 0, 2)
  const credit = Math.min(max * 1.5 + 0.5, p.credit + dt * max)
  const distance = Math.hypot(x - p.x, z - p.z)
  if (distance > credit + 0.02) return false
  p.credit = Math.max(0, credit - distance)
  p.lastPose = now
  p.x = x
  p.z = z
  p.y = y
  p.yaw = yaw % (2 * Math.PI)
  p.speed = clamp(speed, car ? -8 : 0, max)
  p.style = [0, 1, 2].includes(m.style) ? m.style : 0
  if (p.social && (m.anim === 'walk' || !near(p, p.social.x, p.social.z, 0.9))) p.social = null
  p.anim = !car && m.anim === 'walk' ? 'walk' : 'idle'
  if (p.social?.kind === 'five') p.anim = 'five'
  else if (club && m.anim === 'dance' && (onDanceFloor(x, z) || p.social?.kind === 'dance'))
    p.anim = 'dance'
  const earnsTips = p.anim === 'dance' && onDanceFloor(x, z)
  if (earnsTips && !p.nextTip) p.nextTip = now + (32 * 60000) / bpms[w.music.track]
  if (!earnsTips) p.nextTip = 0
  if (car)
    Object.assign(w.car, {
      at: carSampleTime(p, w.car, m.driveTime, now),
      x,
      y,
      z,
      yaw: p.yaw,
      speed: p.speed,
      steer: clamp(Number(m.steer) || 0, -1, 1),
      brake: m.brake === true,
      slip: clamp(Number(m.slip) || 0, 0, 1)
    })
  if (car && w.car.passenger)
    Object.assign(w.players[w.car.passenger], { x, y, z, yaw: p.yaw, speed: p.speed })
  return true
}

function disturbance(w, p, x, z, now) {
  if (now - p.lastReport < 6000) return
  p.lastReport = now
  p.lastNoise = now
  p.heat = Math.min(5, p.heat + 1)
  const t = elapsed(w, now)
  for (const r of routesOnFoot) {
    const at = walkerAt(r, t, w.walkers[r.id])
    if (near(at, x, z, 29) && !w.walkers[r.id]?.talker)
      w.walkers[r.id] = { z: at.z, dir: at.z >= z ? 1 : -1, at: t, startled: true }
  }
}

function shot(w, p, m, now, events) {
  const gear = loadout[p.weapon]
  if (
    !gear?.delay ||
    p.area !== 'street' ||
    w.car.driver === p.id ||
    w.car.passenger === p.id ||
    now - p.lastShot < gear.delay * 1000 - 8 ||
    p.energy < gear.cost
  )
    return
  const { origin, dir } = m
  if (
    ![origin, dir].every((v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) ||
    Math.hypot(origin[0] - p.x, origin[2] - p.z) > 2.1 ||
    Math.abs(origin[1] - p.y) > 3
  )
    return
  const norm = Math.hypot(...dir)
  if (norm < 0.95 || norm > 1.05) return
  p.energy -= gear.cost
  p.lastShot = now
  const t = elapsed(w, now),
    range = p.weapon === 3 ? 42 : 115
  const targets = stations
    .flatMap((s, i) =>
      Array.from({ length: 5 }, (_, k) => ({
        id: i * 5 + k,
        x: s.x + (k - 2) * 3.75 + 0.62 * Math.sin(t * 0.68 + k * 1.85 + i),
        y: 1.8 + 0.54 * Math.sin(t * 1.2 + k * 1.85 + i),
        z: s.z - 13 - (k % 2) * 3.5,
        radius: 1.02
      }))
    )
    .filter((v) => w.targets[v.id] <= now)
  const people = routesOnFoot
    .map((r) => ({ ...walkerAt(r, t, w.walkers[r.id]), id: r.id }))
    .concat([
      { ...w.police, id: 72 },
      { x: 8.81, z: 13.6, id: 75 }
    ])
    .map((v) => ({ ...v, y: floorHeight(v.x, v.z) + 1.15, person: true, radius: 0.48 }))
  const hitIds = new Set(),
    flinches = new Set()
  for (const angle of p.weapon === 3 ? [0, -0.11, 0.11, -0.23, 0.23] : [0]) {
    const dx = dir[0] * Math.cos(angle) + dir[2] * Math.sin(angle),
      dy = dir[1],
      dz = dir[2] * Math.cos(angle) - dir[0] * Math.sin(angle)
    let best = range,
      hit = null
    for (const v of [...targets, ...people]) {
      const rx = v.x - origin[0],
        ry = v.y - origin[1],
        rz = v.z - origin[2]
      const d = rx * dx + ry * dy + rz * dz
      if (d >= 0 && d < best && Math.hypot(rx - d * dx, ry - d * dy, rz - d * dz) < v.radius) {
        best = d
        hit = v
      }
    }
    if (hit?.person) {
      flinches.add(hit.id)
      disturbance(w, p, hit.x, hit.z, now)
    } else if (hit) hitIds.add(hit.id)
  }
  for (const id of hitIds) {
    w.targets[id] = now + 3400
    p.tags++
  }
  if (!stations.some((s) => near(p, s.x, s.z, 46))) disturbance(w, p, p.x, p.z, now)
  events.push({
    kind: 'shot',
    id: p.id,
    weapon: p.weapon,
    origin,
    dir,
    hits: [...hitIds],
    flinches: [...flinches]
  })
}

export function act(w, p, m, online, now, events) {
  if (m.rev !== p.rev) return 'Your position changed. Try again.'
  const car = w.car
  switch (m.action) {
    case 'travel':
      return travel(w, p, m, now)
    case 'enter':
      if (car.driver || p.area !== 'street' || !near(p, car.x, car.z, 3.5))
        return 'The Comet is unavailable.'
      relocate(w, p, 'street', car.x, car.z, car.yaw, now)
      car.driver = p.id
      car.at = now
      p.seen.drive = true
      break
    case 'ride':
      if (
        !car.driver ||
        car.driver === p.id ||
        car.passenger ||
        p.area !== 'street' ||
        !near(p, car.x, car.z, 3.5) ||
        Math.abs(car.speed) > 3
      )
        return 'Wait beside the stopped Comet for the passenger seat.'
      car.passenger = p.id
      relocate(w, p, 'street', car.x, car.z, car.yaw, now)
      break
    case 'leaveCar':
      if (car.driver === p.id || car.passenger === p.id) dismount(w, p, now)
      break
    case 'equip':
      if (Number.isInteger(m.index) && loadout[m.index]) p.weapon = m.index
      break
    case 'mix':
      if ([0, 1, 2].includes(m.track)) {
        w.music.track = m.track
        w.music.since = now
        w.music.dropBeat = null
        for (const q of Object.values(w.players))
          if (q.nextTip) q.nextTip = now + (32 * 60000) / bpms[m.track]
      }
      if (['orbit', 'rush', 'drift'].includes(m.show)) w.music.show = m.show
      break
    case 'drink': {
      const alongBar = Math.abs(p.x + 10.78) <= 2.8 && Math.abs(p.z - 1.15) <= 5.3
      if (p.area !== 'club' || (!alongBar && !withinClubReach(bartender, p)))
        return 'Visit the Eclipse bar.'
      if (!['soda', 'fizz'].includes(m.item)) return 'Choose a drink.'
      const cost = m.item === 'soda' ? 10 : 25
      if (p.cash < cost) return 'Your wallet is short.'
      p.cash -= cost
      p[m.item] = now + (m.item === 'soda' ? 30000 : 60000)
      events.push({
        kind: 'notice',
        to: p.id,
        text:
          m.item === 'soda'
            ? 'Citrus soda · Sprint boost for 30 seconds'
            : 'Midnight fizz · Double tips for one minute'
      })
      break
    }
    case 'job': {
      if (p.area !== 'street') return 'Visit Night Dispatch.'
      if (m.stage !== w.job.stage) return 'Your crew has already completed that step.'
      if (!m.stage) {
        if (!near(p, 10.64, -7.46, 3)) return 'Visit Night Dispatch.'
        w.job = { stage: 'pickup', team: [...online] }
        events.push({
          kind: 'notice',
          text: 'Crew delivery · Collect the crate at Satellite Records'
        })
      } else {
        if (!near(p, ...delivery[m.stage], 2.8)) return 'Move closer to the delivery stop.'
        if (!w.job.team.includes(p.id)) w.job.team.push(p.id)
        if (m.stage === 'pickup') {
          w.job.stage = 'drop'
          events.push({ kind: 'notice', text: 'Crate collected · Deliver it to Mile Diner' })
        } else {
          for (const id of w.job.team) {
            w.players[id].cash += 250
            w.players[id].seen.courier = true
          }
          w.job = { stage: '', team: [] }
          events.push({ kind: 'notice', text: 'Delivery complete · $250 per crew member' })
        }
      }
      break
    }
    case 'cards':
      if (p.area !== 'club' || (!near(p, deckPos.x, deckPos.z, 3.7) && !withinClubReach(dealer, p)))
        return 'Visit the blackjack table.'
      return tableAction(w.table, w.players, p.id, m, now)
    case 'noise':
      if (now - (p.lastHorn || 0) < 580) break
      if (p.area === 'street' && now - p.lastNoise < 7000 && now - p.lastFine > 5000)
        p.heat = Math.min(5, p.heat + 1)
      p.lastHorn = now
      if (p.area === 'street') p.lastNoise = now
      events.push({ kind: 'noise', id: p.id, area: p.area, x: p.x, z: p.z })
      break
    case 'shot':
      shot(w, p, m, now, events)
      break
    case 'clubSocial': {
      if (m.kind === 'end') {
        if (!p.social) break
        p.social = null
        p.anim = 'idle'
        p.nextTip = 0
        break
      }
      const npc = clubCast.find((a) => a.id === m.npc)
      if (p.area !== 'club' || !npc || p.talk !== npc.id || !withinClubReach(npc, p))
        return 'Talk to someone nearby first.'
      if (m.kind === 'drop' && npc.role === 'dj') {
        const beat = ((now - w.music.since) * bpms[w.music.track]) / 60000
        if (w.music.dropBeat != null && beat < w.music.dropBeat + 8) return 'Lux already has a drop queued.'
        w.music.dropBeat = nextDropBeat(beat)
      } else if (npc.role === 'guest' && ['dance', 'five'].includes(m.kind)) {
        p.social = { kind: m.kind, npc: npc.id, at: elapsed(w, now), yaw: p.yaw, x: p.x, z: p.z }
        p.anim = m.kind
      } else return 'That action is unavailable here.'
      stopTalking(w, p, now)
      break
    }
    case 'talk': {
      stopTalking(w, p, now)
      if (!Number.isInteger(m.npc) || m.npc < 0 || m.npc > 98) break
      if (p.area === 'club') {
        const npc = clubCast.find((a) => a.id === m.npc)
        if (!npc || !withinClubReach(npc, p)) return 'Move closer to talk.'
        if ([...online].some((id) => {
          const other = w.players[id]
          return id !== p.id && other.area === 'club' && (other.talk === npc.id || other.social?.npc === npc.id)
        })) return npc.name + ' is with another crew member.'
        p.social = null
      }
      const route = p.area === 'street' && routesOnFoot.find((r) => r.id === m.npc)
      if (route) {
        const t = elapsed(w, now),
          at = walkerAt(route, t, w.walkers[route.id])
        if (!near(p, at.x, at.z, 3) || w.walkers[route.id]?.talker) break
        w.walkers[route.id] = { at: t, z: at.z, dir: at.dir, talker: p.id }
      }
      p.talk = m.npc
      break
    }
    default:
      return 'Unknown room action.'
  }
}

export function tick(w, online, now, events) {
  const dt = clamp((now - w.lastTick) / 1000, 0, 1.5)
  w.lastTick = now
  let important = tableTick(w.table, w.players, now)
  let suspect = null
  const cop = w.police
  for (const id of online) {
    const p = w.players[id]
    if (p.social?.kind === 'five' && elapsed(w, now) - p.social.at >= fiveDuration) {
      p.social = null
      p.anim = 'idle'
      important = true
    }
    if (now - p.lastShot > 500) p.energy = Math.min(100, p.energy + dt * 20)
    if (p.nextTip && now >= p.nextTip && p.anim === 'dance') {
      const tip = p.fizz > now ? 40 : 20
      p.cash += tip
      p.seen.dance = true
      p.nextTip = now + (32 * 60000) / bpms[w.music.track]
      events.push({ kind: 'notice', to: id, text: 'Dance floor tip · +$' + tip })
      important = true
    }
    if (p.area !== 'street' || !p.heat) continue
    const dist = Math.hypot(p.x - cop.x, p.z - cop.z)
    if (now - p.lastNoise > 30000 && dist > 12) {
      p.heat--
      p.lastNoise = now
      important = true
    }
    if (
      p.heat &&
      (!suspect ||
        p.heat > suspect.heat ||
        (p.heat === suspect.heat && dist < Math.hypot(suspect.x - cop.x, suspect.z - cop.z)))
    )
      suspect = p
  }
  cop.target = suspect?.id ?? null
  if (
    !suspect &&
    [...online].some((id) => w.players[id].area === 'street' && w.players[id].talk === 72)
  ) {
    cop.speed = 0
    return important
  }
  const dx = (suspect?.x ?? -8.73) - cop.x,
    dz = (suspect?.z ?? Math.sin(elapsed(w, now) * 0.079) * 10.35) - cop.z
  const d = Math.hypot(dx, dz)
  if (suspect && d < 1.5) {
    if (w.car.driver === suspect.id || w.car.passenger === suspect.id) dismount(w, suspect, now)
    const cost = Math.min(suspect.cash, 40 * suspect.heat)
    suspect.cash -= cost
    suspect.heat = 0
    suspect.lastFine = now
    suspect.lastNoise = 0
    relocate(w, suspect, 'street', -9.48, 1.25, Math.PI, now)
    Object.assign(cop, { x: -8.7, z: 2.55, speed: 0, target: null })
    events.push({
      kind: 'notice',
      to: suspect.id,
      text: 'Officer Vega issued a citation · −$' + cost
    })
    important = true
  } else {
    const step = Math.min(d, dt * (suspect ? 2.9 + suspect.heat * 0.21 : 0.85))
    cop.speed = d > 0.075 && dt > 0 ? step / dt : 0
    if (cop.speed) {
      cop.x += (dx / d) * step
      cop.z += (dz / d) * step
      cop.yaw = Math.atan2(dx, dz)
    }
  }
  return important
}

export function publicPlayer(p) {
  const { id, name, slot, area, x, y, z, yaw, speed, anim, style, rev, weapon, talk } = p
  return { id, name, slot, area, x, y, z, yaw, speed, anim, style, rev, weapon, talk, social: p.social ?? null }
}
export function roomView(w, online) {
  return {
    started: w.started,
    players: [...online].map((k) => publicPlayer(w.players[k])),
    car: w.car,
    police: w.police,
    music: w.music,
    stage: w.job.stage,
    targets: w.targets,
    walkers: w.walkers,
    table: viewTable(w.table)
  }
}
export function privatePlayer(p) {
  const { cash, heat, tags, energy, soda, fizz, seen } = p
  return { cash, heat, tags, energy, soda, fizz, seen }
}
export function snapshot(w, online, id, now, room = roomView(w, online)) {
  const player = w.players[id]
  return { t: 'state', now, ...room, self: { ...publicPlayer(player), ...privatePlayer(player) } }
}
