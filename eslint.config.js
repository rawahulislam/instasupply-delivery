// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'supabase/functions/**'],
  },
  {
    rules: {
      // Screens call async loaders from effects; state is set after the network
      // call resolves, not synchronously, so this heuristic does not apply.
      'react-hooks/set-state-in-effect': 'off',
      // False positive on expo-notifications enums; TypeScript checks these imports.
      'import/namespace': 'off',
    },
  },
]);
