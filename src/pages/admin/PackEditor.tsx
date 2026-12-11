import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { useYouTubePlayer } from '../../components/useYouTubePlayer'
import { DEFAULT_DURATION, MAX_DURATION, MIN_DURATION, parseAccepted, validateClip } from '../../lib/clipForm'
import { ANSWER_MS } from '../../lib/game'
import { deleteClip, getPack, listClips, reorderClips, saveClip, updatePack } from '../../lib/packs'
import { CATEGORIES, type Category, type Clip, type ClipDraft, type Pack } from '../../lib/types'
import { extractYouTubeId, formatTime } from '../../lib/youtube'

const NUDGE_SECONDS = 0.5

/** Affiche un temps au dixième de seconde : 83.47 → « 1:23.4 ». */
function formatPrecise(seconds: number) {
  return `${formatTime(seconds)}.${Math.floor((seconds % 1) * 10)}`
}

export function PackEditor() {
  const { packId = '' } = useParams()
  const [pack, setPack] = useState<Pack | null>(null)
  const [clips, setClips] = useState<Clip[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // Formulaire de l'extrait en cours
  const [editingId, setEditingId] = useState<string | null>(null)
  const [link, setLink] = useState('')
  const [start, setStart] = useState(0)
  const [duration, setDuration] = useState(DEFAULT_DURATION)
  const [category, setCategory] = useState<Category>('anime')
  const [answer, setAnswer] = useState('')
  const [accepted, setAccepted] = useState('')

  const playerBox = useRef<HTMLDivElement>(null)
  const { player, ready, time, playing, error: playerError } = useYouTubePlayer(playerBox)
  const previewTimer = useRef<ReturnType<typeof setTimeout>>()
  const videoId = extractYouTubeId(link)

  const reload = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([getPack(packId), listClips(packId)])
      setPack(p)
      setClips(c)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [packId])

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

  function savePackField(patch: Partial<Pick<Pack, 'title' | 'description' | 'is_published'>>) {
    if (!pack) return
    setPack({ ...pack, ...patch })
    run(() => updatePack(pack.id, patch))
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
    setCategory(clip.category)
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
    setSaving(true)
    await run(() => saveClip(packId, draft, clips, editingId ?? undefined))
    setSaving(false)
    resetForm() // la catégorie et la durée restent, pour enchaîner plus vite
  }

  function move(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= clips.length) return
    const ordered = [...clips]
    ;[ordered[index], ordered[target]] = [ordered[target], ordered[index]]
    setClips(ordered)
    run(() => reorderClips(ordered))
  }

  if (!pack) {
    return <div className="admin-page">{error ? <p className="notice">{error}</p> : <p className="muted">Chargement…</p>}</div>
  }

  return (
    <div className="admin-page stack">
      <Link to="/admin" className="footer-link"><Icon name="back" /> Tous les packs</Link>

      <section className="panel panel-wide stack">
        <div className="row">
          <input
            className="input input-title"
            defaultValue={pack.title}
            maxLength={80}
            aria-label="Nom du pack"
            onBlur={(e) => e.target.value.trim() && e.target.value !== pack.title && savePackField({ title: e.target.value.trim() })}
          />
          <button className="btn btn-ghost" onClick={() => savePackField({ is_published: !pack.is_published })}>
            <Icon name="eye" /> {pack.is_published ? 'Publié' : 'Brouillon'}
          </button>
        </div>
        <textarea
          className="input"
          rows={2}
          defaultValue={pack.description}
          maxLength={300}
          placeholder="Description du pack (facultatif)"
          aria-label="Description du pack"
          onBlur={(e) => e.target.value !== pack.description && savePackField({ description: e.target.value.trim() })}
        />
      </section>

      <div className="editor-grid">
        <form className="panel stack" onSubmit={submit}>
          <h2>{editingId ? 'Modifier l’extrait' : 'Nouvel extrait'}</h2>

          <input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Lien YouTube" aria-label="Lien YouTube" />

          <div className="player-frame">
            <div ref={playerBox} className="player" />
            {!videoId && <div className="player-placeholder">Colle un lien YouTube pour afficher la vidéo</div>}
          </div>
          {playerError && <p className="notice">{playerError}</p>}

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

          <div className="field">
            <span>Catégorie</span>
            <div className="chips">
              {(Object.keys(CATEGORIES) as Category[]).map((key) => (
                <button type="button" key={key} className={`chip${category === key ? ' chip-on' : ''}`} onClick={() => setCategory(key)}>
                  {CATEGORIES[key]}
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span>Réponse</span>
            <input className="input" value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={120} placeholder="Ex. L’Attaque des Titans" />
          </label>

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
          <h2>Extraits <span className="count">{clips.length}</span></h2>
          {clips.length === 0 && <p className="muted">Aucun extrait pour l’instant.</p>}
          <ol className="clip-list">
            {clips.map((clip, index) => (
              <li key={clip.id} className={`clip-item${clip.id === editingId ? ' clip-editing' : ''}`}>
                <img src={`https://i.ytimg.com/vi/${clip.youtube_id}/mqdefault.jpg`} alt="" loading="lazy" />
                <div className="clip-info">
                  <strong>{clip.answer}</strong>
                  <span className="muted">
                    {CATEGORIES[clip.category]} · {formatTime(Number(clip.start_seconds))} · {clip.duration_seconds} s
                  </span>
                </div>
                <div className="clip-actions">
                  <button className="icon-btn" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Monter"><Icon name="up" /></button>
                  <button className="icon-btn" onClick={() => move(index, 1)} disabled={index === clips.length - 1} aria-label="Descendre"><Icon name="down" /></button>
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
