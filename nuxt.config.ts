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

  modules: ['@nuxt/eslint'],

  css: ['~/assets/css/main.css'],

  hooks: {
    'pages:extend'(pages) {
      if (process.env.NODE_ENV === 'development') return
      const gallery = pages.findIndex((page) => page.path === '/design-gallery')
      if (gallery !== -1) pages.splice(gallery, 1)
    },
  },

  vite: {
    plugins: [tailwindcss()],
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
