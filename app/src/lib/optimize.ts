import { cumulative, project, type LngLat } from './geo'
import type { RouteResult } from './routing'
import { prix, type Gare, type ReseauTarifs } from './tarifs'
import type { Classe } from './vehicles'

/** Gare proche de l'itinéraire, avec sa position le long du trajet. */
export interface Candidat { gare: Gare; at: number; dist: number; passe: boolean }
export interface Ticket { de: Candidat; a: Candidat; reseau: string; prix: number }
export interface Plan {
  id: 'direct' | 'equilibre' | 'economique'
  titre: string
  tickets: Ticket[]
  total: number
  /** Sorties/ré-entrées volontaires (arrêts en plus). */
  arrets: number
  /** Temps perdu estimé (s) par les arrêts. */
  tempsPerdu: number
  /** Kilomètres à péage dont on n'a pas le tarif. */
  kmInconnus: number
}

const RAYON_CANDIDAT = 1500 // m : une gare d'échangeur peut être à plus d'1 km de l'axe
const RAYON_PASSE = 120 // m : la route traverse la gare
const SECONDES_PAR_ARRET = 240 // sortir, payer, reprendre un ticket
const TOL_PEAGE = 600 // m de route à péage tolérés hors ticket (bretelles)

/** Sélectionne les gares utilisables le long de l'itinéraire, triées dans l'ordre du trajet. */
export function candidats(r: RouteResult, gares: Gare[]): { list: Candidat[]; cum: number[] } {
  const cum = cumulative(r.line)
  const [w, s, e, n] = bboxOf(r.line)
  const list: Candidat[] = []
  for (const g of gares) {
    if (g.lon < w - 0.03 || g.lon > e + 0.03 || g.lat < s - 0.02 || g.lat > n + 0.02) continue
    const pr = project(r.line, cum, [g.lon, g.lat])
    if (pr.dist <= RAYON_CANDIDAT) list.push({ gare: g, at: pr.at, dist: pr.dist, passe: pr.dist <= RAYON_PASSE })
  }
  list.sort((a, b) => a.at - b.at)
  return { list, cum }
}

function bboxOf(line: LngLat[]) {
  let w = 180, s = 90, e = -180, n = -90
  for (const [x, y] of line) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y }
  return [w, s, e, n]
}

/** Mètres de route à péage entre deux abscisses. */
function tollMeters(r: RouteResult, cum: number[], a: number, b: number): number {
  let m = 0
  for (let i = 1; i < r.line.length; i++) {
    if (!r.tollMask[i]) continue
    const lo = Math.max(a, cum[i - 1]), hi = Math.min(b, cum[i])
    if (hi > lo) m += hi - lo
  }
  return m
}

interface Edge { to: number; cost: number; prix: number; ticket?: Ticket; inconnuM: number; arret: boolean }

/**
 * Optimisation multi-tickets : plus court chemin dans un graphe orienté acyclique.
 * Nœuds = départ, gares candidates (dans l'ordre du trajet), arrivée.
 * Arcs = un ticket entre deux gares d'un même réseau, ou un passage sans ticket si la route
 * entre les deux est gratuite. Chaque sortie/ré-entrée volontaire est pénalisée en euros
 * selon le profil (direct, équilibré, économique).
 */
export function optimiser(r: RouteResult, cands: Candidat[], cum: number[], reseaux: Map<string, ReseauTarifs>, classe: Classe): Plan[] {
  const total = cum[cum.length - 1]
  const nodes = [{ at: 0 }, ...cands.map((c) => ({ at: c.at, c })), { at: total }] as { at: number; c?: Candidat }[]
  const N = nodes.length
  const edges: Edge[][] = Array.from({ length: N }, () => [])
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const a = nodes[i], b = nodes[j]
      const tm = tollMeters(r, cum, a.at, b.at)
      // Passage sans ticket : seulement si le tronçon est (presque) gratuit.
      if (tm <= TOL_PEAGE) edges[i].push({ to: j, cost: 0, prix: 0, inconnuM: 0, arret: false })
      else if (i === 0 || j === N - 1 || !a.c || !b.c) {
        // Tronçon à péage sans gare connue à une extrémité : tarif inconnu.
        edges[i].push({ to: j, cost: 0, prix: 0, inconnuM: tm, arret: false })
      }
      if (!a.c || !b.c) continue
      for (const ra of a.c.gare.refs) {
        const rb = b.c.gare.refs.find((x) => x.r === ra.r)
        const t = reseaux.get(ra.r)
        if (!rb || !t) continue
        const p = prix(t, ra.i, rb.i, classe)
        if (p == null) continue
        edges[i].push({ to: j, cost: p, prix: p, inconnuM: 0, arret: false, ticket: { de: a.c, a: b.c, reseau: t.reseau, prix: p } })
      }
    }
  }
  const profils: { id: Plan['id']; titre: string; penalite: number }[] = [
    { id: 'direct', titre: 'Direct', penalite: 1000 },
    { id: 'equilibre', titre: 'Équilibré', penalite: 4 },
    { id: 'economique', titre: 'Économique', penalite: 0.3 },
  ]
  const plans = profils.map((pf) => resoudre(nodes, edges, pf.penalite)).map((res, k) => ({ ...res, id: profils[k].id, titre: profils[k].titre }))
  // Évite d'afficher deux fois le même plan.
  return plans.filter((p, k) => k === 0 || plans.slice(0, k).every((q) => sig(q) !== sig(p)))
}

const sig = (p: Omit<Plan, 'id' | 'titre'>) => p.tickets.map((t) => t.de.gare.id + '>' + t.a.gare.id).join('|')

function resoudre(nodes: { at: number; c?: Candidat }[], edges: Edge[][], penalite: number): Omit<Plan, 'id' | 'titre'> {
  const N = nodes.length
  const best = new Array(N).fill(Infinity)
  const prev: (Edge & { from: number })[] = new Array(N)
  // Un ticket qui commence là où un autre se termine = une sortie/ré-entrée,
  // sauf si la route traverse déjà cette gare (barrière pleine voie) ou si c'est une jonction de réseaux.
  const enTicket = new Array(N).fill(false)
  best[0] = 0
  for (let i = 0; i < N; i++) {
    if (best[i] === Infinity) continue
    for (const e of edges[i]) {
      let arret = false
      if (e.ticket && enTicket[i]) {
        const c = nodes[i].c!
        arret = !c.passe && !c.gare.jonction
      }
      const cost = best[i] + e.cost + (arret ? penalite : 0) + (e.inconnuM / 1000) * 50 + (e.ticket ? 0.001 : 0)
      if (cost < best[e.to] - 1e-9) {
        best[e.to] = cost
        prev[e.to] = { ...e, from: i, arret }
        enTicket[e.to] = !!e.ticket
      }
    }
  }
  const tickets: Ticket[] = []
  let arrets = 0, inconnu = 0, totalPrix = 0, tempsPerdu = 0
  for (let k = N - 1; k > 0 && prev[k]; k = prev[k].from) {
    const e = prev[k]
    if (e.ticket) { tickets.unshift(e.ticket); totalPrix += e.prix }
    if (e.arret) { arrets++; tempsPerdu += SECONDES_PAR_ARRET + (2 * (nodes[e.from].c?.dist ?? 0)) / 13 }
    inconnu += e.inconnuM
  }
  return { tickets, total: Math.round(totalPrix * 100) / 100, arrets, tempsPerdu, kmInconnus: Math.round(inconnu / 100) / 10 }
}
