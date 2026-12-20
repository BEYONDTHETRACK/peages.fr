export type LngLat = [number, number]

const R = 6371000
const rad = (d: number) => (d * Math.PI) / 180

/** Distance en mètres entre deux points [lon, lat]. */
export function haversine(a: LngLat, b: LngLat): number {
  const dLat = rad(b[1] - a[1])
  const dLon = rad(b[0] - a[0])
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

/** Abscisse cumulée (m) de chaque point d'une polyligne. */
export function cumulative(line: LngLat[]): number[] {
  const out = [0]
  for (let i = 1; i < line.length; i++) out.push(out[i - 1] + haversine(line[i - 1], line[i]))
  return out
}

/**
 * Projette un point sur la polyligne (approximation plane locale).
 * Renvoie la distance au tracé (m) et la position le long du tracé (m).
 */
export function project(line: LngLat[], cum: number[], p: LngLat): { dist: number; at: number; seg: number } {
  let best = { dist: Infinity, at: 0, seg: 0 }
  const kx = Math.cos(rad(p[1])) * 111320
  const ky = 110540
  for (let i = 1; i < line.length; i++) {
    const ax = (line[i - 1][0] - p[0]) * kx, ay = (line[i - 1][1] - p[1]) * ky
    const bx = (line[i][0] - p[0]) * kx, by = (line[i][1] - p[1]) * ky
    const dx = bx - ax, dy = by - ay
    const l2 = dx * dx + dy * dy
    let t = l2 ? -(ax * dx + ay * dy) / l2 : 0
    t = Math.max(0, Math.min(1, t))
    const x = ax + t * dx, y = ay + t * dy
    const d = Math.hypot(x, y)
    if (d < best.dist) best = { dist: d, at: cum[i - 1] + t * (cum[i] - cum[i - 1]), seg: i - 1 }
  }
  return best
}

export function bbox(line: LngLat[], padDeg = 0): [number, number, number, number] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity
  for (const [x, y] of line) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y) }
  return [w - padDeg, s - padDeg, e + padDeg, n + padDeg]
}
