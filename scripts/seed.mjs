// Synthetic development seed. Never runs in production (use `pnpm db:provision-admin` there).
//
//   pnpm db:seed             staff accounts + campaigns, only into an empty campaign table
//   pnpm db:seed -- --reset  wipes campaigns, leads, certificates, events, audit and staff
//                            sessions first (staff accounts stay), then seeds again
//
// NODE_ENV=test (the E2E server) gets the base set only: the active BELLARTI campaign the E2E
// suite drives and one draft. Everything else gets one campaign per preset and lifecycle state.
// Patient activity is not written here: `pnpm db:demo` creates it through the real API.
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { hashPassword } from 'better-auth/crypto'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const dbPath = process.env.DATABASE_PATH || './data/wheel.db'
const migrationsFolder = resolve(process.cwd(), 'drizzle')
const reset = process.argv.includes('--reset') || process.env.SEED_RESET === '1'
const withDemoCampaigns = process.env.NODE_ENV !== 'test'

if (process.env.NODE_ENV === 'production') {
  console.error(
    'ERROR: Refusing to run synthetic dev seed in NODE_ENV=production. Use `pnpm db:provision-admin` instead.'
  )
  process.exit(1)
}

if (dbPath !== ':memory:') {
  mkdirSync(dirname(resolve(dbPath)), { recursive: true })
}

const DAY = 24 * 3600 * 1000

/** Mirrors `wedgePalette` of CURATED_PRESETS in shared/constants/presets.ts. */
const PRESET_PALETTES = {
  'brandbook-olive': ['#FFFFFF', '#E9E2D2', '#D2C6A8'],
  'warm-travertine': ['#FAF7F2', '#7B6F4B', '#DDD3BA'],
  'mineral-fig': ['#EDE5D6', '#6E5E45', '#B59D65'],
  'botanical-sage': ['#FFFFFF', '#4E5D4B', '#E5E1D5'],
  'warm-terracotta': ['#FAF7F2', '#84513E', '#DFD5C0'],
}

/** Mirrors `rimStyle` and `accentColor` of CURATED_PRESETS. */
const PRESET_LOOK = {
  'brandbook-olive': { rimStyle: 'architectural', accentColor: '#5A5037' },
  'warm-travertine': { rimStyle: 'sculpted', accentColor: '#5E5438' },
  'mineral-fig': { rimStyle: 'medallion', accentColor: '#5A5037' },
  'botanical-sage': { rimStyle: 'architectural', accentColor: '#435240' },
  'warm-terracotta': { rimStyle: 'sculpted', accentColor: '#7A4735' },
}

