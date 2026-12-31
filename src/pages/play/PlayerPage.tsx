import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { DonateLink } from '../../components/DonateLink'
import { FilmGrain } from '../../components/FilmGrain'
import { FinalBadge, GameHighlights, StreakFlame, streakOf } from '../../components/GameHighlights'
import type { RoundResult } from '../../lib/game'
import { Icon } from '../../components/Icon'
import { TeamScores, ordinal, rankClass, teamName } from '../../components/Teams'
import { ranking, type Snapshot } from '../../lib/game'
import { MAX_TRIES, type Feedback } from '../../lib/hostGame'
import { HOST_KEY, openRoomChannel, presentKeys, send, type HostEvents } from '../../lib/realtime'
import { cleanName, MAX_NAME_LENGTH, playerIdentity, rememberName } from '../../lib/room'
import { CATEGORY_QUESTIONS } from '../../lib/types'

/** Téléphone d'un joueur : pseudo, puis la partie. */
export function PlayerPage() {
  const code = (useParams().code ?? '').toUpperCase()
  const [name, setName] = useState(() => rememberName())
  const [joined, setJoined] = useState(false)
  const [takenName, setTakenName] = useState('') // pseudo refusé par l'écran de la salle

  function join(event: FormEvent) {
    event.preventDefault()
    const clean = cleanName(name)
    if (!clean) return
    rememberName(clean)
    setName(clean)
    setTakenName('')
    setJoined(true)
  }

  if (joined) return <PlayerGame code={code} name={name} onNameTaken={() => { setTakenName(name); setJoined(false) }} />

  return (
    <main className="stage stage-player">
      <FilmGrain />
      <form className="panel stack" onSubmit={join}>
        <p className="muted">Salle</p>
        <div className="room-code room-code-small">{code}</div>
        <h2>Ton pseudo</h2>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME_LENGTH} placeholder="Ex. Melo" autoFocus aria-label="Pseudo" />
        {takenName && <p className="notice">« {takenName} » est déjà pris dans cette salle : choisis un autre pseudo.</p>}
        <button className="btn btn-gold btn-block" type="submit" disabled={!cleanName(name)}><Icon name="join" /> Entrer dans la salle</button>
        <Link to="/" className="footer-link">Retour à l’accueil</Link>
      </form>
    </main>
  )
}

