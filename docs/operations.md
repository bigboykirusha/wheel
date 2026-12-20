# Эксплуатация

Установка на сервер, релизы, откат, бэкапы, гостевые боты, Tilda и что проверить до запуска в клинике.

## Сервер

- **Где.** Телефоны пациентов из РФ хранятся в РФ (152-ФЗ, ст. 18 ч. 5): база и бэкапы только на сервере в России. Новых регулярных платежей не добавляем: используется уже оплаченный сервер клиники или постоянно включённый мини-ПК со статическим IP.
- **Что нужно.** Ubuntu 24.04 или Debian 12+, 1–2 vCPU, 1–2 ГБ памяти, от 10 ГБ локального SSD (SQLite WAL не работает на сетевых дисках). Node.js 24 в `/usr/bin/node`, pnpm из `packageManager`, `caddy`, `sqlite3`, `age`, `tar`, `curl`.
- **Хосты.** `wheel.reme-clinic.ru` — гости, `admin-wheel.reme-clinic.ru` — кабинет. Сайт `reme-clinic.ru` остаётся на Tilda.

| Путь                                                          | Что                                                         |
| ------------------------------------------------------------- | ----------------------------------------------------------- |
| `/opt/reme-wheel/releases/<время>`                            | релизы; `/opt/reme-wheel/current` — симлинк на действующий  |
| `/var/lib/reme-wheel/wheel.db`, `/var/lib/reme-wheel/uploads` | база и картинки (единственное, что пишет сервис)            |
| `/var/backups/reme-wheel`                                     | зашифрованные бэкапы; `pre-deploy/` — снимки перед релизами |
| `/etc/reme-wheel/reme-wheel.env`                              | переменные окружения и секреты (`root:remewheel`, `640`)    |
| `/srv/maintenance`                                            | страница техперерыва для Caddy                              |

## Первая установка

1. Пользователь и каталоги:

   ```sh
   sudo useradd --system --home-dir /var/lib/reme-wheel --create-home --shell /usr/sbin/nologin remewheel
   sudo mkdir -p /opt/reme-wheel/releases /var/lib/reme-wheel/uploads /var/backups/reme-wheel /etc/reme-wheel /srv/maintenance
   sudo chown -R remewheel:remewheel /var/lib/reme-wheel /var/backups/reme-wheel
   sudo chmod 750 /var/lib/reme-wheel /var/backups/reme-wheel
   ```

2. DNS: две `A`-записи на IP сервера, записи `@` и `www` (Tilda) не трогать.

   ```text
   wheel.reme-clinic.ru.        300  IN  A  <IP>
   admin-wheel.reme-clinic.ru.  300  IN  A  <IP>
   ```

3. Файл `/etc/reme-wheel/reme-wheel.env`. Секреты: `openssl rand -base64 48`. Ключ бэкапа: `age-keygen -o reme-wheel-recovery-key.txt`; публичная часть идёт в `AGE_PUBLIC_KEY`, приватный файл хранится офлайн у владельца, не на сервере.

   ```ini
   NODE_ENV=production
   PUBLIC_APP_ORIGIN=https://wheel.reme-clinic.ru
   ADMIN_APP_ORIGIN=https://admin-wheel.reme-clinic.ru
   APP_ORIGIN=https://wheel.reme-clinic.ru
   NUXT_PUBLIC_APP_ORIGIN=https://wheel.reme-clinic.ru
   NUXT_PUBLIC_ADMIN_ORIGIN=https://admin-wheel.reme-clinic.ru
   BETTER_AUTH_URL=https://admin-wheel.reme-clinic.ru
   BETTER_AUTH_SECRET=<случайная строка от 32 символов>
   TILDA_ALLOWED_ORIGINS="https://reme-clinic.ru https://www.reme-clinic.ru"
   DATABASE_PATH=/var/lib/reme-wheel/wheel.db
   UPLOADS_DIR=/var/lib/reme-wheel/uploads
   SPIN_RATE_LIMIT_PER_HOUR_PER_IP=45
   SPIN_RATE_LIMIT_PER_30S_PER_IP=5
   ALTCHA_ENABLED=false
   ALTCHA_HMAC_KEY=<случайная строка от 32 символов, обязательна при ALTCHA_ENABLED=true>
   TELEGRAM_BOT_TOKEN=<бот уведомлений сотрудникам>
   TELEGRAM_API_BASE_URL=https://api.telegram.org
   AGE_PUBLIC_KEY=age1...
   BACKUP_DIR=/var/backups/reme-wheel
   BACKUP_RETENTION_DAYS=14
   LOG_LEVEL=info
   ```

   Только строки `KEY=VALUE` (значение можно взять в кавычки), без команд и подстановок: файл читают systemd и `deploy-release.sh`, но не исполняют как скрипт. Сервер не стартует в production с заглушками секретов, с одинаковыми хостами гостя и кабинета или без HTTPS.

