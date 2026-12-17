# my-mono-app

TypeScript-монорепозиторій: фронтенд на React + Vite, бекенд на Express, сервіс-скрапер на Node з cron. Дані зберігаються в Postgres (Drizzle ORM), авторизація через Firebase (Web SDK на фронті, Firebase Admin на бекенді). Скрапери працюють на Puppeteer + Cheerio.

Що вміє застосунок: курси валют (НБУ, ПриватБанк, обмінники Львова), криптовалюти, ціни на нафту, погода (OpenWeather), конвертер у QR-код, профіль гравця, 12 браузерних ігор з таблицями рекордів і досягненнями, а також адмін-панель (користувачі, журнали входів, cron-запусків і дій адміністраторів).

## Структура

| Шлях | Пакет | Що це |
|---|---|---|
| `apps/frontend` | `@app/frontend` | React 18 + Vite 5 + Ant Design 5 |
| `apps/backend` | `@app/backend` | Express 5, zod, Swagger (zod-to-openapi) |
| `apps/scraper` | `@app/scraper` | Node + node-cron, запускає скрапери за розкладом |
| `packages/shared` | `@pkg/shared` | DTO, zod-схеми, типи помилок, ігрові рушії |
| `packages/db` | `@pkg/db` | Drizzle-схема, міграції, `seed` і `reset` |
| `packages/scraper` | `@pkg/scraper` | Функції скрапінгу на Puppeteer і Cheerio |

Інше: `docker/` (Dockerfile-и й конфіг nginx), `docker-compose.yml` (dev), `docker-compose.prod.yml` + `Caddyfile` (prod), `scripts/db-sync.sh` (бекапи й синхронізація БД), `docs/` (документація).

## Вимоги

- Node ≥ 22 (`nvm use` читає `.nvmrc`)
- pnpm 9.12.0 (`corepack enable && corepack prepare pnpm@9.12.0 --activate`)
- Docker і Docker Compose
- Проєкт у Firebase (Web App і Service Account), ключ OpenWeatherMap; RapidAPI за бажанням

## Налаштування

```bash
cp .env.example .env
```

1. **Firebase Admin (бекенд).** У Firebase Console відкрий Project Settings → Service Accounts → Generate new private key. Збережи файл як `secrets/firebase-service-account.json`: папка `secrets/` у `.gitignore`, а Docker монтує її в контейнер як `/secrets`. Інший спосіб — заповнити разом `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` і `FIREBASE_PRIVATE_KEY`. Якщо задані обидва варіанти, перевагу мають змінні.
2. **У `.env` заповни:**
   - `ADMIN_EMAIL` — email першого адміністратора. **Обов'язково:** без нього падає крок `seed`, і тоді бекенд не стартує.
   - `OPEN_WEATHER_MAP_KEY` — обов'язково, бекенд перевіряє його при старті.
   - `RAPIDAPI_KEY` — за бажанням (дані Yahoo Finance).
   - `VITE_FIREBASE_*` — публічна конфігурація Web App з Firebase Console.
   - `DB_*` — для локального запуску підійдуть стандартні значення.

Бекенд перевіряє змінні оточення через zod (`apps/backend/src/config/env.ts`) і не стартує, якщо якоїсь обов'язкової бракує.

## Запуск у Docker (найпростіше)

```bash
docker compose up --build      # або: pnpm start
```

Compose запускає сервіси по черзі: `postgres` → `migrate` → `seed` → `backend` + `scraper` + `frontend`. Перший білд триває близько 5 хвилин (pnpm install, Vite, бібліотеки для Chromium), наступні запуски — кілька секунд.

- Застосунок: http://localhost:5173
- API: http://localhost:4000/health
- Swagger UI: http://localhost:4000/api-docs/ (JSON-специфікація: `/api-docs.json`)
- Postgres: `localhost:5435` (усередині Docker-мережі — `postgres:5432`)

Код змонтовано в контейнери, тож зміни підхоплюються без перебілду.

## Активація адміністратора

