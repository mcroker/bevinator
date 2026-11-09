// ESLint (flat config) with typescript-eslint. Correctness rules only:
// no formatting or style rules, as the code is compact on purpose and
// `tsc --noEmit` (strict) already checks the types.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  {ignores: ['dist/', 'dist-ext/', 'coverage/', 'playwright-report/', 'test-results/', 'streamdock/com.twrfc.livetag.sdPlugin/', 'node_modules/']},
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {globals: {...globals.browser, chrome: 'readonly'}},
  },
  {
    files: ['src/**/*.tsx'],
    plugins: {'react-hooks': reactHooks},
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ['streamdock/**', 'test/**', 'e2e/**', 'src/sports/*/test/**', '*.config.{js,ts}', '*.mjs'],
    languageOptions: {globals: {...globals.node, ...globals.browser}},
  },
  {
    rules: {
      // A failure that can't matter is swallowed on purpose (storage, cleanup).
      'no-empty': ['error', {allowEmptyCatch: true}],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unused-vars': ['error', {argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true}],
    },
  },
);
