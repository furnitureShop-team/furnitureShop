# Баха — интернет-магазин мебели

- Интернет-магазин мебели для дома и офиса (B2C + B2B).
- Интерфейс поддерживает русский, кыргызский и английский языки.

## Быстрый запуск

**Backend:**
- `cd api`
- `npm ci`
- `cp .env.example .env`
- Заполнить `DATABASE_URL` в `.env`.
- Сгенерировать отдельные `JWT_SECRET` и `JWT_REFRESH_SECRET` командами
  `openssl rand -base64 48` и сохранить их только в локальном `.env`.
- `npm run db:deploy`
- `npm run db:generate`
- `npm run db:seed`
- `npm run start:dev`

**Frontend:**
- `cd frontend`
- `npm ci`
- Создать `.env.local` с `NEXT_PUBLIC_API_URL=http://localhost:3001`
- `npm run dev`

## Требования

- Node.js >= 22.18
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
  окружения. `.env` не коммитится; не храните реальные секреты в репозитории.
- `npm run db:deploy` — применяет все существующие миграции к базе.
- `npm run db:generate` — генерирует Prisma Client из схемы.
- `npm run db:seed` — заполняет БД тестовыми данными (фикстуры).
- `npm run start:dev` — запускает NestJS в dev-режиме. API: `http://localhost:3001`.

**3. Настройка Frontend (второй терминал)**
- `cd frontend`
- `npm ci` — чистая установка зависимостей фронтенда.
- Создайте файл `.env.local` в папке `frontend`:
- `NEXT_PUBLIC_API_URL=http://localhost:3001` — URL бэкенда. Переменные с `NEXT_PUBLIC_` доступны в браузере. Не коммитится.
- `npm run dev` — запускает Next.js. Сайт: `http://localhost:3000`.

## Полезные команды

- `npm ci` — Чистая установка по `package-lock.json`.
- `npm install` — Установка + обновление `package-lock.json`.
- `npm run lint` — Проверка кода линтером.
- `npm run build` — Сборка для production.
- `npm test` — Запуск тестов.
- `npm run format` — Форматирование Prettier (только api).

## Безопасность и управление аккаунтами

### Демо-аккаунты (только для локальной разработки)
- При запуске `npm run db:seed` создаются демо-пользователи: `demo_buyer`, `demo_company`, `demo_manager`, `demo_warehouse`.
- Пароль для всех аккаунтов задаётся через переменную `DEMO_PASSWORD` (минимум 8 символов).
- В `development` её можно не задавать — будет использован дефолт `12345678`.
- Вне `development` (CI, staging) переменная **обязательна**, иначе сид завершится с ошибкой.
- **Демо-администратор намеренно не создаётся**, чтобы можно было проверить ограничения ролей (`demo_manager` → `MANAGER`, `demo_warehouse` → `WAREHOUSE`).

### Создание администратора
Для создания администратора используйте интерактивную команду:

```bash
npm run admin:create
```

## Работа с задачами

- Каждая задача — в отдельной ветке от `dev`.
- `git switch -c feature/task-name`
- После завершения — Pull Request `feature/...` → `dev`.
