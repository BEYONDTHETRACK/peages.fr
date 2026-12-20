import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { candidats, optimiser } from '../optimize'
import type { RouteResult } from '../routing'
import type { Gare, ReseauTarifs } from '../tarifs'
import type { LngLat } from '../geo'

const dir = new URL('../../../public/data/', import.meta.url)
const gares: Gare[] = JSON.parse(readFileSync(new URL('gares.json', dir), 'utf8'))
const aprr: ReseauTarifs = JSON.parse(readFileSync(new URL('tarifs/aprr.json', dir), 'utf8'))

/** Itinéraire synthétique qui passe exactement par une suite de gares (axe A6). */
function routeVia(noms: string[]): RouteResult {
  const pts: LngLat[] = noms.map((n) => {
    const g = gares.find((x) => x.nom.toUpperCase() === n.toUpperCase())
    if (!g) throw new Error('gare absente ' + n)
    return [g.lon, g.lat]
  })
  // Densifie la ligne pour que les projections soient fiables.
  const line: LngLat[] = []
  for (let i = 1; i < pts.length; i++) for (let k = 0; k < 20; k++) line.push([pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * k) / 20, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * k) / 20])
  line.push(pts[pts.length - 1])
  return { line, distanceM: 0, timeS: 0, tollMask: line.map(() => true), tollNodes: [] }
}

describe('optimisation multi-tickets', () => {
  it('trouve un prix direct et un plan au moins aussi bon', () => {
    const r = routeVia(['Auxerre Nord', 'Auxerre Sud', 'Nitry', 'Avallon', 'Bierre-lès-Semur'])
    const { list, cum } = candidats(r, gares)
    expect(list.length).toBeGreaterThan(2)
    const plans = optimiser(r, list, cum, new Map([['aprr.json', aprr]]), 1)
    const direct = plans[0]
    expect(direct.tickets.length).toBe(1)
    expect(direct.total).toBeGreaterThan(5)
    for (const p of plans) expect(p.total).toBeLessThanOrEqual(direct.total + 1e-9)
    console.log(plans.map((p) => `${p.titre}: ${p.total} € (${p.tickets.map((t) => t.de.gare.nom + '→' + t.a.gare.nom + ' ' + t.prix).join(', ')})`).join('\n'))
  })
  it('coupe le ticket sur l\'A6 quand c\'est moins cher', () => {
    const r = routeVia(['Chalon Nord', 'Chalon Sud', 'Tournus', 'Mâcon Nord', 'Mâcon Sud', 'Belleville-Sur-Saône', 'Villefranche Nord', 'Péage de Villefranche-Limas'])
    const { list, cum } = candidats(r, gares)
    const plans = optimiser(r, list, cum, new Map([['aprr.json', aprr]]), 1)
    console.log(plans.map((p) => `${p.titre}: ${p.total} € arrêts ${p.arrets} (${p.tickets.map((t) => t.de.gare.nom + '→' + t.a.gare.nom + ' ' + t.prix).join(', ')})`).join('\n'))
    expect(plans[0].tickets.length).toBe(1)
    for (const p of plans) expect(p.total).toBeLessThanOrEqual(plans[0].total)
  })
  it('compte la barrière ouverte de Fontaine (A36) et enchaîne avec le système fermé', () => {
    const r = routeVia(['Fontaine Larivière', 'Péage de Saint-Maurice', "L'isle-sur-le-Doubs", 'Besançon Est', 'Dole'])
    const { list, cum } = candidats(r, gares)
    const [direct] = optimiser(r, list, cum, new Map([['aprr.json', aprr]]), 1)
    const barriere = direct.tickets.find((t) => t.barriere)
    expect(barriere?.de.gare.nom).toBe('Fontaine Larivière')
    expect(direct.tickets.some((t) => !t.barriere)).toBe(true)
    expect(direct.kmInconnus).toBeLessThan(20)
  })
})
