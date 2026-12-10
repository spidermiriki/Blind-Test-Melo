import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { createPack, deletePack, listPacks, updatePack } from '../../lib/packs'
import type { PackSummary } from '../../lib/types'

/** Liste des packs : création, publication, suppression. */
export function PacksPage() {
  const navigate = useNavigate()
  const [packs, setPacks] = useState<PackSummary[] | null>(null)
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      setPacks(await listPacks())
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  async function run(action: () => Promise<unknown>) {
    setError('')
    try {
      await action()
      await reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    setError('')
    try {
      const pack = await createPack(title)
      navigate(`/admin/packs/${pack.id}`)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="admin-page stack">
      <form className="panel panel-wide stack" onSubmit={create}>
        <h2>Nouveau pack</h2>
        <div className="row">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Ex. Openings d’animés cultes" />
          <button className="btn btn-gold" type="submit" disabled={!title.trim()}><Icon name="plus" /> Créer</button>
        </div>
      </form>

      {error && <p className="notice">{error}</p>}

      <section className="panel panel-wide stack">
        <h2>Mes packs</h2>
        {packs === null && <p className="muted">Chargement…</p>}
        {packs?.length === 0 && <p className="muted">Aucun pack pour l’instant. Crée le premier ci-dessus.</p>}
        <ul className="pack-list">
          {packs?.map((pack) => (
            <li key={pack.id} className="pack-item">
              <Link to={`/admin/packs/${pack.id}`} className="pack-title">{pack.title}</Link>
              <span className="pack-meta">
                {pack.clip_count} extrait{pack.clip_count > 1 ? 's' : ''}
                <span className={`badge ${pack.is_published ? 'badge-on' : 'badge-off'}`}>
                  {pack.is_published ? 'Publié' : 'Brouillon'}
                </span>
              </span>
              <span className="pack-actions">
                <button className="btn btn-ghost btn-small" onClick={() => run(() => updatePack(pack.id, { is_published: !pack.is_published }))}>
                  <Icon name="eye" /> {pack.is_published ? 'Dépublier' : 'Publier'}
                </button>
                <button
                  className="btn btn-ghost btn-small btn-danger"
                  onClick={() => window.confirm(`Supprimer « ${pack.title} » et tous ses extraits ?`) && run(() => deletePack(pack.id))}
                  aria-label={`Supprimer ${pack.title}`}
                >
                  <Icon name="trash" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
