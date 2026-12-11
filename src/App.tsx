import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AdminShell } from './pages/admin/AdminShell'
import { CategoriesPage } from './pages/admin/CategoriesPage'
import { CategoryEditor } from './pages/admin/CategoryEditor'
import { Home } from './pages/Home'
import { HostPage } from './pages/host/HostPage'
import { PlayerPage } from './pages/play/PlayerPage'

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/host" element={<HostPage />} />
        <Route path="/join/:code" element={<PlayerPage />} />
        <Route path="/admin" element={<AdminShell><CategoriesPage /></AdminShell>} />
        <Route path="/admin/categorie/:category" element={<AdminShell><CategoryEditor /></AdminShell>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
