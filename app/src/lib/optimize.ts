import { cumulative, project, type LngLat } from './geo'
import type { RouteResult } from './routing'
import { prix, type Gare, type ReseauTarifs } from './tarifs'
import type { Classe } from './vehicles'

/** Gare proche de l'itinéraire, avec sa position le long du trajet. */
export interface Candidat { gare: Gare; at: number; dist: number; passe: boolean }
export interface Ticket { de: Candidat; a: Candidat; reseau: string; prix: number; barriere?: boolean }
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
const RAYON_PASSE = 120 // m : gare au bord de la route (approche d'une barrière)
const SUR_CHAUSSEE = 25 // m : cabine sur la chaussée empruntée
const SECONDES_PAR_ARRET = 240 // sortir, payer, reprendre un ticket
const TOL_PEAGE = 600 // m de route à péage tolérés hors ticket (bretelles)
const APPROCHE_MAX = 20000 // m
const COUVERT_MAX = 20000 // m couverts au plus de chaque côté d'une barrière de système ouvert

/** Sélectionne les gares utilisables le long de l'itinéraire, triées dans l'ordre du trajet. */
export function candidats(r: RouteResult, gares: Gare[]): { list: Candidat[]; cum: number[] } {
  const cum = cumulative(r.line)
  const [w, s, e, n] = bboxOf(r.line)
  const list: Candidat[] = []
  for (const g of gares) {
    if (g.lon < w - 0.03 || g.lon > e + 0.03 || g.lat < s - 0.02 || g.lat > n + 0.02) continue
    const pr = project(r.line, cum, [g.lon, g.lat])
    if (pr.dist <= RAYON_CANDIDAT) list.push({ gare: g, at: pr.at, dist: pr.dist, passe: traverse(r, cum, g, pr.dist) })
  }
  list.sort((a, b) => a.at - b.at)
  return { list, cum }
}

function bboxOf(line: LngLat[]) {
  let w = 180, s = 90, e = -180, n = -90
  for (const [x, y] of line) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y }
  return [w, s, e, n]
}

/**
 * La route traverse-t-elle la gare (barrière pleine voie) ? Une gare de sortie a ses cabines
 * de part et d'autre de l'autoroute : leur centre tombe sur l'axe mais aucune cabine n'est dessus.
 */
function traverse(r: RouteResult, cum: number[], g: Gare, dist: number): boolean {
  if (g.approx) return false // position d'échangeur, pas de cabines connues
  const pts = g.pts?.length ? g.pts : [[g.lon, g.lat] as [number, number]]
  // Barrière pleine voie : une cabine (un nœud OSM par sens) est sur la chaussée empruntée.
  return dist <= RAYON_CANDIDAT && pts.some((p) => project(r.line, cum, p as LngLat).dist <= SUR_CHAUSSEE)
}

/** Mètres de route à péage entre deux abscisses. */
function tollMeters(r: RouteResult, cum: number[], a: number, b: number, couvert: [number, number][] = []): number {
  let m = 0
  for (let i = 1; i < r.line.length; i++) {
    if (!r.tollMask[i]) continue
    const mid = (cum[i - 1] + cum[i]) / 2
    if (couvert.some(([x, y]) => mid >= x && mid <= y)) continue
    const lo = Math.max(a, cum[i - 1]), hi = Math.min(b, cum[i])
    if (hi > lo) m += hi - lo
  }
  return m
}

