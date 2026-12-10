import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ComingSoon } from './pages/ComingSoon'
import { Home } from './pages/Home'

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/host" element={<ComingSoon title="Écran de la salle" />} />
        <Route path="/join/:code" element={<ComingSoon title="Rejoindre" />} />
        <Route path="/admin" element={<ComingSoon title="Espace admin" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
