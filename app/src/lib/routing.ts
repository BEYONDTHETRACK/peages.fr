import type { LngLat } from './geo'

export interface RouteResult {
  line: LngLat[]
  distanceM: number
  timeS: number
  /** Index (dans line) des points qui sont sur une voie à péage. */
  tollMask: boolean[]
  /** Barrières de péage traversées par l'itinéraire, selon OSM. */
  tollNodes: LngLat[]
}

/** Point d'accès BRouter. Remplaçable par notre propre serveur via VITE_BROUTER_URL. */
const BROUTER = import.meta.env.VITE_BROUTER_URL || 'https://brouter.de/brouter'

export async function route(from: LngLat, to: LngLat, opts: { avoidTolls?: boolean } = {}): Promise<RouteResult> {
  const profile = opts.avoidTolls ? 'car-vario' : 'car-fast'
  const lonlats = `${from[0].toFixed(6)},${from[1].toFixed(6)}|${to[0].toFixed(6)},${to[1].toFixed(6)}`
  const extra = opts.avoidTolls ? '&profile:avoid_toll=1' : ''
  const url = `${BROUTER}?lonlats=${lonlats}&profile=${profile}&alternativeidx=0&format=geojson${extra}`
  const r = await fetch(url)
  if (!r.ok) throw new Error(`Calcul d'itinéraire impossible (${r.status})`)
  return parseBrouter(await r.json())
}

export function parseBrouter(gj: any): RouteResult {
  const f = gj.features[0]
  const coords: LngLat[] = f.geometry.coordinates.map((c: number[]) => [c[0], c[1]])
  const props = f.properties
  const msgs: string[][] = props.messages ?? []
  const head = msgs[0] ?? []
  const iLon = head.indexOf('Longitude'), iLat = head.indexOf('Latitude')
  const iWay = head.indexOf('WayTags'), iNode = head.indexOf('NodeTags')
  // Chaque message décrit la voie qui MÈNE au point (lon, lat) donné.
  const marks: { p: LngLat; toll: boolean }[] = []
  const tollNodes: LngLat[] = []
  for (const m of msgs.slice(1)) {
    const p: LngLat = [Number(m[iLon]) / 1e6, Number(m[iLat]) / 1e6]
    const way = m[iWay] ?? ''
    marks.push({ p, toll: /\btoll=yes\b/.test(way) })
    if (iNode >= 0 && /barrier=toll_booth/.test(m[iNode] ?? '')) tollNodes.push(p)
  }
  const tollMask: boolean[] = new Array(coords.length).fill(false)
  let mi = 0
  for (let i = 0; i < coords.length && mi < marks.length; i++) {
    tollMask[i] = marks[mi].toll
    const [x, y] = coords[i]
    if (Math.abs(x - marks[mi].p[0]) < 2e-6 && Math.abs(y - marks[mi].p[1]) < 2e-6) mi++
  }
  return {
    line: coords,
    distanceM: Number(props['track-length']),
    timeS: Number(props['total-time']),
    tollMask,
    tollNodes,
  }
}
