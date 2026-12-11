import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CinemaCurtain } from '../components/CinemaCurtain'
import { DonateLink } from '../components/DonateLink'
import { FilmGrain } from '../components/FilmGrain'
import { Icon } from '../components/Icon'
import { Marquee } from '../components/Marquee'
import { ROOM_CODE_LENGTH } from '../lib/room'

export function Home() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [curtainOpen, setCurtainOpen] = useState(false)

  // Le rideau s'ouvre juste après l'arrivée sur la page.
  useEffect(() => {
    const timer = setTimeout(() => setCurtainOpen(true), 400)
    return () => clearTimeout(timer)
  }, [])

  function join(event: FormEvent) {
    event.preventDefault()
    if (code.length === ROOM_CODE_LENGTH) navigate(`/join/${code}`)
  }

  return (
    <main className="stage">
      <FilmGrain />
      <CinemaCurtain open={curtainOpen} />

      <Marquee title="Blind Test Melo" subtitle="Ce soir à l'affiche" />

      <section className="panel stack">
        <h2>Prêts pour la séance ?</h2>
        <p className="muted">Animés, clips, Disney, répliques de films : devinez avant tout le monde.</p>

        <Link to="/host" className="btn btn-gold btn-block">
          <Icon name="play" /> Lancer une partie
        </Link>

        <div className="divider">ou</div>

        <form className="stack" onSubmit={join}>
          <label className="muted" htmlFor="room-code">Code de la salle</label>
          <input
            id="room-code"
            className="input input-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH))}
            placeholder="ABCD"
            autoComplete="off"
            inputMode="text"
          />
          <button className="btn btn-velvet btn-block" type="submit" disabled={code.length !== ROOM_CODE_LENGTH}>
            <Icon name="join" /> Rejoindre
          </button>
        </form>
      </section>

      <DonateLink />
      <Link to="/admin" className="footer-link">Espace admin</Link>
    </main>
  )
}
