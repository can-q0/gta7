export function seeded(seed) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296
  }
}
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
export const approach = (a, b, speed, dt) => a + (b - a) * (1 - Math.exp(-speed * dt))
export const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
