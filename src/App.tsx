import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AdminShell } from './pages/admin/AdminShell'
import { PackEditor } from './pages/admin/PackEditor'
import { PacksPage } from './pages/admin/PacksPage'
import { ComingSoon } from './pages/ComingSoon'
import { Home } from './pages/Home'

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/host" element={<ComingSoon title="Écran de la salle" />} />
        <Route path="/join/:code" element={<ComingSoon title="Rejoindre" />} />
        <Route path="/admin" element={<AdminShell><PacksPage /></AdminShell>} />
        <Route path="/admin/packs/:packId" element={<AdminShell><PackEditor /></AdminShell>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
