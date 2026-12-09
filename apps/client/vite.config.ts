import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { BUDGET_PROBE } from '#e2e/budget/budget.constants.ts'

const phaserDir = dirname(createRequire(import.meta.url).resolve('phaser/package.json'))
const buildId = `${process.env.GITHUB_SHA?.slice(0, 12) ?? 'local'}-${Date.now().toString(36)}`
const budgetProbe = resolve(BUDGET_PROBE.probeFile)

const budgetPlugins: Plugin[] =
  process.env.T3_BUDGET === 'true'
    ? [
        {
          name: 'budget-firestore-probe',
          enforce: 'pre',
          resolveId: (source, importer) =>
            source === 'firebase/firestore' && importer && resolve(importer) !== budgetProbe
              ? budgetProbe
              : null,
        },
      ]
    : []

export default defineConfig({
  plugins: [
    ...budgetPlugins,
    react(),
    tailwindcss(),
    {
      name: 'build-version',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ id: buildId, commit: process.env.GITHUB_SHA ?? null }),
        })
      },
    },
  ],
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(buildId) },
  server: { hmr: process.env.T3_E2E !== 'true' },
  resolve: {
    tsconfigPaths: true,
    alias: { phaser: join(phaserDir, 'dist/phaser-arcade-physics.js') },
  },
  build: {
    assetsInlineLimit: (filePath) => (filePath.endsWith('.svg') ? false : undefined),
  },
  test: {
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/**/*.test.{ts,mjs}'],
          exclude: ['tests/**/*.emulator.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'emulator',
          setupFiles: ['tests/kernel/firebase/emulator.setup.ts'],
          include: ['tests/**/*.emulator.test.ts'],
          testTimeout: 30_000,
          hookTimeout: 30_000,
          fileParallelism: false,
        },
      },
    ],
  },
})
