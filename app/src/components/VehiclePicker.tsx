import { CLASSES, MARQUES, classeDe, modeles, type Classe, type Vehicule } from '../lib/vehicles'

export function VehiclePicker({ v, onChange }: { v: Vehicule; onChange: (v: Vehicule) => void }) {
  const c = classeDe(v)
  const manuel = v.classeForcee != null
  return (
    <fieldset className="vehicle">
      <legend>Votre véhicule</legend>
      {!manuel && (
        <div className="grid2">
          <div className="field">
            <label htmlFor="marque">Marque</label>
            <select id="marque" value={v.marque} onChange={(e) => onChange({ ...v, marque: e.target.value, modele: '' })}>
              <option value="">Choisir…</option>
              {MARQUES.map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="modele">Modèle</label>
            <select id="modele" value={v.modele} disabled={!v.marque} onChange={(e) => onChange({ ...v, modele: e.target.value })}>
              <option value="">Choisir…</option>
              {modeles(v.marque).map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
        </div>
      )}
      {manuel && (
        <div className="field">
          <label htmlFor="classe">Classe de péage</label>
          <select id="classe" value={v.classeForcee} onChange={(e) => onChange({ ...v, classeForcee: Number(e.target.value) as Classe })}>
            {([1, 2, 3, 4, 5] as Classe[]).map((k) => <option key={k} value={k}>{CLASSES[k].nom} : {CLASSES[k].detail}</option>)}
          </select>
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={v.remorque} onChange={(e) => onChange({ ...v, remorque: e.target.checked })} />
        Je tracte une remorque ou une caravane
      </label>
      <p className="classe-badge">
        <strong>{CLASSES[c].nom}</strong> <span>{CLASSES[c].detail}</span>
      </p>
      <button type="button" className="link" onClick={() => onChange({ ...v, classeForcee: manuel ? undefined : c })}>
        {manuel ? 'Choisir par marque et modèle' : 'Je connais ma classe'}
      </button>
    </fieldset>
  )
}
