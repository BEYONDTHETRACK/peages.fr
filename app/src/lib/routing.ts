import { haversine, type LngLat } from './geo'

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

/** Au-delà de cette distance à vol d'oiseau, le serveur BRouter public refuse souvent le calcul. */
const LEG_MAX_M = 180_000

export async function route(from: LngLat, to: LngLat, opts: { avoidTolls?: boolean } = {}): Promise<RouteResult> {
  let points: LngLat[] = [from, to]
  if (haversine(from, to) > LEG_MAX_M) points = await viaPoints(from, to, !!opts.avoidTolls)
  return brouter(points, !!opts.avoidTolls)
}

/**
 * Trajet long : on demande le tracé complet à l'IGN (Géoplateforme, sans limite de distance),
 * puis on en extrait des points de passage tous les ~150 km pour que BRouter calcule des tronçons courts.
 */
async function viaPoints(from: LngLat, to: LngLat, avoidTolls: boolean): Promise<LngLat[]> {
  const u = new URL('https://data.geopf.fr/navigation/itineraire')
  u.search = new URLSearchParams({
    resource: 'bdtopo-osrm', profile: 'car', optimization: 'fastest', geometryFormat: 'geojson',
    getSteps: 'false', getBbox: 'false', start: `${from[0]},${from[1]}`, end: `${to[0]},${to[1]}`,
  }).toString()
  if (avoidTolls) u.searchParams.set('constraints', JSON.stringify({ constraintType: 'banned', key: 'waytype', operator: '=', value: 'autoroute' }))
  const r = await fetch(u)
  if (!r.ok) throw new Error(`Calcul d'itinéraire impossible pour le moment (IGN ${r.status}). Réessayez dans un instant.`)
  const line: LngLat[] = (await r.json()).geometry.coordinates
  const pts: LngLat[] = [from]
  let acc = 0
  for (let i = 1; i < line.length; i++) {
    acc += haversine(line[i - 1], line[i])
    if (acc >= 150_000) { pts.push(line[i]); acc = 0 }
  }
  if (pts.length > 1 && haversine(pts[pts.length - 1], to) < 40_000) pts.pop()
  pts.push(to)
  return pts
}

async function brouter(points: LngLat[], avoidTolls: boolean): Promise<RouteResult> {
  // car-vario lit le tag toll d'OSM (car-fast l'ignore et ne le renvoie pas dans WayTags).
  const params = `&profile=car-vario&profile:vmax=130&profile:avoid_toll=${avoidTolls ? 1 : 0}`
  const lonlats = points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join('|')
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
