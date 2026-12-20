import { route, type RouteResult } from './routing'
import { candidats, optimiser, type Plan } from './optimize'
import { loadGares, loadIndex, loadReseau, type ReseauTarifs } from './tarifs'
import type { LngLat } from './geo'
import type { Classe } from './vehicles'

export interface Resultat {
  route: RouteResult
  plans: Plan[]
  sansPeage: RouteResult | null
  dateTarifs: string
}

/** Calcule l'itinéraire, puis le prix direct et les plans multi-tickets. */
export async function calculer(from: LngLat, to: LngLat, classe: Classe): Promise<Resultat> {
  const sansP = route(from, to, { avoidTolls: true }).catch(() => null)
  const [r, gares, index] = await Promise.all([route(from, to), loadGares(), loadIndex()])
  const { list, cum } = candidats(r, gares)
  const utiles = new Set(list.flatMap((c) => c.gare.refs.map((x) => x.r)))
  const reseaux = new Map<string, ReseauTarifs>()
  await Promise.all(index.filter((m) => utiles.has(m.fichier)).map(async (m) => reseaux.set(m.fichier, await loadReseau(m.fichier))))
  const plans = optimiser(r, list, cum, reseaux, classe)
  const sansPeage = r.tollMask.some(Boolean) ? await sansP : null
  const dates = [...reseaux.values()].map((t) => t.date).sort()
  return { route: r, plans, sansPeage, dateTarifs: dates[dates.length - 1] ?? '' }
}

/** Lien Google Maps avec les sorties/ré-entrées comme étapes. */
export function lienGoogleMaps(from: LngLat, to: LngLat, plan: Plan): string {
  const etapes = plan.tickets.filter((t) => !t.barriere).slice(1).map((t) => `${t.de.gare.lat},${t.de.gare.lon}`)
  const u = new URL('https://www.google.com/maps/dir/')
  u.searchParams.set('api', '1')
  u.searchParams.set('origin', `${from[1]},${from[0]}`)
  u.searchParams.set('destination', `${to[1]},${to[0]}`)
  u.searchParams.set('travelmode', 'driving')
  if (etapes.length) u.searchParams.set('waypoints', etapes.join('|'))
  return u.toString()
}

export const euros = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
export const duree = (s: number) => {
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}
export const km = (m: number) => `${Math.round(m / 1000)} km`
