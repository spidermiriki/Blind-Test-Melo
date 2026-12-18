import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CinemaCurtain } from '../../components/CinemaCurtain'
import { FilmGrain } from '../../components/FilmGrain'
import { Icon } from '../../components/Icon'
import { countByCategory, listClips } from '../../lib/clips'
import { MAX_ROUNDS, MAX_TEAMS, MIN_TEAMS, type Mode } from '../../lib/game'
import { forgetPlayed, recentlyPlayed } from '../../lib/history'
import type { SavedGame } from '../../lib/savedGame'
import type { KeptRoom } from './HostRoom'
import { ALL_CATEGORIES, CATEGORIES, type Category, type Clip } from '../../lib/types'

export interface GameSetup {
  clips: Clip[]
  mode: Mode
  rounds: number
  teams?: number // nombre d'équipes, 0 ou absent pour chacun pour soi
}

const DEFAULT_ROUNDS = 10
const TEAM_CHOICES = Array.from({ length: MAX_TEAMS - MIN_TEAMS + 1 }, (_, i) => MIN_TEAMS + i)

interface Props {
  saved: SavedGame | null
  room: KeptRoom | null
  onResume: () => void
  onForget: () => void
  onReady: (setup: GameSetup) => void
}

/** Réglages de la partie : catégories (une ou plusieurs), mode de réponse et nombre de manches. */
export function HostSetup({ saved, room, onResume, onForget, onReady }: Props) {
  const [counts, setCounts] = useState<Partial<Record<Category, number>> | null>(null)
  const [selected, setSelected] = useState<Set<Category>>(new Set())
  const [mode, setMode] = useState<Mode>('qcm')
  const [rounds, setRounds] = useState(DEFAULT_ROUNDS)
  const [teams, setTeams] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [playedTonight, setPlayedTonight] = useState(() => recentlyPlayed().size)

  useEffect(() => {
    countByCategory().then(setCounts).catch((e: Error) => setError(e.message))
  }, [])

  // Seules les catégories qui ont des extraits sont proposées.
  const playable = ALL_CATEGORIES.filter((c) => (counts?.[c] ?? 0) > 0)
  const available = useMemo(
    () => [...selected].reduce((sum, c) => sum + (counts?.[c] ?? 0), 0),
    [counts, selected],
  )
  const maxRounds = Math.min(available, MAX_ROUNDS)
  const allSelected = playable.length > 0 && playable.every((c) => selected.has(c))

  function toggle(category: Category) {
    const next = new Set(selected)
    if (next.has(category)) next.delete(category)
    else next.add(category)
    setSelected(next)
  }

  async function start() {
    setLoading(true)
    setError('')
    try {
      const clips = await listClips([...selected])
      onReady({ clips, mode, rounds: Math.min(rounds, clips.length), teams })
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

        {room && room.players.length > 0 && (
          <p className="kept-room">
            Salle <strong>{room.code}</strong> gardée : {room.players.map((p) => p.name).join(', ')}{' '}
            {room.players.length > 1 ? 'restent connectés' : 'reste connecté'} pendant que tu changes les réglages.
          </p>
        )}

        {saved && (
          <div className="resume-box stack">
            <p>
              <strong>Une séance a été interrompue</strong> : salle {saved.code}, manche {saved.resumeAt + 1} / {saved.rounds.length},{' '}
              {saved.players.length} joueur{saved.players.length > 1 ? 's' : ''}.
            </p>
            <div className="row">
              <button type="button" className="btn btn-gold" onClick={onResume}><Icon name="play" /> Reprendre la séance</button>
              <button type="button" className="btn btn-ghost" onClick={onForget}>L’oublier</button>
            </div>
          </div>
        )}

        <div className="field">
          <div className="row row-between">
            <span>Les catégories</span>
            {playable.length > 1 && (
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setSelected(allSelected ? new Set() : new Set(playable))}>
                {allSelected ? 'Aucune' : 'Toutes'}
              </button>
            )}
          </div>
          {counts === null && !error && <p className="muted">Chargement…</p>}
          {counts && playable.length === 0 && <p className="muted">Aucun extrait pour l’instant : ajoute-en depuis l’espace admin.</p>}
          <div className="tickets tickets-grid">
            {playable.map((category) => (
              <button
                key={category}
                type="button"
                className={`ticket${selected.has(category) ? ' ticket-on' : ''}`}
                onClick={() => toggle(category)}
                aria-pressed={selected.has(category)}
              >
                <strong>{CATEGORIES[category]}</strong>
                <span>{counts?.[category]} extrait{(counts?.[category] ?? 0) > 1 ? 's' : ''}</span>
              </button>
            ))}
          </div>
          {selected.size > 1 && <p className="hint muted">La catégorie de chaque extrait sera annoncée pendant qu’on devine.</p>}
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

        <div className="field">
          <span>Les joueurs</span>
          <div className="mode-choice">
            <button type="button" className={`ticket${teams === 0 ? ' ticket-on' : ''}`} onClick={() => setTeams(0)} aria-pressed={teams === 0}>
              <strong>Chacun pour soi</strong>
              <span>Un classement par joueur</span>
            </button>
            <button type="button" className={`ticket${teams > 0 ? ' ticket-on' : ''}`} onClick={() => setTeams(teams || MIN_TEAMS)} aria-pressed={teams > 0}>
              <strong>En équipes</strong>
              <span>Chacun choisit son équipe sur son téléphone</span>
            </button>
          </div>
          {teams > 0 && (
            <div className="row team-count">
              <span className="muted">Nombre d’équipes</span>
              {TEAM_CHOICES.map((n) => (
                <button key={n} type="button" className={`btn btn-small ${teams === n ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setTeams(n)} aria-pressed={teams === n}>{n}</button>
              ))}
            </div>
          )}
        </div>

        {playedTonight > 0 && (
          <p className="hint muted">
            {playedTonight} extrait{playedTonight > 1 ? 's' : ''} déjà joué{playedTonight > 1 ? 's' : ''} ce soir : ils ne reviendront qu’une fois les autres épuisés.{' '}
            <button type="button" className="link-button" onClick={() => { forgetPlayed(); setPlayedTonight(0) }}>Tout remettre en jeu</button>
          </p>
        )}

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