4. Релиз, миграции, первый администратор. Релиз должен содержать `.output/`, `drizzle/`, `server/`, `shared/`, `scripts/`, `infra/`, `package.json` и установленные зависимости. Сборка нативного модуля `better-sqlite3` при установке отключена (`pnpm-workspace.yaml`): пакет содержит готовые бинарники для linux-x64 и linux-arm64. На целевом сервере это ещё не проверялось — после `pnpm install` убедитесь, что `pnpm db:migrate` открывает базу.

   ```sh
   cd /opt/reme-wheel/releases/<время>
   pnpm install --frozen-lockfile
   pnpm build
   sudo -u remewheel node --env-file=/etc/reme-wheel/reme-wheel.env scripts/db-migrate.mjs
   sudo -u remewheel bash -c '
     read -rsp "Пароль первого администратора: " ADMIN_PASSWORD; printf "\n"
     export ADMIN_PASSWORD ADMIN_EMAIL=admin@reme-clinic.ru ADMIN_NAME="Администратор Re’Me"
     exec node --env-file=/etc/reme-wheel/reme-wheel.env scripts/provision-admin.mjs
   '
   ```

   `pnpm db:seed` и `pnpm db:demo` на сервере не запускайте. Сид отказывается работать при `NODE_ENV=production` и с базой в `/var/lib/`. Демо отказывается только при `NODE_ENV=production`, а без этой переменной в оболочке оператора отправит синтетические запросы в живой сервис на `127.0.0.1`. Остальных сотрудников администратор заводит в кабинете («Настройки → Сотрудники»).

5. Caddy, systemd, ночной бэкап:

   ```sh
   sudo cp infra/caddy/maintenance/index.html /srv/maintenance/index.html
   sudo cp infra/caddy/Caddyfile /etc/caddy/Caddyfile
   sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
   sudo ln -sfn /opt/reme-wheel/releases/<время> /opt/reme-wheel/current
   sudo cp infra/systemd/reme-wheel.service infra/systemd/reme-wheel-backup.service infra/systemd/reme-wheel-backup.timer /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemd-analyze verify /etc/systemd/system/reme-wheel.service
   sudo systemctl enable --now reme-wheel.service reme-wheel-backup.timer
   curl -fsS http://127.0.0.1:3000/api/healthz
   ```

   Caddy сам получает сертификаты HTTPS, закрывает кабинет и API входа на публичном хосте и показывает страницу техперерыва, пока сервис недоступен. Юнит запускает сервис от `remewheel` в песочнице systemd: писать можно только в `/var/lib/reme-wheel`. Песочница на сервере ещё не проверялась: если сервис не стартует или не доходит до Telegram, смотрите `journalctl -u reme-wheel` и временно закомментируйте в юните строки `RestrictAddressFamilies` и `SystemCallArchitectures`, а если не поможет, остальные директивы блока `# Sandbox` по одной.

## Релиз и откат

```sh
sudo ./infra/scripts/deploy-release.sh /opt/reme-wheel/releases/<новое-время>
```

Скрипт останавливает сервис, снимает зашифрованный снимок в `$BACKUP_DIR/pre-deploy`, применяет миграции, переключает `current`, запускает сервис и 15 секунд ждёт `/api/healthz`.

- Если снимок не удался, сервис запускается снова на прежней версии, ничего не изменено.
- Если миграция не удалась, сервис остаётся остановленным: схема может опережать прежний код. Восстановите снимок `pre-deploy` (ниже) и запустите сервис.
- Если проверка здоровья не прошла, скрипт печатает команду отката на прежний релиз и `journalctl` для диагностики.

**Откат кода без новых миграций** (в `drizzle/` нового релиза нет новых файлов):

```sh
sudo ./infra/scripts/deploy-release.sh --rollback /opt/reme-wheel/releases/<прежнее-время>
```

Без бэкапа и без миграций, база остаётся живой.

**Откат с новыми миграциями.** Миграции только вперёд, старый код может не работать с новой схемой. Закройте входящий трафик, остановите работу ресепшена и зафиксируйте выдачи после релиза для закрытой сверки. Остановите сервис (`sudo systemctl stop reme-wheel`), сохраните актуальную базу (`sudo systemctl start reme-wheel-backup.service`) и проверьте завершение бэкапа. На копии проверьте совместимость скриптов **прежнего** релиза с обеими схемами, включая перенос стираний, прав доступа, отмен и погашений. При несовместимости оставьте сервис выключенным. Иначе восстановите снимок `pre-deploy` из каталога проверенного релиза и выполните `deploy-release.sh --rollback <прежний>`. Откройте трафик только после сверки. Этот путь ещё не репетировался — отрепетируйте его на копии до первого релиза с новыми миграциями. Снимки `pre-deploy` удаляются через `BACKUP_RETENTION_DAYS` дней.

