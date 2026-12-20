import type { LngLat } from './geo'

export interface Place { label: string; sub: string; coord: LngLat }

/** Recherche d'adresse via le service de géocodage de l'IGN (Géoplateforme, gratuit, sans clé). */
export async function searchPlaces(q: string, signal?: AbortSignal): Promise<Place[]> {
  if (q.trim().length < 3) return []
  const url = `https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(q)}&limit=6&autocomplete=1`
  const r = await fetch(url, { signal })
  if (!r.ok) throw new Error('Recherche d\'adresse indisponible')
  const j = await r.json()
  return (j.features ?? []).map((f: any) => ({
    label: f.properties.label,
    sub: [f.properties.postcode, f.properties.context].filter(Boolean).join(' · '),
    coord: f.geometry.coordinates as LngLat,
  }))
}
