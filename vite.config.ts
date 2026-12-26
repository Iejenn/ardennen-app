import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages serveert de site op https://iejenn.github.io/ardennen-app/,
// dus alle paden moeten met /ardennen-app/ beginnen (lokaal blijft het /).
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/ardennen-app/' : '/',
  plugins: [react()],
}))
