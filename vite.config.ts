import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/jgsom-learn/',
  plugins: [react()],
  build: { sourcemap: false, chunkSizeWarningLimit: 900 },
})
