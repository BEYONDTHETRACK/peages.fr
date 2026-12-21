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
const IGN = 'https://data.geopf.fr/navigation/itineraire'

/**
 * Itinéraire. Par défaut : service IGN Géoplateforme (BD TOPO), qui marque chaque tronçon
 * « A péage » ou « Libre ». VITE_ROUTER=brouter pour revenir à BRouter.
 * Sans péage : IGN en interdisant les autoroutes (approximation : quelques autoroutes gratuites sont évitées aussi).
 */
export async function route(from: LngLat, to: LngLat, opts: { avoidTolls?: boolean } = {}): Promise<RouteResult> {
  if (import.meta.env.VITE_ROUTER === 'brouter') {
    let points: LngLat[] = [from, to]
    if (haversine(from, to) > LEG_MAX_M) points = await viaPoints(from, to, !!opts.avoidTolls)
    return brouter(points, !!opts.avoidTolls)
  }
  return opts.avoidTolls ? ignSansAutoroute(from, to) : ignPeages(from, to)
}

async function ignTry(params: Record<string, string>, extra: [string, string][] = []): Promise<any | null> {
  const u = new URL(IGN)
  u.search = new URLSearchParams({ profile: 'car', optimization: 'fastest', geometryFormat: 'geojson', getBbox: 'false', ...params }).toString()
  for (const [k, v] of extra) u.searchParams.append(k, v)
  const r = await fetch(u).catch(() => null)
  const j = r ? await r.json().catch(() => ({})) : {}
  return r?.ok && j.geometry ? j : null
}

const ECHEC = "Calcul d'itinéraire impossible pour le moment. Réessayez dans un instant."

async function ignFetch(params: Record<string, string>, extra: [string, string][] = []) {
  let j = await ignTry(params, extra)
  if (j) return j
  // Le moteur IGN échoue parfois sur un point de départ/arrivée (zone piétonne, impasse…) :
  // on demande au moteur simple où il raccroche ces points à la route, puis on réessaie avec.
  const simple = await ignTry({ resource: 'bdtopo-osrm', start: params.start, end: params.end })
  if (simple?.start && simple?.end) j = await ignTry({ ...params, start: simple.start, end: simple.end }, extra)
  // Dernier recours : décaler légèrement le départ puis l'arrivée (~800 m), le temps que l'IGN trouve un chemin.
  const decale = (p: string, dx: number, dy: number) => { const [x, y] = p.split(',').map(Number); return `${(x + dx).toFixed(6)},${(y + dy).toFixed(6)}` }
  for (const [dx, dy] of [[0.01, 0], [-0.01, 0], [0, 0.007], [0, -0.007]]) {
    if (j) break
    j = (await ignTry({ ...params, start: decale(params.start, dx, dy) }, extra)) ?? (await ignTry({ ...params, end: decale(params.end, dx, dy) }, extra))
  }
  if (!j) throw new Error(ECHEC)
  return j
}

async function ignPeages(from: LngLat, to: LngLat): Promise<RouteResult> {
  const j = await ignFetch(
    { resource: 'bdtopo-pgr', getSteps: 'true', start: `${from[0]},${from[1]}`, end: `${to[0]},${to[1]}` },
    [['waysAttributes', 'acces_vehicule_leger']],
  )
  const line: LngLat[] = []
  const tollMask: boolean[] = []
  for (const portion of j.portions ?? []) {
    for (const st of portion.steps ?? []) {
      const toll = st.attributes?.acces_vehicule_leger === 'A péage'
      for (const c of st.geometry?.coordinates ?? []) { line.push([c[0], c[1]]); tollMask.push(toll) }
    }
  }
  if (line.length < 2) { line.splice(0, line.length, ...j.geometry.coordinates); tollMask.splice(0, tollMask.length, ...line.map(() => false)) }
  return { line, distanceM: j.distance, timeS: j.duration, tollMask, tollNodes: [] }
}

async function ignSansAutoroute(from: LngLat, to: LngLat): Promise<RouteResult> {
  const j = await ignFetch(
    { resource: 'bdtopo-osrm', getSteps: 'false', start: `${from[0]},${from[1]}`, end: `${to[0]},${to[1]}`,
      constraints: JSON.stringify({ constraintType: 'banned', key: 'waytype', operator: '=', value: 'autoroute' }) },
  )
  const line: LngLat[] = j.geometry.coordinates
  return { line, distanceM: j.distance, timeS: j.duration, tollMask: line.map(() => false), tollNodes: [] }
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
  if (!r.ok) throw new Error(`Calcul d'itinéraire impossible pour le moment (IGN ${r.status}).`)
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