interface Edge { to: number; cost: number; prix: number; ticket?: Ticket; barrieres?: Ticket[]; inconnuM: number; arret: boolean; approche?: boolean }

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
  // Barrières de système ouvert traversées : prix fixe, qui couvre le tronçon à péage autour.
  const barrieres = barrieresOuvertes(r, cum, cands, reseaux, classe)
  const couvert = barrieres.map((b) => b.tronçon)
  const edges: Edge[][] = Array.from({ length: N }, () => [])
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const a = nodes[i], b = nodes[j]
      const tm = tollMeters(r, cum, a.at, b.at, couvert)
      const bar = barrieres.filter((x) => (i === 0 ? x.c.at >= a.at : x.c.at > a.at) && x.c.at <= b.at)
      const fixe = bar.reduce((s, x) => s + x.prix, 0)
      const tks = bar.map((x) => ({ de: x.c, a: x.c, reseau: x.reseau, prix: x.prix, barriere: true }))
      // Passage sans ticket : gratuit, ou tronçon sans tarif connu (pénalisé dans resoudre).
      // Quelques km marqués « à péage » par l'IGN juste avant/après une barrière pleine voie :
      // en pratique l'approche de la barrière, déjà payée par le ticket. Pénalisés pour le calcul, pas affichés.
      const approche = tm <= APPROCHE_MAX && !!(a.c?.passe || b.c?.passe || (a.c && a.c.dist <= RAYON_PASSE) || (b.c && b.c.dist <= RAYON_PASSE))
      edges[i].push({ to: j, cost: fixe, prix: fixe, inconnuM: tm <= TOL_PEAGE ? 0 : tm, arret: false, barrieres: tks, approche })
      if (!a.c || !b.c) continue
      for (const ra of a.c.gare.refs) {
        const rb = b.c.gare.refs.find((x) => x.r === ra.r)
        const t = reseaux.get(ra.r)
        if (!rb || !t) continue
        const p = prix(t, ra.i, rb.i, classe)
        if (p == null) continue
        edges[i].push({ to: j, cost: p + fixe, prix: p + fixe, inconnuM: 0, arret: false, barrieres: tks, ticket: { de: a.c, a: b.c, reseau: t.reseau, prix: p } })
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
      let arret = false, changement = false
      if (e.ticket && enTicket[i]) {
        const c = nodes[i].c!
        arret = !c.passe && !c.gare.jonction
        changement = !arret
      }
      // Profil direct : on garde le ticket unique de la grille quand il existe, même si une barrière
      // traversée permettrait d'en changer (on ne veut pas annoncer un « direct » moins cher que la grille).
      const garde = changement && penalite >= 1000 ? 20 : 0
      const cost = best[i] + e.cost + (arret ? penalite : 0) + garde + (e.inconnuM / 1000) * 50 + (e.ticket ? 0.001 : 0)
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
    if (e.ticket) tickets.unshift(e.ticket)
    if (e.barrieres?.length) tickets.unshift(...e.barrieres)
    totalPrix += e.prix
    if (e.arret) { arrets++; tempsPerdu += SECONDES_PAR_ARRET + (2 * (nodes[e.from].c?.dist ?? 0)) / 13 }
    if (!e.approche) inconnu += e.inconnuM
  }
  return { tickets, total: Math.round(totalPrix * 100) / 100, arrets, tempsPerdu, kmInconnus: Math.round(inconnu / 100) / 10 }
}

/** Gares de système ouvert (prix fixe vers « Système Ouvert ») que la route traverse. */
function barrieresOuvertes(r: RouteResult, cum: number[], cands: Candidat[], reseaux: Map<string, ReseauTarifs>, classe: Classe) {
  const out: { c: Candidat; prix: number; reseau: string; tronçon: [number, number] }[] = []
  for (const c of cands) {
    if (!c.passe) continue
    for (const ref of c.gare.refs) {
      const t = reseaux.get(ref.r)
      if (!t) continue
      const so = t.gares.findIndex((g) => g.n === (ete() && t.gares.some((x) => x.n === 'Système Ouvert (été)') ? 'Système Ouvert (été)' : 'Système Ouvert'))
      const p = so >= 0 ? prix(t, ref.i, so, classe) : null
      if (p == null) continue
      const [lo, hi] = tronconAutour(r, cum, c.at)
      // Le système ouvert s'arrête à la gare voisine (souvent le début d'un système fermé).
      // On ignore les autres barrières ouvertes et les gares collées à celle-ci (doublons OSM).
      const bornes = cands.filter((x) => Math.abs(x.at - c.at) > 2000 && !estOuverte(x, reseaux))
      const avant = bornes.filter((x) => x.at < c.at).map((x) => x.at)
      const apres = bornes.filter((x) => x.at > c.at).map((x) => x.at)
      const g = Math.max(lo, c.at - COUVERT_MAX, avant.length ? Math.max(...avant) : -Infinity)
      const d = Math.min(hi, c.at + COUVERT_MAX, apres.length ? Math.min(...apres) : Infinity)
      out.push({ c, prix: p, reseau: t.reseau, tronçon: [g, d] })
      break
    }
  }
  return out
}

/** Tronçon à péage continu qui contient l'abscisse donnée. */
function tronconAutour(r: RouteResult, cum: number[], at: number): [number, number] {
  let k = cum.findIndex((x) => x >= at)
  if (k < 1) k = 1
  let lo = k, hi = k
  while (lo > 1 && r.tollMask[lo - 1]) lo--
  while (hi < r.line.length - 1 && r.tollMask[hi + 1]) hi++
  return [cum[lo - 1], cum[hi]]
}

function estOuverte(c: Candidat, reseaux: Map<string, ReseauTarifs>): boolean {
  return c.gare.refs.some((ref) => {
    const t = reseaux.get(ref.r)
    const so = t ? t.gares.findIndex((g) => g.n === 'Système Ouvert') : -1
    return so >= 0 && t!.p[`${ref.i},${so}`] != null
  })
}

/** Saison haute du viaduc de Millau : du 15 juin au 15 septembre. */
function ete(d = new Date()): boolean {
  const md = (d.getMonth() + 1) * 100 + d.getDate()
  return md >= 615 && md <= 915
}

