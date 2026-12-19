# Re’Me Clinic — колесо подарков

Платформа акций «колесо фортуны» для Re’Me Clinic: публичная страница акции (`/c/<slug>`, в том числе внутри Tilda) и кабинет клиники (`/admin`: акции, погашение, заявки, аналитика, настройки). Один процесс Nuxt 4 + Nitro, одна база SQLite.

- [План и прогресс](docs/RETHINK_PLAN.md) · [Продолжение работы в новой сессии](docs/SESSION_HANDOFF.md)
- [Проверки до запуска в клинике](docs/README.md)
- Правила работы и инварианты: [`AGENTS.md`](AGENTS.md)
- Продукт и критерии приёмки: [`docs/product/README.md`](docs/product/README.md)
- Архитектура и ADR: [`docs/engineering/README.md`](docs/engineering/README.md)
- Дизайн-система: [`DESIGN.md`](DESIGN.md), токены в [`app/assets/css/tokens.css`](app/assets/css/tokens.css)
- Деплой, бэкапы, откат и Tilda: [`docs/operations/deployment-and-tilda-runbook.md`](docs/operations/deployment-and-tilda-runbook.md)

## Локальный запуск

Для разработки и релиза используйте Node.js `^24.15.0` и версию pnpm из поля `packageManager` в `package.json`. CLI загрузки данных и миграций использует поддержку TypeScript в Node 24.

```sh
pnpm install
cp .env.example .env          # BETTER_AUTH_SECRET: случайная строка от 32 символов
pnpm db:seed                  # синтетические акции и два сотрудника, только для разработки
pnpm dev                      # http://localhost:3000, кабинет на /admin
pnpm db:demo                  # по желанию, не чаще раза в час: синтетическая активность через настоящий API
```

Логины сид-сотрудников печатает `pnpm db:seed`. Все телефоны в сиде и демо из диапазона `+7 900 000-xx-xx`. Витрина компонентов `/design-gallery` и макет Tilda `/admin/tilda-playground` есть только в `pnpm dev`.

## Проверки

```sh
pnpm check        # typecheck, ESLint, Prettier, Vitest
pnpm knip         # проверка неиспользуемых файлов, зависимостей и экспортов
pnpm build        # production-сборка в .output/
pnpm test:e2e     # Playwright на production-сборке: 360×640 Android, 390×844 WebKit, 1440×900
pnpm test:timing  # 120 выдач и 20 погашений на синтетических данных
```

E2E запускает серверы на портах 3123–3124 с изолированными базами во временном системном каталоге. После остановки серверов эти базы удаляются. Для проверки Tilda нужен также порт 3125. Переменная `E2E_SCREENSHOTS=1` включает локальные снимки в `test-results/screenshots/`. Для записи сценария с респином задайте `REME_VIDEO=.tmp/review`. Запускайте E2E и замеры по очереди, они занимают одни и те же порты.

## Переменные окружения

Полный список с комментариями — в [`.env.example`](.env.example), проверка при старте — в `server/utils/env.ts`. В production задайте `NODE_ENV=production`, `PUBLIC_APP_ORIGIN`, `ADMIN_APP_ORIGIN`, `BETTER_AUTH_URL` (равен `ADMIN_APP_ORIGIN`, иначе сервер не стартует) и случайный `BETTER_AUTH_SECRET`: стандартный dev-секрет и заглушку из `.env.example` сервер отвергает. Также задайте `NUXT_PUBLIC_APP_ORIGIN` и `NUXT_PUBLIC_ADMIN_ORIGIN` в рантайме: из них страница акции строит canonical и `og:image`, а без них останется значение, запечённое при сборке. Без своих origin сервер откатывается к `BETTER_AUTH_URL`/`APP_ORIGIN` (по умолчанию `http://localhost:3000`). `DATABASE_PATH` и `UPLOADS_DIR` по умолчанию указывают в `./data/`; на сервере вынесите их на локальный диск вне релизной папки. Секреты хранятся только в файле окружения сервера (`/etc/reme-wheel/reme-wheel.env`), не в репозитории.

## Production

`pnpm build`, затем `pnpm db:migrate` и первый администратор через `pnpm db:provision-admin` (синтетический сид в production отказывается запускаться). Процесс — `node .output/server/index.mjs` под systemd за Caddy (`infra/`). Порядок релиза, бэкапов и отката — в runbook.
