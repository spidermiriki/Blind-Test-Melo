import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * En local, Vite n'exécute pas les fonctions Vercel du dossier api/ :
 * ce petit relais les appelle directement, pour que la recherche YouTube marche aussi avec `npm run dev`.
 */
function localApi(): Plugin {
  return {
    name: 'local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const route = req.url?.match(/^\/api\/([a-z-]+)(?:\?|$)/)?.[1]
        if (!route) return next()
        const { GET } = await server.ssrLoadModule(`/api/${route}.ts`)
        const headers = new Headers()
        for (const [name, value] of Object.entries(req.headers)) if (typeof value === 'string') headers.set(name, value)
        const response: Response = await GET(new Request(`http://localhost${req.originalUrl}`, { headers }))
        res.statusCode = response.status
        res.setHeader('content-type', response.headers.get('content-type') ?? 'application/json')
        res.end(await response.text())
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // La fonction serveur lit ses clés dans process.env (comme sur Vercel).
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''))
  return { plugins: [react(), localApi()] }
})
