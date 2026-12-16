import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Modos:
// - development: front + API local (proxy /api y /up a localhost:8787).
// - production: front estático que habla con la API en VITE_API_URL.
// - pagina: un solo HTML sin backend (datos en localStorage), para publicar como página privada de Claude.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'pagina' ? [react(), viteSingleFile()] : [react()],
  build: { outDir: mode === 'pagina' ? 'dist-pagina' : 'dist' },
  server: {
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
}))
