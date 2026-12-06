// Layer boundaries for apps/client/src (ARCHITECTURE.md §4, Milestone 1 plan Step 3).
// Run with `pnpm lint:deps`. Paths are relative to apps/client.

/** Matches an installed package, wherever pnpm put it. */
const pkg = (...names) => `node_modules/(${names.join('|')})/`

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    // --- Layers -----------------------------------------------------------
    {
      name: 'shared-is-the-bottom',
      comment: 'shared/ may import only shared/ (shared/components/ adds React UI).',
      severity: 'error',
      from: { path: '^src/shared/(?!components/)' },
      to: { path: '^src/(kernel|engine|ui|plugins|shared/components)/' },
    },
    {
      name: 'shared-components-no-layers',
      severity: 'error',
      from: { path: '^src/shared/components/' },
      to: { path: '^src/(kernel|engine|ui|plugins)/' },
    },
    {
      name: 'kernel-below-ui-and-plugins',
      severity: 'error',
      from: { path: '^src/kernel/' },
      to: { path: '^src/(engine|ui|plugins|shared/components)/' },
    },
    {
      name: 'kernel-no-firebase-adapter',
      comment: 'The pure kernel never touches Firebase; main.tsx wires kernel/firebase/ in.',
      severity: 'error',
      from: { path: '^src/kernel/(?!firebase/)' },
      to: { path: '^src/kernel/firebase/' },
    },
    {
      name: 'engine-is-standalone',
      severity: 'error',
      from: { path: '^src/engine/' },
      to: { path: '^src/(kernel|ui|plugins|shared/components)/' },
    },
    {
      name: 'ui-no-engine-or-plugins',
      severity: 'error',
      from: { path: '^src/ui/' },
      to: { path: '^src/(engine|plugins)/' },
    },
    {
      name: 'only-kernel-sdk-is-public',
      comment: 'ui/ and plugins/ may import only kernel/sdk.ts from kernel/.',
      severity: 'error',
      from: { path: '^src/(ui|plugins)/' },
      to: { path: '^src/kernel/', pathNot: '^src/kernel/sdk[.]ts$' },
    },
    {
      name: 'plugins-no-ui',
      severity: 'error',
      from: { path: '^src/plugins/' },
      to: { path: '^src/ui/' },
    },
    {
      name: 'no-sibling-plugins',
      comment: 'Plugins talk through the kernel event bus, never by importing each other.',
      severity: 'error',
      from: { path: '^src/plugins/(games/[^/]+|skins/[^/]+|[^/]+)/' },
      to: { path: '^src/plugins/', pathNot: '^src/plugins/$1/' },
    },
    {
      name: 'only-engine-kit-is-public',
      comment: 'Plugins other than the lobby may import only engine/kit.ts (D14).',
      severity: 'error',
      from: { path: '^src/plugins/(?!lobby/)' },
      to: { path: '^src/engine/', pathNot: '^src/engine/kit[.]ts$' },
    },
    {
      name: 'skins-are-data-only',
      comment: 'Skins ship data and resource files only: no engine, no packages (D12).',
      severity: 'error',
      from: { path: '^src/plugins/skins/' },
      to: { path: ['^src/engine/', '^src/shared/components/', 'node_modules/'] },
    },
    {
      name: 'nothing-imports-main',
      severity: 'error',
      from: {},
      to: { path: '^src/main[.]tsx$' },
    },

    // --- Libraries per layer (D20) -----------------------------------------
    {
      name: 'firebase-only-in-adapter',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/(kernel/firebase/|main[.]tsx$)' },
      to: { path: pkg('firebase', '@firebase/[^/]+') },
    },
    {
      name: 'phaser-only-in-canvas-code',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/(engine/|plugins/lobby/|plugins/games/|main[.]tsx$)' },
      to: { path: pkg('phaser') },
    },
    {
      name: 'react-types-only-in-core',
      comment:
        'shared/ and kernel/ may use React types (`import type`) but not React at runtime (D1).',
      severity: 'error',
      from: { path: '^src/(shared/(?!components/)|kernel/)' },
      to: { path: pkg('react', 'react-dom'), dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'engine-no-react-or-state',
      severity: 'error',
      from: { path: '^src/engine/' },
      to: { path: pkg('react', 'react-dom', 'zustand', 'immer', 'zod', 'clsx', 'lucide-react') },
    },
    {
      name: 'react-dom-only-in-ui',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/(ui/|main[.]tsx$)' },
      to: { path: pkg('react-dom') },
    },
    {
      name: 'kernel-vanilla-zustand',
      comment: 'kernel/ uses zustand/vanilla (and its immer middleware), not the React bindings.',
      severity: 'error',
      from: { path: '^src/kernel/' },
      to: { path: 'node_modules/zustand/(?!vanilla[.]js$|middleware/immer[.]js$)' },
    },
    {
      name: 'shared-no-state',
      severity: 'error',
      from: { path: '^src/shared/' },
      to: { path: pkg('zustand', 'immer') },
    },
    {
      name: 'core-uses-zod-mini',
      comment: 'shared/ and kernel/ end up in the entry chunk, so they use zod/mini.',
      severity: 'error',
      from: { path: '^src/(shared|kernel)/' },
      to: { path: 'node_modules/zod/(?!mini/)' },
    },
    {
      name: 'ui-libraries-only-in-react-code',
      severity: 'error',
      from: { path: '^src/(shared/(?!components/)|kernel/|engine/)' },
      to: { path: pkg('clsx', 'lucide-react') },
    },
    {
      name: 'vitest-only-in-tests',
      severity: 'error',
      from: { path: '^src/', pathNot: '[.]test[.]tsx?$' },
      to: { path: pkg('vitest') },
    },
    {
      name: 'core-known-packages-only',
      comment:
        'shared/, kernel/, engine/, and ui/ use only the libraries in the plan. ' +
        'A plugin-only library gets its own rule restricting it to that plugin (D19).',
      severity: 'error',
      from: { path: '^src/(shared|kernel|engine|ui)/' },
      to: {
        path: 'node_modules/',
        pathNot: pkg(
          'react',
          'react-dom',
          'zustand',
          'immer',
          'zod',
          'clsx',
          'lucide-react',
          'phaser',
          'firebase',
          '@firebase/[^/]+',
          'vitest',
        ),
      },
    },

    // --- Hygiene -------------------------------------------------------------
    {
      name: 'not-to-unresolvable',
      comment: 'A typo, a missing package, or an unmapped alias.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'not-to-undeclared-package',
      comment: 'Every package must be listed in apps/client/package.json.',
      severity: 'error',
      from: {},
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
    {
      name: 'no-circular',
      severity: 'warn',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    exclude: { path: '[.]d[.]ts$' },
  },
}
