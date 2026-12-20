import { useState, type ReactNode } from 'react'

/**
 * Écran d'accès pendant la phase de test. Protection légère côté navigateur :
 * elle tient à l'écart les visiteurs, mais ne protège pas un secret (le site est statique et public).
 * Pour changer le code : empreinte SHA-256 de "peages.fr:<code>".
 */
const EMPREINTE = '9a397e9ae50c1ce92e171c4685e58ba46866b6215d5929bb902ad25636ac3e57'
const CLE = 'acces-test'

async function sha256(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

export function Gate({ children }: { children: ReactNode }) {
  const [ok, setOk] = useState(() => { try { return localStorage.getItem(CLE) === EMPREINTE } catch { return false } })
  const [code, setCode] = useState('')
  const [err, setErr] = useState(false)
  if (ok) return <>{children}</>
  return (
    <div className="gate">
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault()
          if ((await sha256('peages.fr:' + code.trim())) === EMPREINTE) {
            try { localStorage.setItem(CLE, EMPREINTE) } catch { /* navigation privée */ }
            setOk(true)
          } else { setErr(true); setCode('') }
        }}
      >
        <img src={import.meta.env.BASE_URL + 'brand/logo.svg'} alt="peages.fr" height="36" />
        <h1>Version de test</h1>
        <p>L'app est en avant-première. Entrez le code d'accès.</p>
        <div className="field">
          <label htmlFor="code">Code d'accès</label>
          <input id="code" type="text" inputMode="numeric" autoComplete="off" autoFocus value={code} onChange={(e) => { setCode(e.target.value); setErr(false) }} />
        </div>
        {err && <p className="hint err" role="alert">Code incorrect.</p>}
        <button type="submit" className="primary" disabled={!code}>Entrer</button>
      </form>
    </div>
  )
}