**Техперерыв:** `sudo touch /srv/maintenance/ENABLED`, снять — `sudo rm /srv/maintenance/ENABLED`.

## Бэкапы и восстановление

- Ночной бэкап: таймер в 00:15 UTC запускает `infra/scripts/backup.sh`: снимок базы через `VACUUM INTO`, проверка целостности, архив с картинками, шифрование `age`, удаление архивов старше `BACKUP_RETENTION_DAYS`. Необязательный `BACKUP_HEARTBEAT_URL` получает запрос после успешного бэкапа.
- Вручную: `sudo systemctl start reme-wheel-backup.service`.
- Проверка архива без изменений на сервере:

  ```sh
  sudo AGE_IDENTITY_FILE=/secure/offline-key.txt ./infra/scripts/restore.sh --verify-only /var/backups/reme-wheel/reme-wheel-<время>.tar.gz.age
  ```

- Репетиция на копии (миграции и повтор стираний, живая база не меняется): тот же скрипт с `--drill` и `ERASURE_SOURCE_DB=<актуальная копия базы>`.
- Полное восстановление (сервис остановлен):

  ```sh
  sudo systemctl stop reme-wheel
  sudo AGE_IDENTITY_FILE=/secure/offline-key.txt ./infra/scripts/restore.sh <архив>
  sudo systemctl start reme-wheel
  ```

  Скрипт мигрирует восстановленную копию, повторяет стирания из текущей базы (`DATABASE_PATH` или `ERASURE_SOURCE_DB`), очищает очереди гостевых ботов, чтобы подарки не ушли повторно, сбрасывает сессии сотрудников, проверяет SQLite и только потом подменяет файлы. Для сверки нужна последняя актуальная база. Храните её отдельно до завершения проверки. Если она утрачена, сервис должен оставаться выключенным до сверки удалений, доступов и обязательств перед гостями.

  Скрипт переносит статусы, продления и доказательства отмены конкретного погашения. При отсутствии заявки в архиве сохраняет служебную запись `RESTORE_RIGHT_RETAINED` без контактов и кода, приостанавливает активные акции. Это не восстанавливает сам сертификат, остатки и ограничения повтора. До возобновления сверить расхождения с актуальной базой. Неподтверждённые сертификаты или отмена без доказательства останавливают восстановление. Отдельно проверяйте недоступные после отката изображения, настройки, отложенные звонки и доступ сотрудников.

  Архив на том же диске не защищает от потери сервера. Храните отдельную зашифрованную копию в разрешённом месте и проверяйте восстановление с неё вместе с актуальным источником стираний.

## Уведомления и гостевые боты

- **Сотрудникам.** Бот задаётся `TELEGRAM_BOT_TOKEN`, чаты — в кабинете («Настройки»), там же кнопка тестового сообщения. Проверка доступа к API Telegram с сервера: `sudo ./infra/scripts/check-telegram.sh /etc/reme-wheel/reme-wheel.env` (скрипт берёт из файла только `TELEGRAM_BOT_TOKEN` и `TELEGRAM_API_BASE_URL`, не исполняет его и не показывает токен в аргументах процесса). Если Telegram недоступен, выдача работает, а заявки и сбои доставки видны в «Заявках».
- **Гостевые боты** (выдача подарка в Telegram или MAX, необязательно). Отдельный бот, не тот, что для сотрудников: при одинаковых токенах канал выключается. Переменные: `GIFT_TELEGRAM_NAME`, `GIFT_TELEGRAM_TOKEN`, `GIFT_TELEGRAM_SECRET`, `GIFT_MAX_NAME`, `GIFT_MAX_TOKEN`, `GIFT_MAX_SECRET`; секреты 32–64 символа (`A-Z a-z 0-9 _ -`), разные для двух ботов. Вебхуки регистрируются один раз вручную, сервер сам их не ставит:

  ```sh
  curl -sS "https://api.telegram.org/bot$GIFT_TELEGRAM_TOKEN/setWebhook" \
    -d url=https://wheel.reme-clinic.ru/hooks/gifts/telegram \
    -d secret_token=$GIFT_TELEGRAM_SECRET -d allowed_updates='["message"]'
  curl -sS -X POST https://platform-api2.max.ru/subscriptions -H "Authorization: $GIFT_MAX_TOKEN" \
    -H 'Content-Type: application/json' \
    -d '{"url":"https://wheel.reme-clinic.ru/hooks/gifts/max","update_types":["bot_started","message_created"],"secret":"'$GIFT_MAX_SECRET'"}'
  ```

  Редактор не даст опубликовать акцию с выдачей в боте, пока бот не настроен. Перед публикацией пройдите сценарий на черновике: колесо → «Забрать в …» → Start → (номер, если запрашивается) → код в чате → сертификат на странице.

