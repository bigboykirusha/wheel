import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  { ignores: ['.tmp/**', 'data/**', 'test-results/**'] },
  {
    ignores: ['docs/**', 'drizzle/**', 'playwright-report/**', '.agents/skills/**'],
    rules: {
      'vue/multi-word-component-names': 'off',
      'vue/html-self-closing': 'off',
    },
  }
)
