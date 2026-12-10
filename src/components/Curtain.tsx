/** Rideau de cinéma plein écran : fermé pendant l'écoute, ouvert à la révélation. */
export function Curtain({ open }: { open: boolean }) {
  return (
    <>
      <div className="valance" aria-hidden="true" />
      <div className={`curtain${open ? ' open' : ''}`} aria-hidden="true">
        <div className="curtain-panel left" />
        <div className="curtain-panel right" />
      </div>
    </>
  )
}
