import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CinemaCurtain } from '../../components/CinemaCurtain'
import { FilmGrain } from '../../components/FilmGrain'
import { Icon } from '../../components/Icon'
import { MAX_ROUNDS, type Mode } from '../../lib/game'
import { listClips, listPacks } from '../../lib/packs'
import type { Clip, PackSummary } from '../../lib/types'

export interface GameSetup {
  clips: Clip[]
  mode: Mode
  rounds: number
}

const DEFAULT_ROUNDS = 10

/** Réglages de la partie : packs, mode de réponse et nombre de manches. */
export function HostSetup({ onReady }: { onReady: (setup: GameSetup) => void }) {
  const [packs, setPacks] = useState<PackSummary[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [mode, setMode] = useState<Mode>('qcm')
  const [rounds, setRounds] = useState(DEFAULT_ROUNDS)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    listPacks()
      .then((all) => setPacks(all.filter((p) => p.clip_count > 0)))
      .catch((e: Error) => setError(e.message))
  }, [])

  const available = useMemo(
    () => (packs ?? []).filter((p) => selected.has(p.id)).reduce((sum, p) => sum + p.clip_count, 0),
    [packs, selected],
  )
  const maxRounds = Math.min(available, MAX_ROUNDS)

  function toggle(id: string) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }

  async function start() {
    setLoading(true)
    setError('')
    try {
      const clips = (await Promise.all([...selected].map(listClips))).flat()
      onReady({ clips, mode, rounds: Math.min(rounds, clips.length) })
    } catch (e) {
      setError((e as Error).message)
      setLoading(false)
    }
  }

  return (
    <main className="stage">
      <FilmGrain />
      <CinemaCurtain open />

      <section className="panel panel-setup stack">
        <h2>Préparer la séance</h2>

        <div className="field">
          <span>Les packs</span>
          {packs === null && !error && <p className="muted">Chargement…</p>}
          {packs?.length === 0 && <p className="muted">Aucun pack publié pour l’instant.</p>}
          <div className="tickets">
            {packs?.map((pack) => (
              <button
                key={pack.id}
                type="button"
                className={`ticket${selected.has(pack.id) ? ' ticket-on' : ''}`}
                onClick={() => toggle(pack.id)}
                aria-pressed={selected.has(pack.id)}
              >
                <strong>{pack.title}</strong>
                <span>{pack.clip_count} extrait{pack.clip_count > 1 ? 's' : ''}{pack.is_published ? '' : ' · brouillon'}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>Les réponses</span>
          <div className="mode-choice">
            <button type="button" className={`ticket${mode === 'qcm' ? ' ticket-on' : ''}`} onClick={() => setMode('qcm')} aria-pressed={mode === 'qcm'}>
              <strong>QCM</strong>
              <span>4 propositions, le plus rapide gagne</span>
            </button>
            <button type="button" className={`ticket${mode === 'saisie' ? ' ticket-on' : ''}`} onClick={() => setMode('saisie')} aria-pressed={mode === 'saisie'}>
              <strong>Réponse libre</strong>
              <span>On tape le titre, plusieurs essais</span>
            </button>
          </div>
        </div>

        {maxRounds > 0 && (
          <label className="field">
            <span>Nombre de manches : <strong>{Math.min(rounds, maxRounds)}</strong></span>
            <input type="range" min={1} max={maxRounds} value={Math.min(rounds, maxRounds)} onChange={(e) => setRounds(Number(e.target.value))} />
          </label>
        )}

        <button className="btn btn-gold btn-block" onClick={start} disabled={selected.size === 0 || loading}>
          <Icon name="play" /> {loading ? 'Préparation…' : 'Ouvrir la salle'}
        </button>
        {error && <p className="notice">{error}</p>}
        <Link to="/" className="footer-link">Retour à l’accueil</Link>
      </section>
    </main>
  )
}
