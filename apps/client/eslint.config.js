import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import noComments from 'eslint-plugin-no-comments'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores(['dist', 'test-results', 'playwright-report']),
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: { globals: globals.browser },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['src/plugins/games/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-properties': [
        'warn',
        {
          object: 'runtime',
          property: 'data',
          message:
            'runtime.data is deprecated. Declare sync.room in defineGame() and use runtime.room (docs/sync-architecture.md).',
        },
      ],
    },
  },
  {
    files: ['src/plugins/games/qq-farm/**/*.{ts,tsx}'],
    rules: {
      'no-nested-ternary': 'error',
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react',
              importNames: ['useEffect', 'useLayoutEffect'],
              message:
                'Do not use useEffect/useLayoutEffect in qq-farm. Use zustand/vanilla + useSyncExternalStore or React 19 ref cleanup callbacks.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['*.config.{js,ts}', 'e2e/**/*.ts', 'scripts/**/*.mjs', 'tests/**/*.mjs'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.{js,cjs,mjs,ts,tsx}'],
    plugins: { 'no-comments': noComments },
    rules: {
      'no-comments/disallowComments': ['error', { allow: ['eslint', '@bypass'] }],
    },
  },
  prettier,
])