1. Вкажи `ADMIN_EMAIL` у `.env` і запусти стек.
2. Відкрий http://localhost:5173/login і увійди через Firebase саме з цим email.

Під час входу бекенд сам призначає користувачу з `ADMIN_EMAIL` роль `admin`, якщо в нього ще немає жодної ролі, і оновлює custom claims у Firebase. Розділ «Адмін» з'являється в меню одразу. Якщо роль уже задана (наприклад, адміна понизили через адмінку), вхід її не змінює. Щоб примусово повернути роль, виконай `docker compose run --rm seed`: `packages/db/src/seed.ts` створює ролі `user` і `admin` і призначає `admin` наявному користувачу з `ADMIN_EMAIL`.

## Гібридний режим (Postgres у Docker, застосунки нативно)

```bash
docker compose up -d postgres migrate
pnpm install
pnpm dev        # turbo паралельно запускає frontend, backend і scraper у watch-режимі
```

Усі частини проєкту (бекенд, скрапер, Vite, `@pkg/db`) читають `.env` з **кореня** репозиторію, з якої б папки їх не запустили. Але в `.env` вказано `DB_HOST=postgres`, а це ім'я доступне лише всередині Docker. Тому для нативного запуску створи поруч `.env.local` (він у `.gitignore`) з перевизначеннями для своєї машини:

```dotenv
# .env.local — перевизначення для запуску поза Docker
DB_HOST=localhost
DB_PORT=5435
FIREBASE_SERVICE_ACCOUNT_FILE=./secrets/firebase-service-account.json
```

Пріоритет значень: змінні оболонки (і ті, що задає docker-compose) → `.env.local` → `.env`. Відносний шлях у `FIREBASE_SERVICE_ACCOUNT_FILE` рахується від кореня репозиторію. Docker-стек `.env.local` не зачіпає: compose сам задає `DB_HOST` та інші змінні, а вони мають вищий пріоритет. Із `.env.local` нативно працюють і `pnpm db:migrate` та `pnpm --filter @pkg/db seed`.

Фронтенд проксує `/api` на `http://localhost:4000`.

## Продакшн

```bash
cp .env.prod.example .env.prod   # заповни, особливо DB_PASSWORD — до першого старту
pnpm start:prod                  # docker compose -f docker-compose.prod.yml з .env.prod
pnpm logs:prod
pnpm stop:prod
```

Продакшн-стек: зібраний фронтенд за nginx, бекенд у режимі `NODE_ENV=production`, і Caddy як reverse proxy на портах 80 і 443. Caddy бере налаштування зі змінних `DOMAIN` (а для HTTPS ще й `ACME_EMAIL`). Конфігурацію Firebase для фронтенду (`VITE_FIREBASE_*`) Vite вбудовує в бандл під час білду, тому після її зміни фронтенд треба перебілдити. Покрокова інструкція: [docs/deploy-local-server.md](docs/deploy-local-server.md).

## Скрипти (з кореня)

| Команда | Що робить |
|---|---|
| `pnpm dev` | Усі застосунки у watch-режимі (Turbo, паралельно) |
| `pnpm build` | Білд усіх пакетів і застосунків |
| `pnpm start` | `docker compose up --build` (dev-стек) |
| `pnpm start:prod` / `stop:prod` / `logs:prod` | Продакшн-стек з `.env.prod` |
| `pnpm test` | Vitest у всіх workspace |
| `pnpm typecheck` | Перевірка типів TypeScript по всьому репо |
| `pnpm lint` / `pnpm lint:fix` | ESLint |
| `pnpm format` | Prettier |
| `pnpm db:gen` | Згенерувати нову міграцію Drizzle (див. нижче) |
| `pnpm db:migrate` | Застосувати міграції (у Docker це робить сервіс `migrate`) |
| `pnpm db:backup` / `db:list-backups` / `db:restore <file>` | Локальні бекапи БД |
| `pnpm db:pull <ssh-alias>` / `db:push <ssh-alias>` | Синхронізація БД з іншою машиною |
| `pnpm --filter @pkg/db seed` | Ролі та призначення адміністратора |
| `pnpm --filter @pkg/db reset` | Очистити журнали аудиту, скинути ролі й блокування, повторно призначити `ADMIN_EMAIL` адміном |

