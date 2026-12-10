import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CinemaCurtain } from '../../components/CinemaCurtain'
import { FilmGrain } from '../../components/FilmGrain'
import { Icon } from '../../components/Icon'
import { isAdmin } from '../../lib/packs'
import { supabase } from '../../lib/supabase'

type Access = 'unconfigured' | 'loading' | 'signed-out' | 'not-admin' | 'admin'

/** Traduit les erreurs de connexion les plus courantes de Supabase. */
function authMessage(description: string): string {
  if (/invalid login credentials/i.test(description)) return 'Email ou mot de passe incorrect.'
  if (/email not confirmed/i.test(description)) {
    return 'Ce compte n’est pas confirmé. Dans Supabase, recrée-le en cochant « Auto Confirm User ».'
  }
  if (/rate limit|too many/i.test(description)) return 'Trop de tentatives. Patiente un peu avant de réessayer.'
  return description || 'La connexion a échoué.'
}

/** Mise en page de l'espace admin, qui n'affiche son contenu qu'aux admins connectés. */
export function AdminShell({ children }: { children: ReactNode }) {
  const [access, setAccess] = useState<Access>(supabase ? 'loading' : 'unconfigured')
  const [email, setEmail] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [password, setPassword] = useState('')
  const [signingIn, setSigningIn] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabase) return
    const refresh = async (signedInEmail: string | undefined) => {
      if (!signedInEmail) {
        setAccess('signed-out')
        return
      }
      setUserEmail(signedInEmail)
      try {
        setAccess((await isAdmin()) ? 'admin' : 'not-admin')
      } catch (e) {
        setError((e as Error).message)
        setAccess('not-admin')
      }
    }
    supabase.auth.getSession().then(({ data }) => refresh(data.session?.user.email))
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      refresh(session?.user.email)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  async function signIn(event: FormEvent) {
    event.preventDefault()
    setError('')
    setSigningIn(true)
    const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password })
    setSigningIn(false)
    if (error) setError(authMessage(error.message))
  }

  async function signOut() {
    await supabase!.auth.signOut()
  }

  return (
    <main className="stage stage-admin">
      <FilmGrain />
      <CinemaCurtain open />

      <header className="admin-header">
        <Link to="/admin" className="admin-brand">Blind Test Melo <span>· admin</span></Link>
        {access === 'admin' || access === 'not-admin' ? (
          <button className="btn btn-ghost btn-small" onClick={signOut}><Icon name="logout" /> Déconnexion</button>
        ) : (
          <Link to="/" className="btn btn-ghost btn-small"><Icon name="back" /> Accueil</Link>
        )}
      </header>

      {access === 'unconfigured' && (
        <section className="panel stack">
          <h2>Base non configurée</h2>
          <p className="muted">Renseigne <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_ANON_KEY</code> dans le fichier <code>.env</code>, puis relance le site.</p>
        </section>
      )}

      {access === 'loading' && <p className="muted">Chargement…</p>}

      {access === 'signed-out' && (
        <form className="panel stack" onSubmit={signIn}>
          <h2>Espace admin</h2>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email" autoComplete="email" />
          <input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mot de passe" aria-label="Mot de passe" autoComplete="current-password" />
          <button className="btn btn-gold btn-block" type="submit" disabled={signingIn}>
            <Icon name="join" /> {signingIn ? 'Connexion…' : 'Se connecter'}
          </button>
          {error && <p className="notice">{error}</p>}
        </form>
      )}

      {access === 'not-admin' && (
        <section className="panel stack">
          <h2>Accès réservé</h2>
          <p className="muted">Tu es connecté avec <strong>{userEmail}</strong>, mais ce compte n’est pas admin.</p>
          <p className="muted">Pour le devenir, exécute ceci une fois dans le SQL Editor de Supabase :</p>
          <pre className="code">{`insert into public.admins (user_id)\nselect id from auth.users where email = '${userEmail}';`}</pre>
          {error && <p className="notice">{error}</p>}
        </section>
      )}

      {access === 'admin' && children}
    </main>
  )
}
