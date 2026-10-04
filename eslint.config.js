import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'design/**',
      'node_modules/**',
      'supabase/.branches/**',
      'supabase/.temp/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '/server',
                '/server/*',
                '../server',
                '../server/*',
                '../../server',
                '../../server/*',
                '../../../server',
                '../../../server/*',
              ],
              message: 'Browser code cannot import server-only modules.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['api/**/*.ts', 'build/**/*.ts', 'scripts/**/*.ts', 'server/**/*.ts', 'vite.config.ts'],
    languageOptions: {
      globals: globals.node,
    },
  },
)