## API

Усі маршрути `/api/*`, крім зазначених нижче, вимагають заголовок `Authorization: Bearer <Firebase ID token>`. Повний опис доступний у Swagger UI.

| Префікс | Що там |
|---|---|
| `GET /health` | Перевірка, що сервер живий (без авторизації) |
| `/api/auth` | `POST /login-event` — запис входу (без авторизації) |
| `/api/exchange` | Історія курсу НБУ, поточні курси, ПриватБанк |
| `/api/finance` | Криптовалюти, Yahoo Finance |
| `/api/weather` | `current`, `forecast`, `air-pollution`; тайли радара `/api/weather/radar-tile/...` (без авторизації) |
| `/api/oil` | Історія цін на нафту; `POST /parse-brent` збирає **всі** марки (brent, urals, wti), назва залишилась для сумісності |
| `/api/exchangers_lviv` | Обмінники Львова: `/`, `/latest`, `POST /parse` |
| `/api/user` | `GET /?email=`, `GET/PATCH /me`, `POST /me/avatar` |
| `/api/profile` | Огляд, досягнення, активність, прогрес, аватар |
| `/api/games/:gameCode` | Сесії (збереження й відновлення), результати, статистика, досягнення, лідерборд |
| `/api/avatars/presets` | Набір стандартних аватарів (без авторизації) |
| `/api/admin/users`, `/api/admin/*` | Лише для адміна: користувачі (роль, блокування), `login-events`, `cron-runs`, `admin-actions` |

Ігри (`gameCode`): `cube-lines`, `snake`, `minesweeper`, `2048`, `memory`, `space-shooter`, `tennis-breakout`, `dot-hunter`, `sudoku` (з щоденною головоломкою), `simon-says`, `pinball`, `tower-defense`. Результатам гри сервер на слово не вірить: клієнт надсилає закодований журнал подій, а бекенд відтворює за ним партію й перевіряє рахунок (`apps/backend/src/modules/games/verify.ts` і модулі окремих ігор).

## Скрапер

`apps/scraper` щогодини з 08:00 до 18:00 (cron `0 8-18/1 * * *`, у Docker `TZ=Europe/Kyiv`) збирає курси обмінників Львова й ціни на нафту. Кожен запуск записується в таблицю `cron_runs`, її видно в адмінці. Логи: `docker compose logs -f scraper`, на кожному запуску з'являється рядок `cron tick — starting jobs`.

Під час старту scraper перевіряє таблиці: якщо курсів обмінників або цін на нафту ще немає (наприклад, на свіжій установці), відповідна задача запускається одразу, без очікування наступного cron-тіку. У логах це рядок `initial run: …`.

## Перевірка після запуску

Після входу на `/login` пройдись сторінками:

- Dashboard, Charts → `GET /api/exchange?...`
- Crypto → `GET /api/finance/cryptocurrency`
- Weather і віджет погоди → `GET /api/weather/current`, `/forecast`, `/air-pollution`
- Oil → `GET /api/oil`, кнопка Parse → `POST /api/oil/parse-brent`
- Collapse Item (обмінники Львова) → `GET /api/exchangers_lviv/latest`, кнопка Parse → `POST /api/exchangers_lviv/parse`
- Profile → `GET /api/user/me`, `/api/profile/*`
- Games → будь-яка гра, потім Leaderboard і Statistics
- Admin (лише для адміна) → Users, Login logs, Cron logs, Admin actions

Якщо щось не працює, причину покаже `docker compose logs backend`: помилка токена Firebase, збій зовнішнього API або запиту до БД.

## Тести

```bash
pnpm test                                   # усі workspace
pnpm --filter @app/backend test             # окремий пакет
bash scripts/db-sync.test.sh                # smoke-тести скрипта синхронізації БД
```

