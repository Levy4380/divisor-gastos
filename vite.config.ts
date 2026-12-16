import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Build en un solo HTML (JS y CSS inline) para poder publicarlo como página.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
})