## Tilda

В кабинете: «Акции → Ссылка и Tilda».

1. **Прямая ссылка.** Кнопки на сайте ведут на `https://wheel.reme-clinic.ru/c/<slug>` или на `https://wheel.reme-clinic.ru/` (всегда текущая активная акция). Можно один раз вставить в «Настройки сайта → HTML-код перед `</body>`» скрипт переноса меток, тогда `utm_*`, `yclid`, `rb_clickid`, `_ym_uid`, `gclid`, `fbclid` дойдут до акции.
2. **QR на стойке.** PNG для печати или SVG для макета, с меткой `utm_source=qr_clinic`.
3. **Блок на странице.** Блок «T123 HTML-код» с кодом «На странице». Встраивать можно только `/c/<slug>?embed=1` и только с адресов из `TILDA_ALLOWED_ORIGINS`; для предпросмотра на `tilda.ws` добавьте его адрес. Восстановление сертификата проверяйте на опубликованной странице домена клиники: в чужом предпросмотре браузер может блокировать cookie.

Метка входящей рекламы заменяет стандартный `utm_source=tilda_banner`. Явно заданный другой источник сохраняется. Изменения в кабинете не меняют уже опубликованный HTML в Tilda. Для обновления переноса меток нужно заново скопировать вставку и переопубликовать страницу после согласования. Мессенджеры кешируют обложку ссылки, обновление может прийти с задержкой.

Согласие на внешние счётчики ставит сайт клиники cookie `reme_analytics_consent=granted`, общей для домена `reme-clinic.ru`. Без него акция работает с собственной аналитикой.

## Логи и состояние

- `sudo journalctl -u reme-wheel -f` — логи Pino в JSON, без телефонов, имён, почты, cookie и токенов.
- `curl -fsS http://127.0.0.1:3000/api/healthz` — проверка работоспособности.
- В кабинете: «Заявки» показывают сбои доставки уведомлений, «Настройки → Журнал» — действия сотрудников.

## До запуска в клинике

- **UR-1. Ресепшн.** Кто проверяет код и как скидка отражается в SQNS; кто отменяет ошибочное погашение (сейчас только администратор). Проверить ссылку на запись после перехода из акции. Три самостоятельных прогона редактора с маркетологом.
- **UR-2. Документы и данные.** Утверждённые тексты и адреса документов для согласия на обработку данных и правил акции, сроки хранения, налоговый вопрос по подаркам дороже 4 000 ₽. Проверить форму без строки о противопоказаниях и без отдельной ссылки «Политика» (решение владельца, согласование с юристом клиники обязательно). Порядок отзыва прежних согласий при потере доступа к сертификату.
- **UR-3. Эксплуатация.** Сервер в РФ, доступ к DNS, ответственный за бэкапы и офлайн-ключ `age`. Доставка Telegram с этого сервера. Замена прежних ссылок на `game-lead.ru` и popup-вставок на сайте. Пробное восстановление из бэкапа с повтором стираний.
- **UR-4. Бренд и устройства.** Шрифты проекта локальные (Geologica, Golos Text); фирменный Alethia Next — только при подтверждённой веб-лицензии. На реальных устройствах: Safari, WebView Telegram, VK и MAX, клавиатура, вставка номера, открытие документов, копирование, возврат после записи.

## Известные ограничения

По итогам юзабилити-прогона 19.12.2026 остаются открытыми (решения продуктовые, не дефекты):

- Гость не видит отдельного статуса «ждём вас в боте» и запасного пути «нет мессенджера — по телефону»; срок брони (5 минут) не назван; бот не отвечает на произвольный текст и не повторяет прежний код при повторном входе.
- На странице нет подключения новых напоминаний звонком. Отмену ранее данного согласия проверяйте на восстановленном сертификате. Отдельно нужен порядок отзыва через клинику после потери cookie.
- Экран «номер уже участвовал» не помогает восстановить свой код (не раскрывать факт выдачи по номеру — осознанный компромисс, `INV-5.3`).
- Новая акция и копия наследуют призы и тексты стартового шаблона — их нужно заменить до публикации.
- Акция с будущим стартом в списке помечена как «Активна»; в тестовом розыгрыше нет экрана выбора мессенджера.
- Гостя из Telegram без номера ресепшн находит только по коду; ресепшн не может сам отменить своё погашение (вопрос UR-1).
- Нет суммы чека при погашении, поэтому нет выручки и окупаемости; журнал действий подробный и шумный.
