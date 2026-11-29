import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  resolve: {
    alias: {
      '@core': fileURLToPath(new URL('./src/core', import.meta.url)),
      '@games': fileURLToPath(new URL('./src/games', import.meta.url)),
    },
  },
  server: {
    proxy: { '/api': process.env.GATHER_API_URL ?? 'http://127.0.0.1:8787' },
  },
})
