import { useEffect, useMemo, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { CinemaCurtain } from '../../components/CinemaCurtain'
import { FilmGrain } from '../../components/FilmGrain'
import { FinalBadge, GameHighlights, StreakFlame, streakOf } from '../../components/GameHighlights'
import { TeamColumns, TeamScores, rankClass, teamName } from '../../components/Teams'
import { Icon } from '../../components/Icon'
import { QrCode } from '../../components/QrCode'
import { useYouTubePlayer } from '../../components/useYouTubePlayer'
import { beep, projector, unlockAudio } from '../../lib/sounds'
import { ranking } from '../../lib/game'
import { markPlayed, recentlyPlayed } from '../../lib/history'
import { COUNTDOWN_SECONDS, HostGame, type Media } from '../../lib/hostGame'
import { HOST_KEY, openRoomChannel, presentKeys, send, type PlayerEvents } from '../../lib/realtime'
import { cleanName, generateRoomCode, joinUrl } from '../../lib/room'
import { forgetSavedGame, saveGame, type SavedGame } from '../../lib/savedGame'
import { CATEGORY_QUESTIONS } from '../../lib/types'
import type { GameSetup } from './HostSetup'

const PLAY_TIMEOUT_MS = 10000 // au-delà, la vidéo est considérée comme illisible
const YT_PLAYING = 1
const SCREEN_PLAYER_VARS = { controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, rel: 0, playsinline: 1 }

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * L'écran de la salle pendant une partie : salle d'attente, manches, révélations, podium.
 * Avec `resume`, rouvre la même salle et reprend une partie interrompue.
 */
export interface KeptRoom {
  code: string
  players: { id: string; name: string }[]
}

export function HostRoom({ setup, resume, room, onExit }: {
  setup: GameSetup
  resume?: SavedGame
  /** Salle gardée après un changement de réglages : même code, mêmes joueurs. */
  room?: KeptRoom | null
  onExit: (room: KeptRoom) => void
}) {
  const code = useMemo(() => resume?.code ?? room?.code ?? generateRoomCode(), [resume, room])
  const playerBox = useRef<HTMLDivElement>(null)
  // Sur l'écran de la salle, la vidéo est projetée « nue » : ni boutons ni titre YouTube.
  const { player, ready } = useYouTubePlayer(playerBox, SCREEN_PLAYER_VARS)
  const gameRef = useRef<HostGame | null>(null)
  const channelRef = useRef<RealtimeChannel | null>(null)
  const [, setVersion] = useState(0)
  const [error, setError] = useState('')

  // Le lecteur vidéo, piloté par le moteur de partie.
  const media = useMemo<Media>(() => ({
    async play(clip) {
      const p = player.current
      if (!p) return false
      p.loadVideoById({ videoId: clip.youtube_id, startSeconds: Number(clip.start_seconds) })
      const started = performance.now()
      while (performance.now() - started < PLAY_TIMEOUT_MS) {
        await wait(100)
        if (p.getPlayerState() === YT_PLAYING) return true
      }
      p.pauseVideo()
      return false
    },
    reveal() {
      // Pas de retour au début : l'extrait continue là où il en est, le rideau s'ouvre dessus.
      player.current?.playVideo()
    },
    stop() {
      player.current?.pauseVideo()
    },
  }), [player])

  useEffect(() => {
    let channel: RealtimeChannel
    try {
      channel = openRoomChannel(code, HOST_KEY)
    } catch (e) {
      setError((e as Error).message)
      return
    }
    channelRef.current = channel
    let subscribed = false

    const broadcast = () => {
      const game = gameRef.current
      if (game && subscribed) send(channel, 'snapshot', { snapshot: game.snapshot(), notice: game.notice })
    }
    // Chaque changement est sauvegardé, pour pouvoir reprendre la partie si la page se recharge.
    const persist = () => {
      const state = gameRef.current?.exportState()
      if (state) saveGame({ code, setup: { clips: setup.clips, mode: setup.mode, rounds: setup.rounds, teams: setup.teams }, ...state })
      else forgetSavedGame()
    }
    const game = new HostGame(
      setup.clips,
      { mode: setup.mode, rounds: setup.rounds, teams: setup.teams, history: { played: recentlyPlayed, add: markPlayed } },
      media,
      () => {
        setVersion((v) => v + 1)
        broadcast()
        persist()
      },
      (feedback) => send(channel, 'feedback', feedback),
    )
    gameRef.current = game
    if (resume) game.restore(resume)
    else if (room) game.welcome(room.players)

    // Onglet caché ou fenêtre réduite : le navigateur ralentit les chronos, on met la séance en pause.
    const onVisibility = () => {
      if (document.hidden) game.suspend()
    }
    document.addEventListener('visibilitychange', onVisibility)

    channel
      .on('broadcast', { event: 'hello' }, ({ payload }: { payload: PlayerEvents['hello'] }) => {
        const name = cleanName(payload.name)
        if (payload.id && name && !game.join(payload.id, name)) send(channel, 'nameTaken', { playerId: payload.id })
      })
      .on('broadcast', { event: 'answer' }, ({ payload }: { payload: PlayerEvents['answer'] }) => {
        game.answer(payload.id, payload.index, String(payload.value).slice(0, 120))
      })
      .on('broadcast', { event: 'team' }, ({ payload }: { payload: PlayerEvents['team'] }) => {
        game.setTeam(payload.id, Number(payload.team))
      })
      .on('broadcast', { event: 'teamName' }, ({ payload }: { payload: PlayerEvents['teamName'] }) => {
        game.renameTeam(payload.id, String(payload.name))
      })
      .on('presence', { event: 'sync' }, () => {
        const keys = presentKeys(channel)
        keys.delete(HOST_KEY)
        game.setOnline(keys)
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          subscribed = true
          channel.track({ role: 'host' })
          broadcast()
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setError('Connexion temps réel impossible. Vérifie ta connexion internet.')
        }
      })

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      game.destroy()
      channel.unsubscribe()
    }
  }, [code, setup, resume, room, media])

  // Le chrono à l'écran se met à jour pendant les manches.
  const game = gameRef.current
  const phase = game?.phase ?? 'lobby'
  useEffect(() => {
    if (phase !== 'question') return
    const timer = setInterval(() => setVersion((v) => v + 1), 200)
    return () => clearInterval(timer)
  }, [phase])

  const snapshot = game?.snapshot()
  const secondsLeft = snapshot?.question && phase === 'question' ? Math.ceil(snapshot.question.remainingMs / 1000) : null

  // Bip à 3, 2 et 1 secondes de la fin, pour faire monter la pression.
  useEffect(() => {
    if (secondsLeft !== null && secondsLeft >= 1 && secondsLeft <= 3) beep(secondsLeft === 1)
  }, [secondsLeft])

  // Cliquetis du projecteur pendant le compte à rebours avant chaque extrait.
  const roundIndex = game?.index ?? -1
  useEffect(() => {
    if (phase !== 'countdown') return
    return projector(COUNTDOWN_SECONDS)
  }, [phase, roundIndex])

  function start() {
    unlockAudio()
    game?.start()
  }

  /** Retour aux réglages : la salle et ses joueurs connectés sont gardés pour la séance suivante. */
  function leave() {
    const players = game ? [...game.players.values()].filter((p) => p.online).map(({ id, name }) => ({ id, name })) : []
    onExit({ code, players })
  }

  function resumeGame() {
    unlockAudio()
    game?.resume()
  }

  const pendingResume = game?.pendingResume ?? null

  const players = snapshot ? ranking(snapshot.players) : []
  const online = players.filter((p) => p.online)
  const curtainOpen = phase === 'lobby' || phase === 'reveal'
  const round = game?.round

  return (
    <main className="stage stage-host">
      <FilmGrain />

      {/* L'écran de cinéma, caché derrière le rideau pendant l'écoute. */}
      <div className={`screen${phase === 'reveal' ? ' screen-on' : ''}`}>
        <div className="screen-canvas">
          <div ref={playerBox} className="player" />
          {/* Toile de projection par-dessus l'image (et aucun clic possible sur la vidéo) */}
          <div className="screen-texture" aria-hidden="true" />
          {/* Bandeau d'info façon journal télé, dans l'image, une fois l'écran dévoilé */}
          {phase === 'reveal' && snapshot?.reveal && round && (
            <div className="lower-third" key={snapshot.reveal.index}>
              <div className="lower-third-bar">
                <span className="lower-third-label">C’était</span>
                <strong className="lower-third-title">{snapshot.reveal.answer}</strong>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className={`projector-beam${phase === 'reveal' ? ' projector-beam-on' : ''}`} aria-hidden="true" />

      <CinemaCurtain open={curtainOpen} />

      <div className="hud">
        {/* Pendant la révélation, l'écran appartient au film : la pastille d'infos s'efface. */}
        <header className={`hud-top${phase === 'reveal' ? ' hud-top-hidden' : ''}`}>
          <span className="hud-code">Salle <strong>{code}</strong></span>
          {snapshot?.question && <span className="hud-round">Manche {snapshot.question.index} / {snapshot.question.total}</span>}
          {phase === 'reveal' && snapshot?.reveal && <span className="hud-round">Manche {snapshot.reveal.index} / {game?.rounds.length}</span>}
          <span className="hud-players">{online.length} joueur{online.length > 1 ? 's' : ''}</span>
        </header>

        {error && <p className="notice hud-notice">{error}</p>}
        {game?.notice && <p className="notice hud-notice">{game.notice}</p>}

        {phase === 'lobby' && (
          <section className="lobby">
            <div className="panel lobby-join stack">
              <h2>Rejoignez la séance</h2>
              <p className="muted">Scannez le QR code, ou allez sur <strong>{window.location.host}</strong> et entrez le code :</p>
              <div className="room-code">{code}</div>
              <QrCode value={joinUrl(code)} label={`QR code pour rejoindre la salle ${code}`} />
            </div>
            <div className="panel lobby-players stack">
              <h2>Dans la salle <span className="count">{online.length}</span></h2>
              {online.length === 0 && <p className="muted">En attente des premiers spectateurs…</p>}
              {game && snapshot?.teams ? (
                <>
                  <TeamColumns players={players} teams={snapshot.teams} />
                  {snapshot?.teamsOpen && online.length > 1 && (
                    <button className="btn btn-ghost btn-block" onClick={() => game.shuffleTeams()}>Mélanger les équipes au hasard</button>
                  )}
                </>
              ) : (
                <ul className="player-chips">
                  {online.map((p) => <li key={p.id}>{p.name}</li>)}
                </ul>
              )}
              {pendingResume !== null ? (
                <>
                  <p className="muted">Partie interrompue : chacun garde ses points et réapparaît dès que son téléphone se reconnecte.</p>
                  <button className="btn btn-gold btn-block" disabled={!ready} onClick={resumeGame}>
                    <Icon name="play" /> {ready ? `Reprendre à la manche ${pendingResume + 1} / ${game?.rounds.length}` : 'Chargement du lecteur…'}
                  </button>
                  <button className="btn btn-ghost btn-block" disabled={online.length === 0 || !ready} onClick={start}>Recommencer à zéro</button>
                </>
              ) : (
                <button className="btn btn-gold btn-block" disabled={online.length === 0 || !ready} onClick={start}>
                  <Icon name="play" /> {ready ? 'Lancer la séance' : 'Chargement du lecteur…'}
                </button>
              )}
              <button className="btn btn-ghost btn-block" onClick={leave}><Icon name="back" /> Changer les réglages</button>
            </div>
          </section>
        )}

        {phase === 'countdown' && (
          <div className="countdown-wrap">
            {/* La catégorie est annoncée avant même que le son démarre. */}
            {snapshot?.question && <p className="category-question">{CATEGORY_QUESTIONS[snapshot.question.category]}</p>}
            {snapshot?.question?.final && <FinalBadge />}
            <div className="countdown" key={snapshot?.countdown}>
              {snapshot?.countdown ? snapshot.countdown : <span className="countdown-loading">Silence, ça tourne…</span>}
            </div>
          </div>
        )}

        {phase === 'question' && snapshot?.question && round && (
          <section className="question">
            <p className="category-question">{CATEGORY_QUESTIONS[snapshot.question.category]}</p>
            {snapshot.question.final && <FinalBadge />}
            <div className={`big-timer${secondsLeft !== null && secondsLeft <= 3 ? ' big-timer-hurry' : ''}`} key={secondsLeft}>{secondsLeft}</div>
            <div className="timer-bar"><span style={{ width: `${(snapshot.question.remainingMs / snapshot.question.durationMs) * 100}%` }} /></div>
            <p className="answered-count">{snapshot.answered.length} / {online.length} {setup.mode === 'qcm' ? 'ont répondu' : 'ont trouvé'}</p>
            {round.options && (
              <ol className="host-options">
                {round.options.map((option, i) => <li key={option}><span>{String.fromCharCode(65 + i)}</span>{option}</li>)}
              </ol>
            )}
          </section>
        )}

        {phase === 'reveal' && snapshot?.reveal && (
          <section className="reveal">
            {snapshot.teams && <TeamScores teams={snapshot.teams} />}
            <ol className="mini-scores">
              {players.map((p, i) => {
                const result = snapshot.reveal!.results[p.id]
                return (
                  <li key={p.id} className={`${rankClass(i + 1)}${result?.correct ? ' found' : ''}`} style={{ animationDelay: `${3.6 + i * 0.12}s` }}>
                    <span className="mini-name"><span className="mini-name-text">{p.name}</span><StreakFlame streak={streakOf(result)} /></span>
                    <span>{result?.correct ? `+${result.points}` : ''}</span>
                    <strong>{p.score}</strong>
                  </li>
                )
              })}
            </ol>
          </section>
        )}

        {phase === 'podium' && (
          <section className="podium">
            <h2 className="podium-title">Fin de la séance</h2>
            {snapshot?.teams ? (
              <>
                {/* En équipes, le podium est celui des équipes ; le classement individuel suit. */}
                <ol className="podium-steps">
                  {snapshot.teams.filter((t) => t.members > 0).slice(0, 3).map((team, i) => (
                    <li key={team.id} className={`step step-${i + 1} team-${team.id}`}>
                      <span className="step-name">{team.name}</span>
                      <span className="step-score">{team.score} pts de moyenne</span>
                      <span className="step-block">{i + 1}</span>
                    </li>
                  ))}
                </ol>
                <ol className="mini-scores">
                  {players.map((p, i) => (
                    <li key={p.id} className={rankClass(i + 1)}>
                      <span>{p.name}</span>
                      <span className={`team-tag team-${p.team}`}>{teamName(snapshot.teams, p.team)}</span>
                      <strong>{p.score}</strong>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <>
                <ol className="podium-steps">
                  {players.slice(0, 3).map((p, i) => (
                    <li key={p.id} className={`step step-${i + 1}`}>
                      <span className="step-name">{p.name}</span>
                      <span className="step-score">{p.score} pts</span>
                      <span className="step-block">{i + 1}</span>
                    </li>
                  ))}
                </ol>
                {players.length > 3 && (
                  <ol className="mini-scores" start={4}>
                    {players.slice(3).map((p) => <li key={p.id} className={rankClass(4)}><span>{p.name}</span><span /><strong>{p.score}</strong></li>)}
                  </ol>
                )}
              </>
            )}
            <GameHighlights stats={snapshot?.stats ?? null} />
            <div className="row">
              <button className="btn btn-gold" onClick={start}><Icon name="play" /> Rejouer</button>
              <button className="btn btn-ghost" onClick={() => game?.backToLobby()}>Salle d’attente</button>
            </div>
          </section>
        )}
      </div>
    </main>
  )
}