Інтеграційні тести ігор (`*.integration.test.ts` у бекенді) потребують окремої одноразової бази, яку вони очищують. Без змінної `TEST_DATABASE_URL` ці тести пропускаються:

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5435/<test_db> pnpm --filter @app/backend test
```

Не вказуй тут робочу базу.

## Нова міграція БД

1. Зміни схему в `packages/db/src/schema/` (нову таблицю експортуй із `schema/index.ts`).
2. Збери пакет: drizzle-kit читає скомпільовану схему з `dist/`, а не `src/`:
   ```bash
   pnpm --filter @pkg/db build
   pnpm db:gen
   ```
3. Drizzle-kit створить файл `packages/db/drizzle/0NNN_*.sql`. Закоміть його разом зі зміною схеми.
4. Застосуй міграцію: `pnpm db:migrate` або наступним `docker compose up` (сервіс `migrate` запускається щоразу, але вже застосовані міграції пропускає).

**Не редагуй `0NNN_*.sql` після того, як міграцію застосовано до будь-якої неодноразової бази.**

## Синхронізація БД між машинами

```bash
pnpm db:backup                       # знімок у .db-sync-backups/
pnpm db:list-backups
pnpm db:restore .db-sync-backups/<file>.dump
pnpm db:pull <ssh-alias>             # стягнути БД з іншої машини
pnpm db:push <ssh-alias>             # відправити свою
pnpm db:pull <ssh-alias> --force     # ігнорувати розбіжність версій Postgres
```

Контейнер сервісу `postgres` має бути запущений (`docker compose up -d postgres`). Для `pull` і `push` потрібен SSH-аліас у `~/.ssh/config`, який підключається без пароля; перевірка: `ssh -o BatchMode=yes <alias> true`. Детальніше: [docs/db-sync.md](docs/db-sync.md).

## Часті проблеми

- **Бекенд не стартує.** Подивись `docker compose logs seed backend`. Найчастіше бракує `ADMIN_EMAIL` (тоді падає `seed`, а бекенд на нього чекає), `OPEN_WEATHER_MAP_KEY` або облікових даних Firebase (немає ні `secrets/firebase-service-account.json`, ні всіх трьох `FIREBASE_*`).
- **Порт 5435 зайнятий** іншим контейнером Postgres. Зупини його: `docker stop <container-name>`.
- **Немає токена в запитах (401).** Перевір, що заповнені `VITE_FIREBASE_*` і що ти увійшов через `/login`.
- **Не з'являється адмінка.** Перевір, що входиш саме з `ADMIN_EMAIL` і що в логах бекенда є рядок `[bootstrap-admin] granted admin role`. Якщо в користувача вже була інша роль, виконай `docker compose run --rm seed` і онови сторінку.
- **Немає даних на сторінках курсів обмінників і нафти.** Scraper збирає їх одразу при старті, якщо таблиці порожні, а далі щогодини з 08:00 до 18:00. Перевір `docker compose logs scraper`: там має бути рядок `initial run: …`.
- **У гібридному режимі бекенд не підключається до БД** (`getaddrinfo ENOTFOUND postgres`). Бракує `.env.local` з `DB_HOST=localhost` і `DB_PORT=5435`, див. розділ «Гібридний режим».

## Граф коду (understand-anything)

Граф знань проєкту зберігається в `.ua/knowledge-graph.json`. У Claude Code в папці проєкту:

- `/understand-anything:understand-dashboard` — запустити дашборд (з'явиться посилання з токеном);
- `/understand-anything:understand` — оновити граф після змін у коді (переглядає лише змінені файли);
- `/understand-anything:understand --auto-update` — оновлювати граф автоматично після кожного коміту.

## Документація

- Архітектура: `docs/superpowers/specs/2026-04-29-my-mono-app-design.md`
- Деплой: `docs/deploy-local-server.md`
- Синхронізація БД: `docs/db-sync.md`
- Плани й специфікації окремих функцій: `docs/plans/`, `docs/superpowers/`

## Ліцензія

Приватний проєкт, ліцензію не задано.