const sqlite = new Database(dbPath)
try {
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('synchronous = NORMAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.pragma('busy_timeout = 5000')
  sqlite.pragma('temp_store = MEMORY')

  const db = drizzle(sqlite)
  migrate(db, { migrationsFolder })

  const AUDIT_TRIGGERS = `
    CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
    BEFORE UPDATE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'audit_logs is append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
    BEFORE DELETE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'audit_logs is append-only');
    END;
  `

  // A reset is the one place the append-only audit log may be emptied: a synthetic database
  // rebuilt from scratch. The triggers come back before anything else runs.
  if (reset) {
    sqlite.transaction(() => {
      sqlite.exec(`
        DROP TRIGGER IF EXISTS trg_audit_logs_no_update;
        DROP TRIGGER IF EXISTS trg_audit_logs_no_delete;
        DELETE FROM telegram_deliveries;
        DELETE FROM campaign_events;
        DELETE FROM entitlements;
        DELETE FROM leads;
        DELETE FROM campaign_sectors;
        DELETE FROM campaigns;
        DELETE FROM audit_logs;
        DELETE FROM session;
      `)
      sqlite.exec(AUDIT_TRIGGERS)
    })()
    console.log(`Reset demo data in ${dbPath} (staff accounts kept, staff signed out)`)
  }

  sqlite.exec(AUDIT_TRIGGERS)

  const now = Date.now()
  const defaultSqns = 'https://app3.sqns.ru/booking/booking?orgid=15452'

  // 1. Clinic settings singleton
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO clinic_settings
         (id, telegram_enabled, telegram_chat_ids_json, telegram_include_pii, telegram_include_utm, yandex_metrica_id, vk_pixel_id, default_sqns_booking_url, clinic_ip_allowlist, data_retention_days, updated_at_ms)
       VALUES (1, 1, '[]', 0, 0, '94949330', '3386239', ?, '', 365, ?)`
    )
    .run(defaultSqns, now)

  // 2. Staff accounts (idempotent)
  async function ensureStaff({ email, name, role, password }) {
    const existing = sqlite.prepare('SELECT id FROM user WHERE email = ?').get(email)
    if (existing) return existing.id

    const userId = randomUUID()
    const passwordHash = await hashPassword(password)
    sqlite
      .prepare(
        `INSERT INTO user (id, name, email, email_verified, role, is_active, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, 1, ?, ?)`
      )
      .run(userId, name, email, role, now, now)

    sqlite
      .prepare(
        `INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
         VALUES (?, ?, 'credential', ?, ?, ?, ?)`
      )
      .run(randomUUID(), userId, userId, passwordHash, now, now)

    return userId
  }

  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@reme-clinic.ru'
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'RemeAdmin!2026#'
  const receptionEmail = process.env.SEED_RECEPTION_EMAIL || 'reception@reme-clinic.ru'
  const receptionPassword = process.env.SEED_RECEPTION_PASSWORD || 'RemeReception!2026#'

  const adminId = await ensureStaff({
    email: adminEmail,
    name: 'Анна Соколова',
    role: 'admin_marketer',
    password: adminPassword,
  })

  await ensureStaff({
    email: receptionEmail,
    name: 'Екатерина Петрова',
    role: 'reception',
    password: receptionPassword,
  })

  // 3. Shared campaign building blocks
  const baseAppearance = {
    subtitle: '',
    ctaLabel: 'Крутить колесо',
    showLogo: true,
    backgroundImagePath: null,
    logoImagePath: null,
    metaTitle: 'Колесо подарков Re’Me Clinic',
    metaDescription:
      'Подарочный сертификат на процедуры клиники эстетической медицины Re’Me Clinic.',
  }

  const form = {
    fields: [
      {
        id: 'fld-phone',
        key: 'phone',
        label: 'Номер телефона',
        type: 'tel',
        enabled: true,
        required: true,
        locked: true,
      },
      {
        id: 'fld-name',
        key: 'name',
        label: 'Ваше имя',
        type: 'text',
        enabled: true,
        required: true,
      },
      {
        id: 'fld-messenger',
        key: 'messenger',
        label: 'Telegram или MAX',
        type: 'text',
        enabled: true,
        required: false,
      },
      {
        id: 'fld-email',
        key: 'email',
        label: 'Электронная почта',
        type: 'email',
        enabled: false,
        required: false,
      },
      {
        id: 'fld-visit',
        key: 'visit_type',
        label: 'Уже были в Re’Me?',
        type: 'select',
        options: ['Первичный визит', 'Постоянный пациент'],
        enabled: false,
        required: false,
      },
    ],
  }

  const legal = {
    pdnConsentUrl: 'https://reme-clinic.ru/personal-data-consent',
    privacyPolicyUrl: 'https://reme-clinic.ru/privacy-policy',
    advertisingConsentUrl: 'https://reme-clinic.ru/advertising-consent',
    rulesUrl: '',
    medicalDisclaimerText: 'Имеются противопоказания. Необходима консультация специалиста.',
    organizerLegalLine:
      'ООО «РАЗВИТИЕ» · ИНН 7728309333 · Лицензия на осуществление медицинской деятельности № Л041-01137-77/00654513 · Москва, пр-д Берёзовой Рощи, д. 10 (м. ЦСКА), ежедневно 10:00–21:00.',
    minAge: 18,
    singleUse: true,
    nonStackable: true,
    stackableWithLoyalty: false,
    transferability: 'PHONE_BOUND',
    patientEligibility: 'ALL',
    rulesSummaryText: '',
  }

  const baseResult = {
    resultHeadline: 'Подарочный сертификат',
    resultDescription: 'Покажите промокод администратору при визите в клинику.',
    sqnsBookingUrl: defaultSqns,
    showResultQr: true,
    showSaveCertificate: true,
    customEndedHeadline: '',
    customEndedDescription: '',
  }

  const insCampaign = sqlite.prepare(
    `INSERT INTO campaigns
       (id, slug, name, status, is_archived, is_guaranteed_prize, starts_at_ms, ends_at_ms, show_countdown, exhausted_sector_mode, exhausted_alerted, cooldown_mode, cooldown_days, validity_mode, validity_fixed_date, validity_relative_days, redemption_hard_cutoff_date, theme_preset, appearance_config_json, form_config_json, legal_config_json, result_config_json, published_at_ms, created_by_user_id, created_at_ms, updated_at_ms)
     VALUES (@id, @slug, @name, @status, 0, 1, @startsAtMs, @endsAtMs, 1, 'MARK_DEPLETED', 0, @cooldownMode, @cooldownDays, 'RELATIVE_DAYS', NULL, @validityDays, @hardCutoff, @preset, @appearance, @form, @legal, @result, @publishedAtMs, @adminId, @createdAtMs, @createdAtMs)`
  )

  const insSector = sqlite.prepare(
    `INSERT INTO campaign_sectors
       (id, campaign_id, display_order, status, short_label, full_title, color_hex, prize_type, prize_payload_json, offer_rules_json, weight, stock_cap, issued_count, code_mode, code_prefix, static_code, low_stock_threshold, created_at_ms, updated_at_ms)
     VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'REME-', ?, ?, ?, ?)`
  )

  /** One campaign and its prizes; wedge colours always come from the preset's own palette. */
  function seedCampaign({
    id,
    slug,
    name,
    status,
    preset,
    appearance,
    result = {},
    startsAtMs = null,
    endsAtMs = null,
    publishedAtMs = null,
    createdAtMs = now,
    cooldownMode = 'INDEPENDENT',
    cooldownDays = null,
    validityDays = 21,
    hardCutoff = null,
    sectors,
  }) {
    insCampaign.run({
      id,
      slug,
      name,
      status,
      startsAtMs,
      endsAtMs,
      cooldownMode,
      cooldownDays,
      validityDays,
      hardCutoff,
      preset,
      appearance: JSON.stringify({ ...baseAppearance, ...PRESET_LOOK[preset], ...appearance }),
      form: JSON.stringify(form),
      legal: JSON.stringify(legal),
      result: JSON.stringify({ ...baseResult, ...result }),
      publishedAtMs,
      adminId,
      createdAtMs,
    })
    const palette = PRESET_PALETTES[preset]
    sectors.forEach((s, idx) => {
      insSector.run(
        s.id ?? `${id}-${idx}`,
        id,
        idx,
        s.shortLabel,
        s.fullTitle,
        palette[idx % palette.length],
        s.prizeType,
        JSON.stringify(s.payload),
        JSON.stringify(s.rules),
        s.weight,
        s.stockCap,
        s.staticCode ? 'STATIC' : 'AUTO_GENERATED',
        s.staticCode ?? null,
        s.lowStockThreshold,
        createdAtMs,
        createdAtMs
      )
    })
  }

  const rules = (eligibleServicesText, minCheckRub = null) => ({
    eligibleServicesText,
    minCheckRub,
    stackableWithOtherPromos: false,
    stackableWithLoyaltyBonuses: false,
  })

  const fixed = (amountRub, shortSublabel, serviceLine) => ({
    // A plain space between thousands, as staff type it; display typography adds the no-break.
    shortLabel: `${String(amountRub).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ₽`,
    prizeType: 'FIXED_DISCOUNT',
    payload: { amountRub, shortSublabel, serviceLine },
  })
  const percent = (value, shortSublabel, serviceLine) => ({
    shortLabel: `−${value}%`,
    prizeType: 'PERCENT_DISCOUNT',
    payload: { percent: value, shortSublabel, serviceLine },
  })
  const gift = (shortLabel, giftName, shortSublabel, serviceLine) => ({
    shortLabel,
    prizeType: 'FREE_SERVICE_OR_GIFT',
    payload: { giftName, shortSublabel, serviceLine },
  })

  const campaignCount = sqlite.prepare('SELECT COUNT(*) AS cnt FROM campaigns').get().cnt
  if (campaignCount === 0) {
    // 4. The active BELLARTI campaign: the E2E suite drives it, so its ids, slug, prizes, weights
    //    and stock stay fixed. Published last, so the home page leads to it.
    const bellartiId = 'cmp-bellarti-winter'
    seedCampaign({
      id: bellartiId,
      slug: 'bellarti-winter',
      name: 'BELLARTI «Белая коза» — зимняя акция',
      status: 'ACTIVE',
      preset: 'brandbook-olive',
      appearance: { headline: 'Подарки к вашему визиту' },
      result: { sqnsBookingUrl: `${defaultSqns}#/combo/bellarti` },
      startsAtMs: now - DAY,
      endsAtMs: now + 90 * DAY,
      publishedAtMs: now,
      hardCutoff: '2027-04-30',
      sectors: [
        {
          id: 'sec-6000',
          ...fixed(6000, 'BELLARTI', 'на процедуру BELLARTI «Белая коза»'),
          fullTitle: 'Сертификат 6 000 ₽ на процедуру BELLARTI «Белая коза»',
          rules: rules('BELLARTI «Белая коза»', 18000),
          weight: 8,
          stockCap: 10,
          lowStockThreshold: 3,
        },
        {
          id: 'sec-4000',
          ...fixed(4000, 'BELLARTI', 'на процедуру BELLARTI «Белая коза»'),
          fullTitle: 'Сертификат 4 000 ₽ на процедуру BELLARTI «Белая коза»',
          rules: rules('BELLARTI «Белая коза»', 12000),
          weight: 14,
          stockCap: 25,
          lowStockThreshold: 5,
        },
        {
          id: 'sec-massage',
          ...gift(
            'Массаж',
            'Массаж лица 45 мин',
            '45 минут',
            '45 минут авторского массажа лица, шеи и декольте в подарок'
          ),
          fullTitle: '45 минут авторского массажа лица, шеи и декольте в подарок',
          rules: rules('Авторский массаж лица и шеи'),
          weight: 18,
          stockCap: 15,
          lowStockThreshold: 3,
        },
        {
          id: 'sec-3000',
          ...fixed(3000, 'инъекции', 'на инъекционную косметологию в Re’Me Clinic'),
          fullTitle: 'Сертификат 3 000 ₽ на инъекционную косметологию',
          rules: rules('Инъекционные процедуры клиники', 10000),
          weight: 22,
          stockCap: null,
          lowStockThreshold: 5,
        },
        {
          id: 'sec-10pct',
          ...percent(10, 'Morpheus8', 'на аппаратный RF-лифтинг Morpheus8'),
          fullTitle: 'Скидка 10% на RF-лифтинг Morpheus8',
          rules: rules('Аппаратный RF-лифтинг Morpheus8'),
          weight: 20,
          stockCap: null,
          lowStockThreshold: 5,
        },
        {
          id: 'sec-1500',
          ...fixed(1500, 'уход Re’Me', 'на уходовые процедуры Re’Me Clinic'),
          fullTitle: 'Сертификат 1 500 ₽ на уходовые процедуры Re’Me Clinic',
          rules: rules('Уходовые программы и диагностика'),
          weight: 18,
          stockCap: null,
          lowStockThreshold: 5,
        },
      ],
    })

    // 5. A draft being prepared for spring: staff see Draft next to Active.
    seedCampaign({
      id: 'cmp-travertine-draft',
      slug: 'spring-care',
      name: 'Весенние уходовые программы',
      status: 'DRAFT',
      preset: 'warm-travertine',
      appearance: {
        headline: 'Весна для вашей кожи',
        subtitle: 'Подарок на уходовые программы Re’Me Clinic',
      },
      cooldownMode: 'CLINIC_COOLDOWN_DAYS',
      cooldownDays: 30,
      validityDays: 14,
      createdAtMs: now - 2 * DAY,
      sectors: [
        {
          ...fixed(2000, 'уход', 'на уходовые программы Re’Me Clinic'),
          fullTitle: 'Сертификат 2 000 ₽ на уходовые программы',
          rules: rules('Уходовые программы клиники', 6000),
          weight: 20,
          stockCap: 30,
          lowStockThreshold: 5,
        },
        {
          ...percent(15, 'пилинг', 'на курс пилингов'),
          fullTitle: 'Скидка 15% на курс пилингов',
          rules: rules('Химические пилинги'),
          weight: 20,
          stockCap: null,
          lowStockThreshold: 5,
        },
        {
          ...gift(
            'Диагностика',
            'Диагностика кожи',
            'кожи',
            'аппаратная диагностика кожи в подарок'
          ),
          fullTitle: 'Аппаратная диагностика кожи в подарок',
          rules: rules('Диагностика кожи'),
          weight: 25,
          stockCap: 40,
          lowStockThreshold: 5,
        },
        {
          ...fixed(1000, 'уход', 'на любую уходовую процедуру'),
          fullTitle: 'Сертификат 1 000 ₽ на любую уходовую процедуру',
          rules: rules('Уходовые процедуры клиники'),
          weight: 35,
          stockCap: null,
          lowStockThreshold: 5,
        },
      ],
    })

    // 6. A second live campaign, for QR codes at the reception desk.
    seedCampaign({
      id: 'cmp-first-visit',
      slug: 'first-visit',
      name: 'Подарок к первому визиту',
      status: 'ACTIVE',
      preset: 'botanical-sage',
      appearance: {
        headline: 'Подарок к первому визиту',
        subtitle: 'Оставьте номер, и колесо выберет ваш подарок.',
      },
      startsAtMs: now - 12 * DAY,
      endsAtMs: now + 60 * DAY,
      publishedAtMs: now - 12 * DAY,
      createdAtMs: now - 14 * DAY,
      validityDays: 30,
      sectors: [
        {
          ...gift(
            'Консультация',
            'Консультация косметолога',
            'косметолога',
            'консультация косметолога с планом ухода в подарок'
          ),
          fullTitle: 'Консультация косметолога с планом ухода в подарок',
          rules: rules('Первичная консультация косметолога'),
          weight: 30,
          stockCap: 40,
          lowStockThreshold: 5,
        },
        {
          ...fixed(2000, 'уход', 'на первую уходовую процедуру'),
          fullTitle: 'Сертификат 2 000 ₽ на первую уходовую процедуру',
          rules: rules('Уходовые процедуры клиники', 6000),
          weight: 20,
          stockCap: 20,
          lowStockThreshold: 4,
        },
        {
          ...percent(15, 'пилинг', 'на первый пилинг'),
          fullTitle: 'Скидка 15% на первый пилинг',
          rules: rules('Химические пилинги'),
          weight: 20,
          stockCap: null,
          lowStockThreshold: 5,
        },
        {
          ...gift(
            'Диагностика',
            'Диагностика кожи',
            'кожи',
            'аппаратная диагностика кожи в подарок'
          ),
          fullTitle: 'Аппаратная диагностика кожи в подарок',
          rules: rules('Диагностика кожи'),
          weight: 15,
          stockCap: 15,
          lowStockThreshold: 3,
        },
        {
          ...fixed(1000, 'инъекции', 'на инъекционную процедуру'),
          fullTitle: 'Сертификат 1 000 ₽ на инъекционную процедуру',
          rules: rules('Инъекционные процедуры клиники', 8000),
          weight: 10,
          stockCap: null,
          lowStockThreshold: 5,
        },
        {
          ...percent(10, 'Morpheus8', 'на RF-лифтинг Morpheus8'),
          fullTitle: 'Скидка 10% на RF-лифтинг Morpheus8',
          rules: rules('Аппаратный RF-лифтинг Morpheus8'),
          weight: 5,
          stockCap: null,
          lowStockThreshold: 5,
        },
      ],
    })

    if (withDemoCampaigns) {
      // 7. An evening event on the dark preset, paused between dates.
      seedCampaign({
        id: 'cmp-evening',
        slug: 'evening-glow',
        name: 'Вечер красоты в Re’Me',
        status: 'PAUSED',
        preset: 'mineral-fig',
        appearance: {
          headline: 'Вечер красоты в Re’Me',
          subtitle: 'Подарки гостям закрытого вечера клиники',
        },
        startsAtMs: now - 20 * DAY,
        endsAtMs: now + 40 * DAY,
        publishedAtMs: now - 20 * DAY,
        createdAtMs: now - 25 * DAY,
        validityDays: 14,
        sectors: [
          {
            ...fixed(5000, 'BELLARTI', 'на процедуру BELLARTI «Белая коза»'),
            fullTitle: 'Сертификат 5 000 ₽ на процедуру BELLARTI «Белая коза»',
            rules: rules('BELLARTI «Белая коза»', 15000),
            weight: 10,
            stockCap: 8,
            lowStockThreshold: 2,
          },
          {
            ...gift('Массаж', 'Массаж лица 45 мин', '45 минут', '45 минут авторского массажа лица'),
            fullTitle: '45 минут авторского массажа лица в подарок',
            rules: rules('Авторский массаж лица и шеи'),
            weight: 25,
            stockCap: 20,
            lowStockThreshold: 3,
          },
          {
            ...percent(20, 'уход', 'на уходовую программу'),
            fullTitle: 'Скидка 20% на уходовую программу',
            rules: rules('Уходовые программы клиники'),
            weight: 35,
            stockCap: null,
            lowStockThreshold: 5,
          },
          {
            ...fixed(2500, 'инъекции', 'на инъекционную косметологию'),
            fullTitle: 'Сертификат 2 500 ₽ на инъекционную косметологию',
            rules: rules('Инъекционные процедуры клиники', 9000),
            weight: 30,
            stockCap: null,
            lowStockThreshold: 5,
          },
        ],
      })

      // 8. A finished autumn course: the ended page and its archive of results.
      seedCampaign({
        id: 'cmp-morpheus-autumn',
        slug: 'morpheus-autumn',
        name: 'Morpheus8 — осенний курс',
        status: 'ENDED',
        preset: 'warm-terracotta',
        appearance: {
          headline: 'Осенний курс Morpheus8',
          subtitle: 'Подарки к курсу RF-лифтинга',
        },
        result: {
          customEndedHeadline: 'Осенний курс завершён',
          customEndedDescription: 'Следите за новыми акциями Re’Me Clinic.',
        },
        startsAtMs: now - 70 * DAY,
        endsAtMs: now - 5 * DAY,
        publishedAtMs: now - 70 * DAY,
        createdAtMs: now - 72 * DAY,
        sectors: [
          {
            ...percent(15, 'Morpheus8', 'на курс RF-лифтинга Morpheus8'),
            fullTitle: 'Скидка 15% на курс RF-лифтинга Morpheus8',
            rules: rules('Аппаратный RF-лифтинг Morpheus8'),
            weight: 25,
            stockCap: 20,
            lowStockThreshold: 3,
          },
          {
            ...fixed(3000, 'Morpheus8', 'на процедуру Morpheus8'),
            fullTitle: 'Сертификат 3 000 ₽ на процедуру Morpheus8',
            rules: rules('Аппаратный RF-лифтинг Morpheus8', 20000),
            weight: 20,
            stockCap: 15,
            lowStockThreshold: 3,
          },
          {
            ...gift(
              'Маска',
              'Восстанавливающая маска',
              'после',
              'восстанавливающая маска после процедуры'
            ),
            fullTitle: 'Восстанавливающая маска после процедуры в подарок',
            rules: rules('Постпроцедурный уход'),
            weight: 30,
            stockCap: null,
            lowStockThreshold: 5,
          },
          {
            ...fixed(1500, 'уход', 'на домашний уход'),
            fullTitle: 'Сертификат 1 500 ₽ на средства домашнего ухода',
            rules: rules('Косметика для домашнего ухода'),
            weight: 25,
            stockCap: null,
            lowStockThreshold: 5,
          },
        ],
      })

      // 9. Stress data for the redeem desk: a long campaign name, a prize title that runs to three
      //    lines and one shared promo code for every guest. `pnpm db:demo` issues it to several phones.
      seedCampaign({
        id: 'cmp-open-days',
        slug: 'open-days',
        name: 'Дни открытых дверей Re’Me Clinic: консультация косметолога, диагностика кожи и подарки к первой процедуре',
        status: 'ACTIVE',
        preset: 'warm-travertine',
        appearance: {
          headline: 'Дни открытых дверей',
          subtitle:
            'Один промокод для всех гостей: администратор найдёт подарок по номеру телефона.',
        },
        startsAtMs: now - 3 * DAY,
        endsAtMs: now + 30 * DAY,
        publishedAtMs: now - 3 * DAY,
        createdAtMs: now - 4 * DAY,
        validityDays: 30,
        sectors: [
          {
            ...gift(
              'Уход',
              'Программа ухода',
              'в подарок',
              'комплексная программа ухода в подарок'
            ),
            fullTitle:
              'Комплексная программа ухода в подарок: консультация косметолога, аппаратная диагностика кожи, бережное очищение и восстанавливающая маска после процедуры',
            rules: rules(
              'Консультация косметолога, аппаратная диагностика кожи, уходовые процедуры и постпроцедурный уход',
              7500
            ),
            staticCode: 'OPENDAYS',
            weight: 60,
            stockCap: null,
            lowStockThreshold: 5,
          },
          {
            ...fixed(1000, 'уход', 'на любую уходовую процедуру'),
            fullTitle: 'Сертификат 1 000 ₽ на любую уходовую процедуру',
            rules: rules('Уходовые процедуры клиники'),
            staticCode: 'OPENDAYS',
            weight: 40,
            stockCap: null,
            lowStockThreshold: 5,
          },
        ],
      })
    }

    sqlite
      .prepare(
        `INSERT INTO audit_logs (category, action, actor_user_id, actor_role, entity_type, entity_id, reason, created_at_ms)
         VALUES ('CONFIG', 'SEED_BOOTSTRAP', ?, 'admin_marketer', 'campaign', ?, 'Initial clinic seed', ?)`
      )
      .run(adminId, bellartiId, now)
  }

  const total = sqlite.prepare('SELECT COUNT(*) AS cnt FROM campaigns').get().cnt
  console.log(`Seed complete for ${dbPath} (${total} campaigns)`)
  console.log(`  Admin:     ${adminEmail} / ${adminPassword}`)
  console.log(`  Reception: ${receptionEmail} / ${receptionPassword}`)
} finally {
  sqlite.close()
}
