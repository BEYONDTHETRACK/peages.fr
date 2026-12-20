import type { Classe } from './vehicles'

export interface ReseauTarifs { reseau: string; date: string; gares: { n: string; c: string | null; a: string | null }[]; p: Record<string, (number | null)[]> }
export interface GareRef { r: string; i: number }
/** Gare de péage géolocalisée (OSM) reliée à une ou plusieurs grilles tarifaires. */
export interface Gare { id: string; nom: string; lat: number; lon: number; refs: GareRef[]; jonction?: boolean; pts?: [number, number][]; approx?: boolean }

const cache = new Map<string, Promise<ReseauTarifs>>()
const base = import.meta.env.BASE_URL + 'data/'

export async function loadIndex(): Promise<{ reseau: string; fichier: string; date: string }[]> {
  return (await fetch(base + 'tarifs/index.json')).json()
}
export function loadReseau(fichier: string): Promise<ReseauTarifs> {
  if (!cache.has(fichier)) cache.set(fichier, fetch(base + 'tarifs/' + fichier).then((r) => r.json()))
  return cache.get(fichier)!
}
let garesP: Promise<Gare[]> | null = null
export function loadGares(): Promise<Gare[]> {
  garesP ??= fetch(base + 'gares.json').then((r) => (r.ok ? r.json() : []))
  return garesP
}

/** Prix d'un ticket entre deux gares d'un même réseau (sens direct, sinon sens inverse). */
export function prix(t: ReseauTarifs, a: number, b: number, c: Classe): number | null {
  const v = t.p[`${a},${b}`] ?? t.p[`${b},${a}`]
  const x = v?.[c - 1]
  return x == null ? null : x
}
