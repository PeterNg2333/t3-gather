import js from '@eslint/js'
import noComments from 'eslint-plugin-no-comments'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'

export default defineConfig([
  globalIgnores(['.generated']),
  {
    files: ['**/*.{js,mjs}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
    plugins: { 'no-comments': noComments },
    rules: {
      'no-comments/disallowComments': ['error', { allow: ['eslint', '@bypass'] }],
    },
  },
])
