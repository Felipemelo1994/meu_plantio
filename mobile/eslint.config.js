// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // seedData.ts: cópia antiga de dados pessoais, fora do git e sem uso (o app agora busca tudo do servidor)
    ignores: ['dist/*', '.expo/*', 'src/lib/local/seedData.ts'],
  },
]);
