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
  // car-vario lit le tag toll d'OSM (car-fast l'ignore et ne le renvoie pas dans WayTags).
  const params = `&profile=car-vario&profile:vmax=130&profile:avoid_toll=${opts.avoidTolls ? 1 : 0}`
  const lonlats = `${from[0].toFixed(6)},${from[1].toFixed(6)}|${to[0].toFixed(6)},${to[1].toFixed(6)}`
  const url = `${BROUTER}?lonlats=${lonlats}${params}&alternativeidx=0&format=geojson`
  const r = await fetch(url)
  if (!r.ok) {
    const msg = (await r.text().catch(() => '')).slice(0, 160)
    console.warn('BRouter', r.status, msg)
    throw new Error(/not mapped|not found/i.test(msg)
      ? 'Point de départ ou d\'arrivée trop loin d\'une route. Essayez une adresse plus précise.'
      : `Calcul d'itinéraire impossible pour le moment (${r.status}). Réessayez dans un instant.`)
  }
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
  // Si le profil ne renvoie pas le tag toll, on se rabat sur les autoroutes (le prix dira si elles sont payantes).
  const hasToll = msgs.slice(1).some((m) => /\btoll=/.test(m[iWay] ?? ''))
  const tollNodes: LngLat[] = []
  for (const m of msgs.slice(1)) {
    const p: LngLat = [Number(m[iLon]) / 1e6, Number(m[iLat]) / 1e6]
    const way = m[iWay] ?? ''
    marks.push({ p, toll: hasToll ? /\btoll=yes\b/.test(way) : /\bhighway=motorway(_link)?\b/.test(way) })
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
