# Баха — интернет-магазин мебели

- Интернет-магазин мебели для дома и офиса (B2C + B2B).
- Интерфейс поддерживает русский, кыргызский и английский языки.

## Версия Node.js

Рекомендуемая версия для локальной разработки и CI — Node.js `24.22.2`.
Она закреплена в корневом `.nvmrc`; оба CI-процесса используют этот файл.

Оба пакета, `api` и `frontend`, поддерживают установку на Node.js
`>=24.22.2 <25`: начиная с `24.22.2` и на более новых стабильных версиях
ветки `24.x`. Этот диапазон указан в `engines.node` обоих пакетов.

В обоих пакетах включён `engine-strict=true`. Версии ниже `24.22.2`
и другие major-версии Node.js не поддерживаются.

Для установки рекомендуемой версии через nvm:

```bash
nvm install 24.22.2
nvm use 24.22.2
```

Проверьте версию:

```bash
node --version
```

Для рекомендуемой версии ожидается `v24.22.2`. Более новая версия `24.x`,
удовлетворяющая указанному диапазону, также допускается при установке.

## Быстрый запуск

**Backend:**
- `cd api`
- `npm ci`
- `cp .env.example .env`
- Запустить PostgreSQL, создать пустую базу для магазина и указать её в `DATABASE_URL`.
- Проверить `PUBLIC_API_URL` и `CORS_ORIGINS` в `.env`.
- Сгенерировать два разных значения для `JWT_SECRET` и `JWT_REFRESH_SECRET`
  по [инструкции для backend](api/README.md#генерация-jwt-секретов) и сохранить
  их в локальном `.env`.
- `npm run db:deploy`
- `npm run db:generate`
- `npm run db:seed` — по желанию, для локальных демоданных.
- `npm run start:dev`

**Frontend:**
- `cd frontend`
- `npm ci`
- `cp .env.example .env.local` — пример задаёт `API_URL_SERVER=http://localhost:3001`.
- `npm run dev`

## Требования

- Node.js `>=24.22.2 <25`; рекомендуемая версия — `24.22.2`.
- npm
- PostgreSQL 18

## Технологический стек

**Backend:**
- NestJS — фреймворк для Node.js
- Prisma — ORM для PostgreSQL
- PostgreSQL 18 — база данных

**Frontend:**
- Next.js 16 (App Router) — React-фреймворк
- Tailwind CSS 4 — стили
- next-intl — локализация (ru, ky, en)
- Zustand — стейт-менеджер (корзина)
- Axios — HTTP-клиент

## Структура проекта

- `furnitureShop/`
- `├── api/` — NestJS backend
- `└── frontend/` — Next.js frontend

## Подробная инструкция

**1. Клонировать репозиторий**
- `git clone https://github.com/furnitureShop-team/furnitureShop.git`
- `cd furnitureShop`

**2. Настройка Backend**
- `cd api`
- `npm ci` — чистая установка зависимостей строго по `package-lock.json`.
- `cp .env.example .env` — копирует пример `.env`. Заполните `DATABASE_URL` и
  добавьте два разных случайных JWT-секрета, сгенерированных отдельно для этого
  окружения. Проверьте `PUBLIC_API_URL` и `CORS_ORIGINS`. `.env` не коммитится.
- Запустите PostgreSQL и подготовьте пустую базу из `DATABASE_URL`. Роли из строки
  подключения нужны права на применение миграций.
- `npm run db:deploy` — применяет все существующие миграции к базе.
- `npm run db:generate` — генерирует Prisma Client из схемы.
- `npm run db:seed` — по желанию заполняет локальную БД тестовыми данными (фикстуры).
- `npm run start:dev` — запускает NestJS в dev-режиме. API: `http://localhost:3001`.

**3. Настройка Frontend (второй терминал)**
- `cd frontend`
- `npm ci` — чистая установка зависимостей фронтенда.
- `cp .env.example .env.local` — укажите серверный адрес backend в `API_URL_SERVER`.
  По умолчанию используется `http://localhost:3001`. Браузер обращается к `/api`
  на origin frontend. `.env.local` не коммитится.
- `npm run dev` — запускает Next.js. Сайт: `http://localhost:3000`.

В PowerShell для копирования env-файлов используйте `Copy-Item .env.example .env`
в `api/` и `Copy-Item .env.example .env.local` в `frontend/`. Если политика
выполнения блокирует `npm.ps1`, используйте `npm.cmd` во всех командах npm.

Для production используйте инструкции [backend](api/README.md#production-запуск)
и [frontend](frontend/README.md#production-запуск). Перед запуском frontend
настройте доверенный ingress. При смене `API_URL_SERVER` пересоберите frontend.

## Полезные команды

- `npm ci` — чистая установка по `package-lock.json`.
- `npm install` — установка и обновление `package-lock.json`.
- `npm run lint` — проверка кода линтером.
- `npm run build` — сборка для production.
- `npm test` — запуск тестов.
- `npm run format` — применяет форматирование Prettier.
- `npm run format:check` — проверяет форматирование без изменения файлов.

Общая конфигурация Prettier находится в корневом [`.prettierrc`](.prettierrc).
Стиль использует отступ в два пробела, одинарные кавычки в JS и TS, двойные
кавычки в JSX-атрибутах, точки с запятой, завершающие запятые в многострочных
конструкциях, целевую ширину строки 80 символов и окончания строк LF.

После `npm ci` запускайте обе команды из `api/` или `frontend/`. В каждом
каталоге команды работают с одним и тем же набором файлов.

| Каталог | Охват |
| --- | --- |
| `api/` | `src/**/*.ts`, `test/**/*.ts`, `prisma/**/*.ts` |
| `frontend/` | `src/**/*.{ts,tsx,js,jsx,css,json}`, `test/**/*.{js,mjs,ts,tsx}` |

CI запускает `npm run format:check` в обоих приложениях. Перед коммитом
выполните эту проверку в каждом затронутом приложении.

## Безопасность и управление аккаунтами

### Демо-аккаунты (только для локальной разработки)

- При запуске `npm run db:seed` создаются демо-пользователи: `demo_buyer`, `demo_company`, `demo_manager`, `demo_warehouse`.
- Пароль для всех аккаунтов задаётся через переменную `DEMO_PASSWORD` (минимум 8 символов).
- В `development` или при незаданном `NODE_ENV` используется дефолт `12345678`, если переменная пуста или отсутствует.
- В других непродовых режимах нужен явный пароль. В `production` демо-seed запрещён.
- **Демо-администратор намеренно не создаётся**, чтобы можно было проверить ограничения ролей (`demo_manager` → `MANAGER`, `demo_warehouse` → `WAREHOUSE`).

### Создание администратора

Для создания администратора задайте `ADMIN_EMAIL` и `ADMIN_USERNAME`
и выполните интерактивную команду из `api/`.

```bash
npm run admin:create
```

## Работа с задачами

- Каждая задача — в отдельной ветке от `dev`.
- `git switch -c feature/task-name`
- После завершения — Pull Request `feature/...` → `dev`.


### PUBLIC_API_URL

`PUBLIC_API_URL` определяет публичный адрес API, используемый
при формировании ссылок на загруженные изображения товаров и баннеров.

Development:

```env
PUBLIC_API_URL=http://localhost:3001
```

Production:

```env
PUBLIC_API_URL=https://api.example.com
```

Требования:

- Допускаются только протоколы HTTP и HTTPS.
- URL не должен содержать путь, query, fragment или credentials.
- При отсутствии или некорректном значении приложение не запускается.
- Для production указывается фактический внешний адрес API.
- Если API работает за reverse proxy, указывается внешний адрес,
  доступный клиентам, а не внутренний адрес контейнера.

Примеры URL статических файлов:

- Development: http://localhost:3001/static/uploads/products/image.webp
- Production: https://api.example.com/static/uploads/products/image.webp

После изменения PUBLIC_API_URL необходимо перезапустить API.
