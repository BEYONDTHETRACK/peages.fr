import { useEffect, useState } from 'react'
import { PlaceInput } from './components/PlaceInput'
import { VehiclePicker } from './components/VehiclePicker'
import { RouteMap } from './components/RouteMap'
import type { Place } from './lib/geocode'
import { classeDe, CLASSES, type Vehicule } from './lib/vehicles'
import { calculer, duree, euros, km, lienGoogleMaps, type Resultat } from './lib/plan'
import type { Plan } from './lib/optimize'

const V0: Vehicule = { marque: '', modele: '', remorque: false }
const loadV = (): Vehicule => { try { return { ...V0, ...JSON.parse(localStorage.getItem('vehicule') || '{}') } } catch { return V0 } }

export default function App() {
  const [from, setFrom] = useState<Place | null>(null)
  const [to, setTo] = useState<Place | null>(null)
  const [v, setV] = useState<Vehicule>(loadV)
  const [res, setRes] = useState<Resultat | null>(null)
  const [sel, setSel] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => { localStorage.setItem('vehicule', JSON.stringify(v)) }, [v])
  const classe = classeDe(v)
  const pret = from && to && (v.classeForcee || (v.marque && v.modele))

  const go = async () => {
    if (!from || !to) return
    setBusy(true); setErr(''); setRes(null)
    try { const r = await calculer(from.coord, to.coord, classe); setRes(r); setSel(r.plans.length > 1 ? r.plans.length - 1 : 0) }
    catch (e: any) { setErr(e.message || 'Une erreur est survenue') }
    finally { setBusy(false) }
  }

  const direct = res?.plans[0]
  const plan = res?.plans[sel]

  return (
    <div className="app">
      <header className="top">
        <img src={import.meta.env.BASE_URL + 'brand/logo-blanc.svg'} alt="peages.fr" height="32" />
        <p>Payez moins cher vos péages, en coupant votre trajet en plusieurs tickets.</p>
      </header>

      <main>
        <section className="card form" aria-labelledby="t-trajet">
          <h1 id="t-trajet">Votre trajet</h1>
          <PlaceInput label="Départ" value={from} onChange={setFrom} placeholder="Ville, adresse…" withLocate />
          <button type="button" className="swap" aria-label="Inverser départ et arrivée" onClick={() => { setFrom(to); setTo(from) }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" /></svg>
          </button>
          <PlaceInput label="Arrivée" value={to} onChange={setTo} placeholder="Ville, adresse…" />
          <VehiclePicker v={v} onChange={setV} />
          <button type="button" className="primary" disabled={!pret || busy} onClick={go}>
            {busy ? 'Calcul en cours… (jusqu\'à 30 s pour un long trajet)' : 'Calculer mon péage'}
          </button>
          {err && <p className="hint err" role="alert">{err}</p>}
        </section>

        {res && direct && plan && (
          <section className="card result" aria-labelledby="t-res">
            <h2 id="t-res">Votre itinéraire</h2>
            <p className="meta">{km(res.route.distanceM)} · {duree(res.route.timeS)} · {CLASSES[classe].nom}</p>
            <RouteMap line={res.route.line} nopeage={res.sansPeage?.line} plan={plan} />

            {direct.tickets.length === 0 && direct.kmInconnus === 0 ? (
              <p className="free">Ce trajet ne passe par aucun péage.</p>
            ) : (
              <>
                <div className="plans" role="radiogroup" aria-label="Options de péage">
                  {res.plans.map((p, i) => (
                    <PlanCard key={p.id} p={p} direct={direct} checked={i === sel} onSelect={() => setSel(i)} />
                  ))}
                  {res.sansPeage && (
                    <div className="plan nopeage">
                      <span className="plan-title">Sans autoroute</span>
                      <span className="plan-price">{euros(0)}</span>
                      <span className="plan-sub">+{duree(Math.max(0, res.sansPeage.timeS - res.route.timeS))} · {km(res.sansPeage.distanceM)}</span>
                    </div>
                  )}
                </div>
                <Etapes p={plan} />
                <a className="secondary" href={lienGoogleMaps(from!.coord, to!.coord, plan)} target="_blank" rel="noopener noreferrer">
                  Ouvrir dans Google Maps
                </a>
              </>
            )}
            <p className="hint">
              Tarifs indicatifs en vigueur depuis le {res.dateTarifs ? new Date(res.dateTarifs).toLocaleDateString('fr-FR') : '—'}, d'après les grilles publiées par les sociétés d'autoroutes.
              Le prix réel peut varier (badge, abonnements, travaux). Pas encore couvert : l'A13 Paris–Normandie (SAPN), l'A65, l'A150, l'A41 nord, les tunnels et le viaduc de Millau.
            </p>
          </section>
        )}

        <section className="card how">
          <h2>Comment ça marche ?</h2>
          <ol>
            <li>Sur autoroute à péage fermé, le prix dépend de la gare d'entrée et de la gare de sortie.</li>
            <li>Sortir à un échangeur, payer, puis reprendre un ticket coûte parfois moins cher que le ticket direct.</li>
            <li>peages.fr compare toutes les combinaisons de gares le long de votre trajet et vous montre où couper.</li>
          </ol>
        </section>
      </main>

      <footer>
        <p className="version"><strong>{__VERSION__.numero}</strong> · mise en ligne le {new Date(__VERSION__.date).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' })} · {__VERSION__.sha}</p>
        <p>© peages.fr · Itinéraires IGN Géoplateforme · Cartes OpenFreeMap · Données © contributeurs OpenStreetMap (ODbL) · Adresses IGN Géoplateforme</p>
      </footer>
    </div>
  )
}

function PlanCard({ p, direct, checked, onSelect }: { p: Plan; direct: Plan; checked: boolean; onSelect: () => void }) {
  const eco = direct.total - p.total
  return (
    <button type="button" role="radio" aria-checked={checked} className={'plan' + (checked ? ' on' : '')} onClick={onSelect}>
      <span className="plan-title">{p.titre}</span>
      <span className="plan-price">{euros(p.total)}{p.kmInconnus > 0 && <sup title="Une partie du trajet n'a pas encore de tarif">*</sup>}</span>
      <span className="plan-sub">
        {p.id === 'direct' ? `${p.tickets.length} paiement${p.tickets.length > 1 ? 's' : ''}` : eco > 0.005 ? `−${euros(eco)} · ${p.arrets} arrêt${p.arrets > 1 ? 's' : ''}` : 'Pas mieux que direct'}
      </span>
    </button>
  )
}

function Etapes({ p }: { p: Plan }) {
  return (
    <div className="etapes">
      <h3>Où payer</h3>
      <ol>
        {p.tickets.map((t, i) => (
          <li key={i} className={i > 0 && p.arrets && !t.barriere ? 'cut' : ''}>
            <span className="tk">{i + 1}</span>
            <div>
              <strong>{t.barriere ? `Barrière de ${t.de.gare.nom.replace(/^Péage de /, '')}` : `${t.de.gare.nom} → ${t.a.gare.nom}`}</strong>
              <small>{t.reseau}{t.barriere ? ' · prix fixe, sans ticket' : ''}</small>
            </div>
            <span className="tp">{euros(t.prix)}</span>
          </li>
        ))}
      </ol>
      {p.arrets > 0 && <p className="hint">{p.arrets} sortie{p.arrets > 1 ? 's' : ''} pour payer puis reprendre un ticket, environ {duree(p.tempsPerdu)} de plus.</p>}
      {p.kmInconnus > 0 && <p className="hint">* {p.kmInconnus} km à péage sans tarif connu pour l'instant : ils ne sont pas inclus dans le prix.</p>}
    </div>
  )
}
