import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ['react', 'react-dom'] },
  optimizeDeps: { force: true },
  // Локально API поднимается отдельно: npm run dev:api (порт 3001).
  server: {
    proxy: {
      '/api': `http://localhost:${process.env.API_PORT ?? 3001}`,
      '/landing': `http://localhost:${process.env.API_PORT ?? 3001}`,
    },
  },
})
