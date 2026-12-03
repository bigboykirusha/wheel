import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { hashPassword } from 'better-auth/crypto'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const dbPath = process.env.DATABASE_PATH || './data/wheel.db'
const migrationsFolder = resolve(process.cwd(), 'drizzle')

if (process.env.NODE_ENV === 'production') {
  console.error(
    'ERROR: Refusing to run synthetic dev seed in NODE_ENV=production. Use `pnpm db:provision-admin` instead.'
  )
  process.exit(1)
}

if (dbPath !== ':memory:') {
  mkdirSync(dirname(resolve(dbPath)), { recursive: true })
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

  sqlite.exec(`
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
  `)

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
        `INSERT INTO user (id, name, email, email_verified, role, is_active, two_factor_enabled, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, 1, 0, ?, ?)`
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

  // 3. Seed default active Re'Me campaign if none exists yet
  const campaignCount = sqlite.prepare('SELECT COUNT(*) AS cnt FROM campaigns').get().cnt
  if (campaignCount === 0) {
    const cmpId = 'cmp-bellarti-winter'
    const startMs = now - 24 * 3600 * 1000
    const endMs = now + 90 * 24 * 3600 * 1000

    const appearance = {
      rimStyle: 'architectural',
      eyebrow: 'Специальное предложение Re’Me Clinic',
      headline: 'Крутите колесо и получите подарок клиники',
      subtitle:
        'Оставьте номер телефона, запустите колесо и сразу получите персональный сертификат на процедуры Re’Me Clinic.',
      ctaLabel: 'Крутить колесо',
      showLogo: true,
      showCelebration: true,
      accentColor: '#5A5037',
      backgroundImagePath: null,
      logoImagePath: null,
      metaTitle: 'Колесо фортуны Re’Me Clinic — Подарочный сертификат',
      metaDescription:
        'Получите гарантированный подарочный сертификат в клинике эстетической медицины Re’Me.',
    }

    const form = {
      fields: [
        {
          id: 'fld-phone',
          key: 'phone',
          label: 'Номер телефона',
          placeholder: '+7 (900) 000-00-00',
          type: 'tel',
          enabled: true,
          required: true,
          locked: true,
        },
        {
          id: 'fld-name',
          key: 'name',
          label: 'Ваше имя',
          placeholder: 'Анна',
          type: 'text',
          enabled: true,
          required: true,
        },
        {
          id: 'fld-messenger',
          key: 'messenger',
          label: 'Telegram или MAX',
          placeholder: '@anna_reme',
          type: 'text',
          enabled: true,
          required: false,
        },
        {
          id: 'fld-email',
          key: 'email',
          label: 'Электронная почта',
          placeholder: 'name@example.ru',
          type: 'email',
          enabled: false,
          required: false,
        },
        {
          id: 'fld-visit',
          key: 'visit_type',
          label: 'Вы уже были в Re’Me Clinic?',
          placeholder: '',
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

    const result = {
      resultHeadline: 'Подарочный сертификат',
      resultDescription:
        'Покажите промокод или назовите ваш номер телефона администратору Re’Me Clinic при визите. Сертификат сохранится в этом браузере на время действия.',
      sqnsBookingUrl: `${defaultSqns}#/combo/bellarti`,
      showResultQr: true,
      showSaveCertificate: true,
      customEndedHeadline: '',
      customEndedDescription: '',
    }

    sqlite
      .prepare(
        `INSERT INTO campaigns
           (id, slug, name, status, is_archived, is_guaranteed_prize, starts_at_ms, ends_at_ms, show_countdown, exhausted_sector_mode, exhausted_alerted, cooldown_mode, cooldown_days, validity_mode, validity_fixed_date, validity_relative_days, redemption_hard_cutoff_date, theme_preset, appearance_config_json, form_config_json, legal_config_json, result_config_json, published_at_ms, created_by_user_id, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, 'ACTIVE', 0, 1, ?, ?, 1, 'MARK_DEPLETED', 0, 'INDEPENDENT', NULL, 'RELATIVE_DAYS', NULL, 21, '2027-04-30', 'brandbook-olive', ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        cmpId,
        'bellarti-winter',
        'BELLARTI «Белая коза» — Сезонная акция',
        startMs,
        endMs,
        JSON.stringify(appearance),
        JSON.stringify(form),
        JSON.stringify(legal),
        JSON.stringify(result),
        now,
        adminId,
        now,
        now
      )

    const sectors = [
      {
        id: 'sec-6000',
        order: 0,
        shortLabel: '6 000 ₽',
        shortSublabel: 'BELLARTI',
        fullTitle: 'Сертификат 6 000 ₽ на процедуру BELLARTI «Белая коза»',
        serviceLine: 'на процедуру BELLARTI «Белая коза»',
        colorHex: '#FFFFFF',
        prizeType: 'FIXED_DISCOUNT',
        payload: {
          amountRub: 6000,
          shortSublabel: 'BELLARTI',
          serviceLine: 'на процедуру BELLARTI «Белая коза»',
        },
        rules: {
          eligibleServicesText: 'BELLARTI «Белая коза»',
          minCheckRub: 18000,
          stackableWithOtherPromos: false,
          stackableWithLoyaltyBonuses: false,
        },
        weight: 8,
        stockCap: 10,
        lowStockThreshold: 3,
      },
      {
        id: 'sec-4000',
        order: 1,
        shortLabel: '4 000 ₽',
        shortSublabel: 'BELLARTI',
        fullTitle: 'Сертификат 4 000 ₽ на процедуру BELLARTI «Белая коза»',
        serviceLine: 'на процедуру BELLARTI «Белая коза»',
        colorHex: '#E5DEC9',
        prizeType: 'FIXED_DISCOUNT',
        payload: {
          amountRub: 4000,
          shortSublabel: 'BELLARTI',
          serviceLine: 'на процедуру BELLARTI «Белая коза»',
        },
        rules: {
          eligibleServicesText: 'BELLARTI «Белая коза»',
          minCheckRub: 12000,
          stackableWithOtherPromos: false,
          stackableWithLoyaltyBonuses: false,
        },
        weight: 14,
        stockCap: 25,
        lowStockThreshold: 5,
      },
      {
        id: 'sec-massage',
        order: 2,
        shortLabel: 'Массаж',
        shortSublabel: '45 минут',
        fullTitle: '45 минут авторского массажа лица, шеи и декольте в подарок',
        serviceLine: '45 минут авторского массажа лица, шеи и декольте в подарок',
        colorHex: '#FFFFFF',
        prizeType: 'FREE_SERVICE_OR_GIFT',
        payload: {
          giftName: 'Массаж лица 45 мин',
          shortSublabel: '45 минут',
          serviceLine: '45 минут авторского массажа лица, шеи и декольте в подарок',
        },
        rules: {
          eligibleServicesText: 'Авторский массаж лица и шеи',
          minCheckRub: null,
          stackableWithOtherPromos: false,
          stackableWithLoyaltyBonuses: false,
        },
        weight: 18,
        stockCap: 15,
        lowStockThreshold: 3,
      },
      {
        id: 'sec-3000',
        order: 3,
        shortLabel: '3 000 ₽',
        shortSublabel: 'инъекции',
        fullTitle: 'Сертификат 3 000 ₽ на инъекционную косметологию',
        serviceLine: 'на инъекционную косметологию в Re’Me Clinic',
        colorHex: '#E5DEC9',
        prizeType: 'FIXED_DISCOUNT',
        payload: {
          amountRub: 3000,
          shortSublabel: 'инъекции',
          serviceLine: 'на инъекционную косметологию в Re’Me Clinic',
        },
        rules: {
          eligibleServicesText: 'Инъекционные процедуры клиники',
          minCheckRub: 10000,
          stackableWithOtherPromos: false,
          stackableWithLoyaltyBonuses: false,
        },
        weight: 22,
        stockCap: null,
        lowStockThreshold: 5,
      },
      {
        id: 'sec-10pct',
        order: 4,
        shortLabel: '−10%',
        shortSublabel: 'Morpheus8',
        fullTitle: 'Скидка 10% на RF-лифтинг Morpheus8',
        serviceLine: 'на аппаратный RF-лифтинг Morpheus8',
        colorHex: '#FFFFFF',
        prizeType: 'PERCENT_DISCOUNT',
        payload: {
          percent: 10,
          shortSublabel: 'Morpheus8',
          serviceLine: 'на аппаратный RF-лифтинг Morpheus8',
        },
        rules: {
          eligibleServicesText: 'Аппаратный RF-лифтинг Morpheus8',
          minCheckRub: null,
          stackableWithOtherPromos: false,
          stackableWithLoyaltyBonuses: false,
        },
        weight: 20,
        stockCap: null,
        lowStockThreshold: 5,
      },
      {
        id: 'sec-1500',
        order: 5,
        shortLabel: '1 500 ₽',
        shortSublabel: 'уход Re’Me',
        fullTitle: 'Сертификат 1 500 ₽ на уходовые процедуры Re’Me Clinic',
        serviceLine: 'на уходовые процедуры Re’Me Clinic',
        colorHex: '#E5DEC9',
        prizeType: 'FIXED_DISCOUNT',
        payload: {
          amountRub: 1500,
          shortSublabel: 'уход Re’Me',
          serviceLine: 'на уходовые процедуры Re’Me Clinic',
        },
        rules: {
          eligibleServicesText: 'Уходовые программы и диагностика',
          minCheckRub: null,
          stackableWithOtherPromos: false,
          stackableWithLoyaltyBonuses: false,
        },
        weight: 18,
        stockCap: null,
        lowStockThreshold: 5,
      },
    ]

    const insSec = sqlite.prepare(
      `INSERT INTO campaign_sectors
         (id, campaign_id, display_order, status, short_label, full_title, color_hex, prize_type, prize_payload_json, offer_rules_json, weight, stock_cap, issued_count, code_mode, code_prefix, static_code, low_stock_threshold, created_at_ms, updated_at_ms)
       VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?, 0, 'AUTO_GENERATED', 'REME-', NULL, ?, ?, ?)`
    )

    for (const s of sectors) {
      insSec.run(
        s.id,
        cmpId,
        s.order,
        s.shortLabel,
        s.fullTitle,
        s.colorHex,
        s.prizeType,
        JSON.stringify(s.payload),
        JSON.stringify(s.rules),
        s.weight,
        s.stockCap,
        s.lowStockThreshold,
        now,
        now
      )
    }

    // Seed a second draft campaign so staff can immediately test Draft vs Active
    const draftId = 'cmp-travertine-draft'
    sqlite
      .prepare(
        `INSERT INTO campaigns
           (id, slug, name, status, is_archived, is_guaranteed_prize, starts_at_ms, ends_at_ms, show_countdown, exhausted_sector_mode, exhausted_alerted, cooldown_mode, cooldown_days, validity_mode, validity_fixed_date, validity_relative_days, theme_preset, appearance_config_json, form_config_json, legal_config_json, result_config_json, created_by_user_id, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, 'DRAFT', 0, 1, NULL, NULL, 1, 'MARK_DEPLETED', 0, 'CLINIC_COOLDOWN_DAYS', 30, 'RELATIVE_DAYS', NULL, 14, 'warm-travertine', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        draftId,
        'spring-care',
        'Весенние уходы — Черновик',
        JSON.stringify({ ...appearance, rimStyle: 'sculpted', accentColor: '#5E5438' }),
        JSON.stringify(form),
        JSON.stringify(legal),
        JSON.stringify({ ...result, sqnsBookingUrl: defaultSqns }),
        adminId,
        now,
        now
      )

    const travPalette = ['#FAF7F2', '#7B6F4B', '#DDD3BA', '#FAF7F2', '#7B6F4B', '#DDD3BA']
    sectors.forEach((s, idx) => {
      insSec.run(
        `${draftId}-${idx}`,
        draftId,
        idx,
        s.shortLabel,
        s.fullTitle,
        travPalette[idx % travPalette.length],
        s.prizeType,
        JSON.stringify(s.payload),
        JSON.stringify(s.rules),
        s.weight,
        s.stockCap,
        s.lowStockThreshold,
        now,
        now
      )
    })

    sqlite
      .prepare(
        `INSERT INTO audit_logs (category, action, actor_user_id, actor_role, entity_type, entity_id, reason, created_at_ms)
         VALUES ('CONFIG', 'SEED_BOOTSTRAP', ?, 'admin_marketer', 'campaign', ?, 'Initial clinic seed', ?)`
      )
      .run(adminId, cmpId, now)
  }

  console.log(`Seed complete for ${dbPath}`)
  console.log(`  Admin:     ${adminEmail} / ${adminPassword}`)
  console.log(`  Reception: ${receptionEmail} / ${receptionPassword}`)
} finally {
  sqlite.close()
}
