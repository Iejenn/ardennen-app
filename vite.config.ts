import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Paden zonder vast beginstuk: zo werkt dezelfde build op github.io/ardennen-app/ én op een eigen domein.
// Waar de app staat, bepaalt het script bovenin index.html.
export default defineConfig({
  base: './',
  plugins: [react()],
})