function PlayerGame({ code, name, onNameTaken }: { code: string; name: string; onNameTaken: () => void }) {
  const id = useMemo(() => playerIdentity(), [])
  const channelRef = useRef<RealtimeChannel | null>(null)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [deadline, setDeadline] = useState(0) // fin du chrono, selon l'horloge du téléphone
  const [hostOnline, setHostOnline] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [, tick] = useState(0)

  // Ce que le joueur a fait pendant la manche en cours
  const [choice, setChoice] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [lastTry, setLastTry] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const outOfTries = !!feedback && !feedback.correct && feedback.triesLeft === 0
  const [teamDraft, setTeamDraft] = useState('') // nouveau nom d'équipe en cours de saisie
  const roundIndex = snapshot?.question?.index ?? snapshot?.reveal?.index ?? 0

  useEffect(() => {
    let channel: RealtimeChannel
    try {
      channel = openRoomChannel(code, id)
    } catch (e) {
      setError((e as Error).message)
      return
    }
    channelRef.current = channel
    const hello = () => send(channel, 'hello', { id, name })

    channel
      .on('broadcast', { event: 'snapshot' }, ({ payload }: { payload: HostEvents['snapshot'] }) => {
        setSnapshot(payload.snapshot)
        setNotice(payload.notice)
        if (payload.snapshot.question) setDeadline(Date.now() + payload.snapshot.question.remainingMs)
        // L'écran de la salle ne nous connaît pas (il vient d'ouvrir, ou nous a perdus) : on se présente.
        if (!payload.snapshot.players.some((p) => p.id === id)) hello()
      })
      .on('broadcast', { event: 'nameTaken' }, ({ payload }: { payload: HostEvents['nameTaken'] }) => {
        if (payload.playerId === id) onNameTaken()
      })
      .on('broadcast', { event: 'feedback' }, ({ payload }: { payload: HostEvents['feedback'] }) => {
        if (payload.playerId !== id) return
        setFeedback(payload)
        // Essai trop rapide : ignoré sans être noté, on garde ce qui est tapé pour le renvoyer.
        if (!payload.correct && payload.refused !== 'trop-vite') {
          // Raté : le champ se vide aussitôt pour retenter sans perdre de temps à effacer.
          setText('')
          inputRef.current?.focus()
        }
      })
      .on('presence', { event: 'sync' }, () => setHostOnline(presentKeys(channel).has(HOST_KEY)))
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          channel.track({ name })
          hello()
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setError('Connexion impossible. Vérifie ta connexion internet.')
        }
      })

    return () => { channel.unsubscribe() }
  }, [code, id, name])

  // Nouvelle manche : on efface la réponse précédente.
  useEffect(() => {
    setChoice(null)
    setText('')
    setFeedback(null)
  }, [roundIndex])

  // Le chrono avance à l'écran pendant les manches.
  const phase = snapshot?.phase
  useEffect(() => {
    if (phase !== 'question') return
    const timer = setInterval(() => tick((t) => t + 1), 200)
    return () => clearInterval(timer)
  }, [phase])

  function answer(value: string) {
    const channel = channelRef.current
    if (!channel || !snapshot?.question) return
    send(channel, 'answer', { id, index: snapshot.question.index, value })
  }

  function chooseTeam(team: number) {
    const channel = channelRef.current
    if (channel) send(channel, 'team', { id, team })
    setTeamDraft('')
  }

  function renameTeam(event: FormEvent) {
    event.preventDefault()
    const channel = channelRef.current
    if (!channel || nameTaken) return
    send(channel, 'teamName', { id, name: cleanName(teamDraft) })
    setTeamDraft('')
  }

  function pick(option: string) {
    if (choice) return
    setChoice(option)
    answer(option)
  }

  function submitText(event: FormEvent) {
    event.preventDefault()
    if (!text.trim() || feedback?.correct || outOfTries) return
    setFeedback(null)
    setLastTry(text.trim())
    answer(text.trim())
    inputRef.current?.focus() // le clavier reste ouvert sur téléphone
  }

  const me = snapshot?.players.find((p) => p.id === id)
  const ranked = snapshot ? ranking(snapshot.players) : []
  const rank = ranked.findIndex((p) => p.id === id) + 1
  const myTeam = me?.team ?? null
  const foundCount = snapshot?.reveal ? Object.values(snapshot.reveal.results).filter((r) => r.correct).length : 0
  const teamRank = snapshot?.teams ? snapshot.teams.findIndex((t) => t.id === myTeam) + 1 : 0
  const myTeamName = teamName(snapshot?.teams, myTeam)
  const draft = cleanName(teamDraft)
  const nameTaken = !!draft && !!snapshot?.teams?.some((t) => t.id !== myTeam && t.name.toLowerCase() === draft.toLowerCase())
  // Choix de l'équipe, entre deux parties : les équipes dans leur ordre fixe (pas celui du classement).
  const teamPicker = snapshot?.teams && snapshot.teamsOpen && (
    <div className="team-picker">
      <p className="muted">Ton équipe</p>
      <div className="team-picker-buttons">
        {[...snapshot.teams].sort((a, b) => a.id - b.id).map((team) => (
          <button
            key={team.id}
            type="button"
            className={`team-button team-${team.id}${team.id === myTeam ? ' team-mine' : ''}`}
            onClick={() => chooseTeam(team.id)}
            aria-pressed={team.id === myTeam}
          >
            {team.name} <span>{team.members}</span>
          </button>
        ))}
      </div>
      {myTeam !== null && (
        <form className="team-rename" onSubmit={renameTeam}>
          <input
            className="input"
            value={teamDraft}
            onChange={(e) => setTeamDraft(e.target.value)}
            maxLength={MAX_NAME_LENGTH}
            placeholder="Nouveau nom d’équipe"
            aria-label="Nom de ton équipe"
          />
          <button className="btn btn-ghost" type="submit" disabled={!draft || nameTaken}>OK</button>
          {nameTaken && <p className="verdict-ko">Une autre équipe s’appelle déjà comme ça.</p>}
        </form>
      )}
    </div>
  )
  const question = snapshot?.question
  const remaining = question ? Math.max(0, deadline - Date.now()) : 0
  const secondsLeft = phase === 'question' && question ? Math.ceil(remaining / 1000) : null
  const hurry = secondsLeft !== null && secondsLeft <= 3

  // Le téléphone vibre à 3, 2 et 1 secondes de la fin (en même temps que les bips de la salle).
  useEffect(() => {
    if (secondsLeft !== null && secondsLeft >= 1 && secondsLeft <= 3) navigator.vibrate?.(secondsLeft === 1 ? 200 : 60)
  }, [secondsLeft])

  return (
    <main className="stage stage-player">
      <FilmGrain />
      <header className="player-header">
        <span>Salle <strong>{code}</strong></span>
        <span>
          {myTeam !== null && <span className={`team-tag team-${myTeam}`}>{myTeamName}</span>} {name}{me ? ` · ${me.score} pts` : ''}
        </span>
      </header>

      {error && <p className="notice">{error}</p>}

      {!error && (!snapshot || !hostOnline) && (
        <section className="panel stack">
          <h2>{snapshot ? 'L’écran de la salle s’est déconnecté' : 'Connexion à la salle…'}</h2>
          <p className="muted">{snapshot ? 'Attends qu’il revienne : ta place et tes points sont gardés.' : `Vérifie que le code ${code} est le bon et que la salle est ouverte.`}</p>
        </section>
      )}

      {snapshot && hostOnline && (
        <>
          {notice && <p className="notice">{notice}</p>}

          {phase === 'lobby' && (
            <section className="panel stack">
              <h2>Tu es dans la salle</h2>
              <p className="muted">La séance va bientôt commencer. Regarde l’écran !</p>
              {teamPicker}
              <ul className="player-chips">
                {snapshot.players.filter((p) => p.online).map((p) => <li key={p.id} className={p.id === id ? 'me' : ''}>{p.name}</li>)}
              </ul>
            </section>
          )}

          {phase === 'countdown' && (
            <section className="panel stack">
              <p className="muted">Manche {question?.index ?? ''}{question ? ` / ${question.total}` : ''}</p>
              {question && <p className="category-question category-question-small">{CATEGORY_QUESTIONS[question.category]}</p>}
              {question?.final && <FinalBadge />}
              <div className="countdown countdown-small" key={snapshot.countdown}>{snapshot.countdown || '…'}</div>
              <p className="muted">Écoute bien…</p>
            </section>
          )}

          {phase === 'question' && question && (
            <section className="panel stack">
              <span className="muted">Manche {question.index} / {question.total}</span>
              <p className="category-question category-question-small">{CATEGORY_QUESTIONS[question.category]}</p>
              {question.final && <FinalBadge />}
              <div className={`timer-bar${hurry ? ' timer-bar-hurry' : ''}`}><span style={{ width: `${(remaining / question.durationMs) * 100}%` }} /></div>
              {hurry && <div className="hurry-count" key={secondsLeft}>{secondsLeft}</div>}

              {question.options ? (
                <div className="options">
                  {question.options.map((option, i) => (
                    <button
                      key={option}
                      className={`option option-${i}${choice === option ? ' option-picked' : ''}`}
                      onClick={() => pick(option)}
                      disabled={!!choice}
                    >
                      <span className="option-letter">{String.fromCharCode(65 + i)}</span>
                      {option}
                    </button>
                  ))}
                  {choice && <p className="muted">Réponse envoyée. Verdict à la révélation !</p>}
                </div>
              ) : feedback?.correct ? (
                <div className="verdict verdict-ok">
                  Trouvé ! <strong>+{feedback.points}</strong>
                  <StreakLine result={feedback} />
                </div>
              ) : (
                <form className="stack" onSubmit={submitText}>
                  <input
                    ref={inputRef}
                    className={`input${feedback && !feedback.correct && !feedback.refused ? ' input-wrong' : ''}`}
                    disabled={outOfTries}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Titre de l’œuvre"
                    aria-label="Ta réponse"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    enterKeyHint="send"
                    autoFocus
                  />
                  {feedback && !feedback.correct && (
                    <p className="verdict verdict-ko">
                      {outOfTries
                        ? `Plus d’essais pour cette manche (${MAX_TRIES} au maximum).`
                        : feedback.refused === 'trop-vite'
                          ? 'Doucement : un essai à la fois.'
                          : `« ${lastTry} » : raté, réessaie !`}
                      {!outOfTries && feedback.triesLeft !== undefined && (
                        <small className="tries-left">
                          {feedback.triesLeft} essai{feedback.triesLeft > 1 ? 's' : ''} restant{feedback.triesLeft > 1 ? 's' : ''}
                        </small>
                      )}
                    </p>
                  )}
                  <button className="btn btn-gold btn-block" type="submit" disabled={!text.trim() || outOfTries}>Valider</button>
                </form>
              )}
            </section>
          )}

          {phase === 'reveal' && snapshot.reveal && (
            <section className="panel stack">
              <p className="muted">C’était</p>
              <h2>{snapshot.reveal.answer}</h2>
              {snapshot.reveal.results[id]?.correct
                ? (
                    <div className="verdict verdict-ok">
                      Bien joué ! <strong>+{snapshot.reveal.results[id].points}</strong>
                      <StreakLine result={snapshot.reveal.results[id]} />
                    </div>
                  )
                : <div className="verdict verdict-ko">Pas cette fois…</div>}
              {/* Classement de la manche : seulement pour ceux qui ont trouvé, par ordre de rapidité. */}
              {snapshot.reveal.results[id]?.rank && (
                <p className={`rank-panel ${rankClass(snapshot.reveal.results[id].rank!)}`}>
                  {snapshot.reveal.results[id].rank === 1
                    ? <>Le <strong>plus rapide</strong> à trouver{foundCount > 1 ? ` sur ${foundCount}` : ''} !</>
                    : <>Trouvé en <strong>{snapshot.reveal.results[id].rank}e</strong> sur {foundCount}</>}
                </p>
              )}
              {snapshot.teams && <TeamScores teams={snapshot.teams} mine={myTeam} />}
            </section>
          )}

          {phase === 'podium' && (
            <section className="panel stack">
              <h2>Fin de la séance</h2>
              {snapshot.teams && teamRank > 0 && myTeam !== null && (
                <div className="verdict verdict-ok">{myTeamName} finit <strong>{ordinal(teamRank)}</strong></div>
              )}
              {snapshot.teams && <TeamScores teams={snapshot.teams} mine={myTeam} />}
              {rank > 0 && <div className={`rank-panel rank-panel-big ${rankClass(rank)}`}>Tu finis <strong>{rank}{rank === 1 ? 'er' : 'e'}</strong> avec {me?.score ?? 0} pts</div>}
              <ol className="mini-scores">
                {ranked.slice(0, 5).map((p, i) => <li key={p.id} className={`${rankClass(i + 1)}${p.id === id ? ' me' : ''}`}><span>{p.name}</span><span /><strong>{p.score}</strong></li>)}
              </ol>
              <GameHighlights stats={snapshot.stats} compact />
              {teamPicker}
              <p className="donate-row"><DonateLink /></p>
            </section>
          )}
        </>
      )}
    </main>
  )
}

/** Sous un « Trouvé ! » : la flamme de la série, et le bonus qu'elle rapporte. */
function StreakLine({ result }: { result: RoundResult | undefined }) {
  const streak = streakOf(result)
  if (!streak) return null
  return (
    <span className="streak-line">
      <StreakFlame streak={streak} big />
      {result?.bonus ? <small>+{result.bonus} de bonus</small> : <small>Encore une pour le bonus !</small>}
    </span>
  )
}
