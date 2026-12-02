// Reflect each walker's route at its two endpoints. Every browser samples the room clock.
export const routesOnFoot = [
  [-8.4, -7],
  [9.15, 4],
  [-9.56, 13],
  [9.7, -21],
  [-8.72, 27],
  [10.65, 21],
  [-10.51, -27],
  [1628, 239],
  [1791, 292],
  [1808, 279],
  [-1280, 1151]
].map(([x, z], i) => ({
  id: i < 7 ? 14 + i : 47 + i - 7,
  x,
  z,
  home: i < 7 ? 0 : z,
  range: i < 7 ? 35.5 : 11,
  dir: (i < 7 ? i : i - 7) % 2 ? 1 : -1,
  speed: i < 7 ? 0.48 + (i % 4) * 0.08 : 0.62
}))

export function walkerAt(route, time, change) {
  const lo = route.home - route.range,
    span = route.range * 2
  const elapsed = Math.max(0, time - (change?.at || 0))
  const initial = (change?.z ?? route.z) - lo
  const startled = change?.startled ? Math.min(4, elapsed) : 0
  const distance = change?.talker ? 0 : (elapsed - startled) * route.speed + startled * 3.4
  const phase = ((change?.dir ?? route.dir) > 0 ? initial : 2 * span - initial) + distance
  const k = phase % (2 * span)
  return {
    x: route.x,
    z: lo + (k < span ? k : 2 * span - k),
    dir: k < span ? 1 : -1,
    speed: change?.talker ? 0 : startled && elapsed < 4 ? 3.4 : route.speed
  }
}
