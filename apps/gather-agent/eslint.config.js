import js from '@eslint/js'
import noComments from 'eslint-plugin-no-comments'
import { defineConfig } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  {
    files: ['**/*.{js,ts}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { globals: globals.node },
    plugins: { 'no-comments': noComments },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      'no-comments/disallowComments': ['error', { allow: ['eslint', '@bypass'] }],
    },
  },
])
