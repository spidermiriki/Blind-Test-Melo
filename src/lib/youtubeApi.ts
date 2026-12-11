/* Chargement de l'API IFrame de YouTube, une seule fois pour toute l'application. */

export interface YTPlayer {
  cueVideoById(options: { videoId: string; startSeconds?: number }): void
  loadVideoById(options: { videoId: string; startSeconds?: number }): void
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  setVolume(volume: number): void
  destroy(): void
}

interface YTNamespace {
  Player: new (element: HTMLElement, options: {
    width?: string | number
    height?: string | number
    videoId?: string
    playerVars?: Record<string, number | string>
    events?: { onReady?: () => void; onStateChange?: (event: { data: number }) => void }
  }) => YTPlayer
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number; BUFFERING: number }
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let loading: Promise<YTNamespace> | null = null

export function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = () => resolve(window.YT!)
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.onerror = () => {
        loading = null
        reject(new Error('Impossible de charger le lecteur YouTube.'))
      }
      document.head.appendChild(script)
    })
  }
  return loading
}
