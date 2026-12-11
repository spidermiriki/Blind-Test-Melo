import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { countByCategory } from '../../lib/clips'
import { ALL_CATEGORIES, CATEGORIES, type Category } from '../../lib/types'

/** Accueil de l'admin : une carte par catégorie, avec son nombre d'extraits. */
export function CategoriesPage() {
  const [counts, setCounts] = useState<Partial<Record<Category, number>> | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    countByCategory().then(setCounts).catch((e: Error) => setError(e.message))
  }, [])

  const total = Object.values(counts ?? {}).reduce((sum, n) => sum + n, 0)

  return (
    <div className="admin-page stack">
      <h1 className="admin-title">Catégories <span className="count">{counts ? `${total} extrait${total > 1 ? 's' : ''} au total` : '…'}</span></h1>
      {error && <p className="notice">{error}</p>}
      <ul className="category-grid">
        {ALL_CATEGORIES.map((category) => {
          const count = counts?.[category] ?? 0
          return (
            <li key={category}>
              <Link to={`/admin/categorie/${category}`} className="ticket category-card">
                <strong>{CATEGORIES[category]}</strong>
                <span>{counts ? `${count} extrait${count > 1 ? 's' : ''}` : '…'}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
