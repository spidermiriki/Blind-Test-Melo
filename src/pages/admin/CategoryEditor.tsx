import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { useYouTubePlayer } from '../../components/useYouTubePlayer'
import { normalize } from '../../lib/answers'
import { deleteClip, listAllClipSummaries, listClips, saveClip, type ClipSummary } from '../../lib/clips'
import { DEFAULT_DURATION, MAX_DURATION, MIN_DURATION, parseAccepted, validateClip } from '../../lib/clipForm'
import { ANSWER_MS } from '../../lib/game'
import { CATEGORIES, type Category, type Clip, type ClipDraft } from '../../lib/types'
import { extractYouTubeId, formatTime, looksLikeVideoLink } from '../../lib/youtube'
import { checkVideos, searchYouTube, type VideoResult } from '../../lib/youtubeSearch'

const NUDGE_SECONDS = 0.5

/** Affiche un temps au dixième de seconde : 83.47 → « 1:23.4 ». */
function formatPrecise(seconds: number) {
  return `${formatTime(seconds)}.${Math.floor((seconds % 1) * 10)}`
}

function isCategory(value: string | undefined): value is Category {
  return !!value && value in CATEGORIES
}

/** Les extraits d'une catégorie, et le formulaire pour en ajouter. */
export function CategoryEditor() {
  const { category: param } = useParams()
  if (!isCategory(param)) {
    return (
      <div className="admin-page stack">
        <p className="notice">Cette catégorie n’existe pas.</p>
        <Link to="/admin" className="footer-link"><Icon name="back" /> Toutes les catégories</Link>
      </div>
    )
  }
  return <Editor category={param} key={param} />
}

