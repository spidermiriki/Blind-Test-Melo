/** Enseigne lumineuse de cinéma, avec ses ampoules. */
export function Marquee({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="marquee">
      <h1 className="marquee-title">{title}</h1>
      {subtitle && <p className="marquee-sub">{subtitle}</p>}
    </div>
  )
}
