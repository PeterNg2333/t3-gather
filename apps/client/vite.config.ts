import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Phaser's `exports` field blocks deep imports, so resolve the package folder
// and point at the Arcade-physics build (no Matter.js). See plan decision D17.
const phaserDir = dirname(createRequire(import.meta.url).resolve('phaser/package.json'))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // Reads `paths` from tsconfig.json, so `@/…` resolves to `src/…`.
    tsconfigPaths: true,
    alias: { phaser: join(phaserDir, 'dist/phaser-arcade-physics.js') },
  },
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    environment: 'node',
  },
})
