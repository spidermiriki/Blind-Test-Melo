import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AdminShell } from './pages/admin/AdminShell'
import { PackEditor } from './pages/admin/PackEditor'
import { PacksPage } from './pages/admin/PacksPage'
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
        <Route path="/admin" element={<AdminShell><PacksPage /></AdminShell>} />
        <Route path="/admin/packs/:packId" element={<AdminShell><PackEditor /></AdminShell>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