function Editor({ category }: { category: Category }) {
  const [clips, setClips] = useState<Clip[] | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // Formulaire de l'extrait en cours
  const [editingId, setEditingId] = useState<string | null>(null)
  const [link, setLink] = useState('')
  const [start, setStart] = useState(0)
  const [duration, setDuration] = useState(DEFAULT_DURATION)
  const [answer, setAnswer] = useState('')
  const [accepted, setAccepted] = useState('')

  // Recherche YouTube : le champ du lien sert aussi de barre de recherche
  const [results, setResults] = useState<VideoResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')

  // Tous les extraits (toutes catégories), pour signaler les doublons
  const [everyClip, setEveryClip] = useState<ClipSummary[]>([])

  // Vidéos qui ne pourront pas être lues en partie (supprimées, limitées par l'âge…), par identifiant
  const [problems, setProblems] = useState<Record<string, string | null>>({})

  const playerBox = useRef<HTMLDivElement>(null)
  const { player, ready, time, playing, error: playerError } = useYouTubePlayer(playerBox)
  const previewTimer = useRef<ReturnType<typeof setTimeout>>()
  const isLink = looksLikeVideoLink(link)
  const videoId = isLink ? extractYouTubeId(link) : null

  const reload = useCallback(async () => {
    try {
      const [own, all] = await Promise.all([listClips([category]), listAllClipSummaries()])
      setClips(own)
      setEveryClip(all)
      // Signale les extraits devenus illisibles. Si YouTube ne répond pas, on n'affiche simplement rien.
      if (own.length > 0) checkVideos(own.map((c) => c.youtube_id)).then((found) => setProblems((p) => ({ ...p, ...found })), () => {})
    } catch (e) {
      setError((e as Error).message)
    }
  }, [category])

  // Vérifie la vidéo choisie dès que le lien est valide.
  useEffect(() => {
    if (!videoId || videoId in problems) return
    let current = true
    checkVideos([videoId]).then((found) => current && setProblems((p) => ({ ...p, ...found })), () => {})
    return () => { current = false }
  }, [videoId, problems])
  const videoProblem = videoId ? problems[videoId] ?? null : null

  const sameVideo = videoId ? everyClip.filter((c) => c.youtube_id === videoId && c.id !== editingId) : []
  const sameAnswer = answer.trim()
    ? everyClip.filter((c) => c.category === category && c.id !== editingId && normalize(c.answer) === normalize(answer))
    : []

  async function search() {
    const query = link.trim()
    if (!query || isLink) return
    setSearching(true)
    setSearchError('')
    try {
      const found = await searchYouTube(query)
      setResults(found)
      if (found.length === 0) setSearchError('Aucune vidéo intégrable trouvée pour cette recherche.')
    } catch (e) {
      setSearchError((e as Error).message)
    } finally {
      setSearching(false)
    }
  }

  function chooseVideo(result: VideoResult) {
    setLink(`https://youtu.be/${result.id}`)
    setResults([])
    setSearchError('')
  }

  useEffect(() => { reload() }, [reload])
  useEffect(() => () => clearTimeout(previewTimer.current), [])

  // Charge la vidéo dans le lecteur dès que le lien est valide.
  // `start` n'est volontairement pas une dépendance : régler le début ne doit pas recharger la vidéo.
  const startRef = useRef(start)
  startRef.current = start
  useEffect(() => {
    if (ready && videoId) player.current?.cueVideoById({ videoId, startSeconds: startRef.current })
  }, [ready, videoId, player])

  async function run(action: () => Promise<unknown>) {
    setError('')
    try {
      await action()
      await reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function setStartHere() {
    setStart(Math.max(0, Math.round(time * 10) / 10))
  }

  function nudgeStart(delta: number) {
    const next = Math.max(0, Math.round((start + delta) * 10) / 10)
    setStart(next)
    player.current?.seekTo(next, true)
  }

  /** Joue l'extrait tel qu'il sera entendu en partie : du début réglé, pendant la durée choisie. */
  function preview() {
    const p = player.current
    if (!p) return
    clearTimeout(previewTimer.current)
    p.seekTo(start, true)
    p.playVideo()
    previewTimer.current = setTimeout(() => p.pauseVideo(), duration * 1000)
  }

  function resetForm() {
    setEditingId(null)
    setLink('')
    setStart(0)
    setAnswer('')
    setAccepted('')
    player.current?.pauseVideo()
  }

  function edit(clip: Clip) {
    setEditingId(clip.id)
    setLink(`https://youtu.be/${clip.youtube_id}`)
    setStart(Number(clip.start_seconds))
    setDuration(clip.duration_seconds)
    setAnswer(clip.answer)
    setAccepted(clip.accepted_answers.join(', '))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const draft: ClipDraft = {
      youtube_id: videoId ?? '',
      start_seconds: start,
      duration_seconds: duration,
      category,
      answer: answer.trim(),
      accepted_answers: parseAccepted(accepted),
    }
    const invalid = validateClip(draft)
    if (invalid) {
      setError(invalid)
      return
    }
    if (videoProblem) {
      setError(`Cette vidéo ne pourra pas être lue en partie : ${videoProblem} Choisis-en une autre.`)
      return
    }
    setSaving(true)
    await run(() => saveClip(draft, editingId ?? undefined))
    setSaving(false)
    resetForm() // la durée reste, pour enchaîner plus vite
  }

  return (
    <div className="admin-page stack">
      <Link to="/admin" className="footer-link"><Icon name="back" /> Toutes les catégories</Link>
      <h1 className="admin-title">{CATEGORIES[category]} <span className="count">{clips?.length ?? '…'} extrait{(clips?.length ?? 0) > 1 ? 's' : ''}</span></h1>

      <div className="editor-grid">
        <form className="panel stack" onSubmit={submit}>
          <h2>{editingId ? 'Modifier l’extrait' : 'Nouvel extrait'}</h2>

          <div className="row">
            <input
              className="input"
              value={link}
              onChange={(e) => { setLink(e.target.value); setResults([]); setSearchError('') }}
              onKeyDown={(e) => {
                // Entrée lance la recherche, au lieu d'enregistrer l'extrait
                if (e.key === 'Enter' && !isLink) {
                  e.preventDefault()
                  search()
                }
              }}
              placeholder="Lien YouTube ou recherche (ex. opening naruto)"
              aria-label="Lien YouTube ou recherche"
            />
            {!isLink && (
              <button type="button" className="btn btn-ghost" onClick={search} disabled={!link.trim() || searching}>
                {searching ? 'Recherche…' : 'Rechercher'}
              </button>
            )}
          </div>
          {searchError && <p className="notice">{searchError}</p>}
          {results.length > 0 && (
            <ul className="search-results">
              {results.map((result) => (
                <li key={result.id}>
                  <button type="button" className="search-result" onClick={() => chooseVideo(result)}>
                    <img src={result.thumbnail} alt="" loading="lazy" />
                    <span className="search-result-text">
                      <strong>{result.title}</strong>
                      <span className="muted">{result.channel}{result.durationSeconds ? ` · ${formatTime(result.durationSeconds)}` : ''}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="player-frame">
            <div ref={playerBox} className="player" />
            {!videoId && <div className="player-placeholder">Colle un lien YouTube ou fais une recherche pour afficher la vidéo</div>}
          </div>
          {playerError && <p className="notice">{playerError}</p>}
          {videoProblem && <p className="notice">Illisible en partie : {videoProblem}</p>}
          {sameVideo.length > 0 && (
            <p className="warning">
              Cette vidéo est déjà utilisée :{' '}
              {sameVideo.map((c) => `« ${c.answer} » (${CATEGORIES[c.category]}, à ${formatTime(Number(c.start_seconds))})`).join(', ')}.
              Vérifie que tu ne prends pas le même moment.
            </p>
          )}

          <div className="timing">
            <div className="timing-now">
              <span className="muted">Lecture</span>
              <strong>{videoId ? formatPrecise(time) : '–'}</strong>
            </div>
            <button type="button" className="btn btn-velvet" onClick={setStartHere} disabled={!videoId}>
              <Icon name="flag" /> Début ici
            </button>
            <div className="timing-start">
              <span className="muted">Début</span>
              <div className="row row-tight">
                <button type="button" className="btn btn-ghost btn-small" onClick={() => nudgeStart(-NUDGE_SECONDS)} disabled={!videoId} aria-label="Reculer le début">−</button>
                <strong>{formatPrecise(start)}</strong>
                <button type="button" className="btn btn-ghost btn-small" onClick={() => nudgeStart(NUDGE_SECONDS)} disabled={!videoId} aria-label="Avancer le début">+</button>
              </div>
            </div>
          </div>

          <label className="field">
            <span>
              Durée totale de l’extrait : <strong>{duration} s</strong>{' '}
              <em>{ANSWER_MS / 1000} s pour répondre, puis {Math.max(5, duration - ANSWER_MS / 1000)} s de révélation</em>
            </span>
            <input type="range" min={MIN_DURATION} max={MAX_DURATION} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
          </label>

          <button type="button" className="btn btn-ghost" onClick={preview} disabled={!videoId || !ready}>
            <Icon name="listen" /> {playing ? 'Lecture…' : 'Écouter l’extrait'}
          </button>

          <label className="field">
            <span>Réponse</span>
            <input className="input" value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={120} placeholder="Ex. L’Attaque des Titans" />
          </label>
          {sameAnswer.length > 0 && (
            <p className="warning">
              « {sameAnswer[0].answer} » existe déjà dans {CATEGORIES[category]}
              {sameAnswer.length > 1 ? ` (${sameAnswer.length} fois)` : ''}. Si c’est un autre extrait de la même œuvre
              (autre opening, générique, bande-son…), tu peux l’ajouter : un seul sortira par partie.
            </p>
          )}

          <label className="field">
            <span>Autres réponses acceptées <em>séparées par des virgules</em></span>
            <input className="input" value={accepted} onChange={(e) => setAccepted(e.target.value)} placeholder="Ex. Shingeki no Kyojin, SNK" />
          </label>

          <div className="row">
            <button className="btn btn-gold btn-block" type="submit" disabled={saving}>
              <Icon name={editingId ? 'edit' : 'plus'} /> {editingId ? 'Enregistrer' : 'Ajouter l’extrait'}
            </button>
            {editingId && <button type="button" className="btn btn-ghost" onClick={resetForm}>Annuler</button>}
          </div>
          {error && <p className="notice">{error}</p>}
        </form>

        <section className="panel stack">
          <h2>Extraits <span className="count">{clips?.length ?? 0}</span></h2>
          {clips === null && <p className="muted">Chargement…</p>}
          {clips?.length === 0 && <p className="muted">Aucun extrait dans cette catégorie pour l’instant.</p>}
          <ol className="clip-list">
            {clips?.map((clip) => (
              <li key={clip.id} className={`clip-item${clip.id === editingId ? ' clip-editing' : ''}`}>
                <img src={`https://i.ytimg.com/vi/${clip.youtube_id}/mqdefault.jpg`} alt="" loading="lazy" />
                <div className="clip-info">
                  <strong>{clip.answer}</strong>
                  <span className="muted">{formatTime(Number(clip.start_seconds))} · {clip.duration_seconds} s</span>
                  {problems[clip.youtube_id] && <span className="clip-problem">Illisible : {problems[clip.youtube_id]}</span>}
                </div>
                <div className="clip-actions">
                  <button className="icon-btn" onClick={() => edit(clip)} aria-label="Modifier"><Icon name="edit" /></button>
                  <button
                    className="icon-btn icon-btn-danger"
                    onClick={() => window.confirm(`Supprimer « ${clip.answer} » ?`) && run(() => deleteClip(clip.id))}
                    aria-label="Supprimer"
                  >
                    <Icon name="trash" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  )
}
