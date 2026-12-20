import { useEffect, useId, useRef, useState } from 'react'
import { searchPlaces, type Place } from '../lib/geocode'

export function PlaceInput({ label, value, onChange, placeholder, withLocate }: {
  label: string
  value: Place | null
  onChange: (p: Place | null) => void
  placeholder: string
  withLocate?: boolean
}) {
  const id = useId()
  const [q, setQ] = useState(value?.label ?? '')
  const [items, setItems] = useState<Place[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [err, setErr] = useState('')
  const ctrl = useRef<AbortController | null>(null)

  useEffect(() => { setQ(value?.label ?? '') }, [value])

  useEffect(() => {
    if (!open) return
    const t = setTimeout(async () => {
      ctrl.current?.abort()
      ctrl.current = new AbortController()
      try { setItems(await searchPlaces(q, ctrl.current.signal)); setErr('') } catch (e: any) { if (e.name !== 'AbortError') setErr(e.message) }
    }, 220)
    return () => clearTimeout(t)
  }, [q, open])

  const pick = (p: Place) => { onChange(p); setQ(p.label); setOpen(false); setItems([]) }

  const locate = () => {
    if (!navigator.geolocation) return setErr('Géolocalisation indisponible')
    navigator.geolocation.getCurrentPosition(
      (pos) => pick({ label: 'Ma position', sub: '', coord: [pos.coords.longitude, pos.coords.latitude] }),
      () => setErr('Position refusée ou introuvable'),
      { enableHighAccuracy: false, timeout: 10000 },
    )
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-row">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open && items.length > 0}
          aria-controls={id + '-list'}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={placeholder}
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1); if (value) onChange(null) }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { setActive((a) => Math.min(items.length - 1, a + 1)); e.preventDefault() }
            else if (e.key === 'ArrowUp') { setActive((a) => Math.max(0, a - 1)); e.preventDefault() }
            else if (e.key === 'Enter' && items.length) { pick(items[Math.max(0, active)]); e.preventDefault() }
          }}
        />
        {withLocate && (
          <button type="button" className="icon-btn" onClick={locate} aria-label="Utiliser ma position">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
          </button>
        )}
      </div>
      {open && items.length > 0 && (
        <ul className="suggest" id={id + '-list'} role="listbox">
          {items.map((p, i) => (
            <li key={p.label + i} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
                <span>{p.label}</span>
                <small>{p.sub}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {err && <p className="hint err">{err}</p>}
    </div>
  )
}
