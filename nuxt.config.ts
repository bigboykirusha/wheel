import tailwindcss from '@tailwindcss/vite'

const publicOriginDefault =
  process.env.NUXT_PUBLIC_APP_ORIGIN ||
  process.env.PUBLIC_APP_ORIGIN ||
  process.env.APP_ORIGIN ||
  'http://localhost:3000'

const adminOriginDefault =
  process.env.NUXT_PUBLIC_ADMIN_ORIGIN ||
  process.env.ADMIN_APP_ORIGIN ||
  process.env.BETTER_AUTH_URL ||
  process.env.APP_ORIGIN ||
  'http://localhost:3000'

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },

  experimental: { externalVue: false },

  modules: ['@nuxt/eslint'],

  css: ['~/assets/css/main.css'],

  hooks: {
    // Nuxt supplies the legacy flag for both bundles. Vite 8 reads dev.sourcemap.css.
    'vite:extendConfig'(config) {
      if (config.css?.devSourcemap === undefined) return
      const css = config.css.devSourcemap
      delete config.css.devSourcemap
      const sourcemap = config.dev?.sourcemap
      if (typeof sourcemap !== 'boolean') {
        Object.assign(config, { dev: { ...config.dev, sourcemap: { css, ...sourcemap } } })
      }
    },
    'pages:extend'(pages) {
      if (process.env.NODE_ENV === 'development') return
      // Local tools: the component gallery and the Tilda mock-up page. In production the
      // mock-up would frame the live campaign (real spins, real analytics events).
      const devOnly = new Set(['/design-gallery', '/admin/tilda-playground'])
      for (let i = pages.length - 1; i >= 0; i--) {
        if (devOnly.has(pages[i]!.path)) pages.splice(i, 1)
      }
    },
  },

  vite: {
    plugins: [tailwindcss()],
    // All components using inject() must share the bundled Vue SSR runtime.
    ssr: {
      noExternal: [
        '@lucide/vue',
        'reka-ui',
        '@floating-ui/vue',
        '@tanstack/vue-virtual',
        /^@vueuse\//,
      ],
    },
    optimizeDeps: {
      include: ['altcha-lib/v1'],
    },
  },

  nitro: {
    preset: 'node-server',
    externals: {
      external: ['better-sqlite3', 'sharp'],
    },
  },

  runtimeConfig: {
    databasePath: process.env.DATABASE_PATH || './data/wheel.db',
    uploadsDir: process.env.UPLOADS_DIR || './data/uploads',
    appOrigin: publicOriginDefault,
    publicAppOrigin: publicOriginDefault,
    adminAppOrigin: adminOriginDefault,
    betterAuthSecret: process.env.BETTER_AUTH_SECRET || '',
    public: {
      appOrigin: publicOriginDefault,
      publicAppOrigin: publicOriginDefault,
      adminAppOrigin: adminOriginDefault,
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: 'ru' },
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'theme-color', content: '#FAF8F4' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
      ],
    },
  },

  typescript: {
    strict: true,
    typeCheck: false,
  },

  eslint: {
    config: {
      stylistic: false,
    },
  },
})
