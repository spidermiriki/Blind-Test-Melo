import { Link } from 'react-router-dom'
import { Marquee } from '../components/Marquee'

/** Page provisoire pour les écrans pas encore construits. */
export function ComingSoon({ title }: { title: string }) {
  return (
    <main className="stage">
      <Marquee title={title} subtitle="Prochainement" />
      <Link to="/" className="btn btn-ghost">Retour à l'accueil</Link>
    </main>
  )
}
