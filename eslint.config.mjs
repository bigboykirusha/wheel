import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  { ignores: ['.github/modernize/.runtime/**'] },
  {
    ignores: [
      'docs/**',
      'drizzle/**',
      'data/**',
      'playwright-report/**',
      'test-results/**',
      '.agents/skills/**',
    ],
    rules: {
      'vue/multi-word-component-names': 'off',
      'vue/html-self-closing': 'off',
    },
  }
)
