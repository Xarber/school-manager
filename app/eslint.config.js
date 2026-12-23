// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const globals = require('globals');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    files: ['scripts/**/*.js', 'plugins/*.js', 'tests/**/*.cjs', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // Expo generates the typed route declarations. TypeScript still checks them.
    ignores: ['dist/**', '.expo/**'],
  },
]);
