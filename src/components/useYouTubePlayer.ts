import { useEffect, useRef, useState, type RefObject } from 'react'
import { loadYouTubeApi, type YTPlayer } from '../lib/youtubeApi'

const TIME_POLL_MS = 100

const DEFAULT_PLAYER_VARS = { rel: 0, playsinline: 1, modestbranding: 1 }

/** Crée un lecteur YouTube dans `container` et suit sa position de lecture. */
export function useYouTubePlayer(
  container: RefObject<HTMLDivElement>,
  playerVars: Record<string, number | string> = DEFAULT_PLAYER_VARS,
) {
  const playerRef = useRef<YTPlayer | null>(null)
  const [ready, setReady] = useState(false)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    let player: YTPlayer | null = null

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !container.current) return
        // L'API remplace l'élément qu'on lui donne : on lui fournit un élément à elle.
        const mount = document.createElement('div')
        container.current.appendChild(mount)
        player = new YT.Player(mount, {
          width: '100%',
          height: '100%',
          playerVars,
          events: {
            onReady: () => {
              if (cancelled) return
              playerRef.current = player
              setReady(true)
            },
            onStateChange: (event) => setPlaying(event.data === YT.PlayerState.PLAYING),
          },
        })
      })
      .catch((e: Error) => setError(e.message))

    const timer = setInterval(() => {
      const current = playerRef.current?.getCurrentTime()
      if (current !== undefined) setTime(current)
    }, TIME_POLL_MS)

    return () => {
      cancelled = true
      clearInterval(timer)
      player?.destroy()
      playerRef.current = null
      setReady(false)
    }
  }, [container, playerVars])

  return { player: playerRef, ready, time, playing, error }
}
