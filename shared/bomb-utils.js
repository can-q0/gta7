// Shared geometric utilities for tactical C4 bomb placement & line-of-sight defusal checks.

/**
 * Ray-AABB segment occlusion test against axis-aligned boxes [lx, ly, lz, hx, hy, hz].
 * Returns true if any solid box intersects the segment strictly between A and B
 * (leaving a small margin near the bomb so standing adjacent to low cover stays reachable).
 */
export function segmentBlockedByBoxes(ax, ay, az, bx, by, bz, boxes, margin = 0.28) {
  const dx = bx - ax
  const dy = by - ay
  const dz = bz - az
  const horiz = Math.hypot(dx, dz)
  const dist = Math.hypot(dx, dy, dz)
  if ((horiz <= 0.48 && Math.abs(dy) <= 1.3) || dist <= 0.48 || !boxes?.length) return false
  const ux = dx / dist
  const uy = dy / dist
  const uz = dz / dist
  const limit = dist - margin
  if (limit <= 0.05) return false

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]
    let tmin = 0
    let tmax = limit

    if (Math.abs(ux) < 1e-8) {
      if (ax < b[0] || ax > b[3]) continue
    } else {
      const inv = 1 / ux
      let t1 = (b[0] - ax) * inv
      let t2 = (b[3] - ax) * inv
      if (t1 > t2) {
        const tmp = t1
        t1 = t2
        t2 = tmp
      }
      if (t1 > tmin) tmin = t1
      if (t2 < tmax) tmax = t2
      if (tmax < tmin) continue
    }

    if (Math.abs(uy) < 1e-8) {
      if (ay < b[1] || ay > b[4]) continue
    } else {
      const inv = 1 / uy
      let t1 = (b[1] - ay) * inv
      let t2 = (b[4] - ay) * inv
      if (t1 > t2) {
        const tmp = t1
        t1 = t2
        t2 = tmp
      }
      if (t1 > tmin) tmin = t1
      if (t2 < tmax) tmax = t2
      if (tmax < tmin) continue
    }

    if (Math.abs(uz) < 1e-8) {
      if (az < b[2] || az > b[5]) continue
    } else {
      const inv = 1 / uz
      let t1 = (b[2] - az) * inv
      let t2 = (b[5] - az) * inv
      if (t1 > t2) {
        const tmp = t1
        t1 = t2
        t2 = tmp
      }
      if (t1 > tmin) tmin = t1
      if (t2 < tmax) tmax = t2
      if (tmax < tmin) continue
    }

    if (tmax >= 0 && tmin >= 0 && tmin < limit) return true
  }
  return false
}

/**
 * Computes a realistic forward ground placement point (~0.56m ahead of the planter)
 * that remains inside the bomb site and on clear floor space, aligned to the planter's yaw.
 */
export function placeBombInFront(p, site, canPlace, floorY = 0) {
  const yaw = Number.isFinite(p.yaw) ? p.yaw : 0
  const fx = -Math.sin(yaw)
  const fz = -Math.cos(yaw)
  const maxR = (site?.radius || 6) + 0.3
  for (const dist of [0.56, 0.36, 0.18]) {
    const cx = p.x + fx * dist
    const cz = p.z + fz * dist
    if (site && Math.hypot(cx - site.x, cz - site.z) > maxR) continue
    if (!canPlace || canPlace(cx, cz)) {
      return { x: cx, y: floorY, z: cz, yaw }
    }
  }
  return { x: p.x, y: floorY, z: p.z, yaw }
}
