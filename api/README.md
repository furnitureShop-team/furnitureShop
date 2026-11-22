# Backend — интернет-магазин мебели «Баха»

- Backend на NestJS + TypeScript + Prisma + PostgreSQL.

## Быстрый запуск

- `cd api`
- `npm ci`
- `cp .env.example .env`
- Заполнить `DATABASE_URL` в `.env`.
- Сгенерировать и добавить в `.env` два отдельных JWT-секрета командами
  `openssl rand -base64 48` (запустите команду отдельно для `JWT_SECRET` и
  `JWT_REFRESH_SECRET`). Для каждого окружения используйте собственные
  случайные значения и храните их только в локальном `.env` или secret manager.
  Не коммитьте реальные секреты. Приложение не запустится без обоих значений;
  секреты должны отличаться и быть не короче 32 байт.
- `npm run db:deploy`
- `npm run db:generate`
- `npm run db:seed`
- `npm run start:dev`

- API: `http://localhost:3001`
- Статика: `http://localhost:3001/static/demo/sofa.png`

## Требования

- Node.js >= 22.18
- npm
- PostgreSQL 18

## Переменные окружения (.env)

- `PORT` — Порт сервера (по умолчанию `3001`).
- `DATABASE_URL` — Строка подключения PostgreSQL.
- `FRONTEND_BASE_URL` — публичный origin фронтенда для ссылок сброса пароля.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` и
  `SMTP_FROM` — настройки доставки писем восстановления. В разработке используйте
  Mailpit: `docker compose -f docker-compose.mailpit.yml up -d`; письма доступны на
  `http://localhost:8025`, SMTP работает на `localhost:1025`. В production задайте
  реальные SMTP credentials через secret manager.
- `AUTH_FORGOT_PASSWORD_LIMIT` / `AUTH_FORGOT_PASSWORD_TTL_MS` и
  `AUTH_RESET_PASSWORD_LIMIT` / `AUTH_RESET_PASSWORD_TTL_MS` — лимиты запросов
  восстановления по IP.
- `DEMO_ASSET_BASE_URL` — Базовый URL для картинок фикстур.
- `JWT_SECRET` и `JWT_REFRESH_SECRET` — отдельные случайные секреты для подписи
  access- и refresh-токенов. Нужны в каждом окружении; должны отличаться и быть
  не короче 32 байт. Не используйте значения из примеров и не храните реальные
  секреты в репозитории.
- `.env` читается при запуске через `loadEnvFile` в `main.ts`. После изменения — перезапустить сервер.

## Работа с базой данных

**Первый запуск на чистой базе:**
- `npm run db:deploy` — применить все миграции.
- `npm run db:generate` — сгенерировать Prisma Client.
- `npm run db:seed` — заполнить тестовыми данными.

**Изменение схемы (новая миграция):**
- 1. Откройте `prisma/schema.prisma`.
- 2. Внесите изменения.
- 3. Создайте и примените миграцию: `npm run db:migrate -- --name describe_your_change`
- `db:migrate` — создаёт новую папку миграции в `prisma/migrations/` и применяет её. Обновляет Prisma Client.
- 4. Проверьте SQL в `prisma/migrations/.../migration.sql`. Убедитесь, что нет потери данных (`DROP COLUMN`, `DROP TABLE`).
- 5. Перезапустите сервер: `npm run start:dev`

**Посмотреть SQL без применения:**
- `npx prisma migrate dev --create-only --name describe_your_change`

**Применение существующих миграций:**
- `npm run db:deploy` — Применяет только уже существующие миграции. Безопасно для продакшена.

**Проверка состояния миграций:**
- `npx prisma migrate status` — Покажет: какие миграции применены, какие — нет.

**Reset базы (только для разработки):**
- `npx prisma migrate reset` — Удаляет всю БД, создаёт заново, применяет все миграции, запускает seed. ВНИМАНИЕ: Все данные теряются.

**Prisma Studio (визуальный редактор БД):**
- `npm run db:studio` — Открывает веб-интерфейс на `http://localhost:5555`. Можно просматривать и редактировать данные.

**Фикстуры (seed) создают:**
- `Users` — 4
- `Categories` — 7
- `Products` — 8
- `ProductImages` — 10
- `Orders` — 4
- `OrderItems` — 4
- `Reviews` — 3
- `Wishlist` — 3
- `Banners` — 4
- После изменения `seed.ts` — просто запустите `db:seed` снова. Он идемпотентный (`upsert`) — не создаёт дубликаты.

**Правила работы с миграциями:**
- Не редактируйте применённые миграции.
- Не используйте `db push`.
- Не используйте `migrate reset` на продакшене.
- Коммитьте `schema.prisma` и новые папки миграций вместе.

## Скрипты

- `npm run start:dev` — Запуск в dev-режиме (watch).
- `npm run start:prod` — Запуск прод-сборки (`dist/main`).
- `npm run build` — Сборка NestJS в `dist/`.
- `npm run format` — Форматирование Prettier.
- `npm run lint` — Проверка oxlint.
- `npm test` — Запуск vitest.
- `npm run db:generate` — Сгенерировать Prisma Client.
- `npm run db:migrate -- --name ...` — Создать новую миграцию.
- `npm run db:deploy` — Применить все миграции.
- `npm run db:seed` — Заполнить БД фикстурами.
- `npm run db:studio` — Открыть Prisma Studio.

## Модели

- `User` — Физлицо или компания. Роли: USER / MANAGER / ADMIN. `password` — хеш.
- `Category` — Дерево категорий. `slug` уникален. `parentId` — подкатегории.
- `Product` — Каталог. Цены в KGS. Флаги `isNew`, `isHit`, `isSale`.
- `ProductImage` — Медиа (IMAGE / VIDEO / PDF). `isMain` — главное фото.
- `Order` — Заказ. Статус, оплата, доставка. Гостевой — `userId = null`.
- `OrderItem` — Позиция. Снимок `productName`, `productSlug`, `unitPrice`.
- `Review` — Отзыв. `@@unique([userId, productId])`.
- `Banner` — Баннер с расписанием показа.
- `Wishlist` — Избранное. `@@unique([userId, productId])`.

## API Endpoints

**Products:**
- `GET /products` — Все товары.
- `GET /products?sale=true` — Со скидкой.
- `GET /products?new=true` — Новинки.
- `GET /products?hit=true` — Хиты.
- `GET /products?category=sofas` — Товары категории (с подкатегориями).
- `GET /products/:id` — По id или slug.
- `POST /products` — Создать.
- `PATCH /products/:id` — Обновить.
- `DELETE /products/:id` — Удалить (204).

**Categories:**
- `GET /categories` — Все категории.
- `GET /categories/:id` — Одна.
- `POST /categories` — Создать.
- `PATCH /categories/:id` — Обновить.
- `DELETE /categories/:id` — Удалить (204).

**Orders:**
- `POST /orders` — Создать заказ.
- `GET /orders` — Все заказы.
- `GET /orders/:id` — Один заказ.

**Banners:**
- `GET /banners` — Активные баннеры.

**Authentication recovery:**

- `POST /auth/forgot-password` — запросить письмо сброса пароля; ответ не раскрывает,
  существует ли аккаунт.
- `POST /auth/reset-password` — установить новый пароль по одноразовому токену.

## Формат ошибок

- `HttpExceptionFilter` возвращает единый JSON:
- `statusCode` — HTTP-код (например, 404).
- `message` — Текст ошибки.
- `path` — URL запроса.
- `timestamp` — Время (ISO).
- Пример: `{ "statusCode": 404, "message": "...", "path": "/products/abc", "timestamp": "..." }`

## Работа с задачами

- `git switch -c feature/task-name`
- `cd api`
- После изменения `schema.prisma`:
- `npm run db:migrate -- --name describe_change`
- `npm run db:generate`
- `npm run build`
- `npm run lint`
- `npm test`

## TASK-16

Для ресурса выберите REST API. Сгенерированный класс entity не создаёт таблицу: источником структуры базы остаётся Prisma-схема.

## Проверка доступа по ролям

Для запуска нужны отдельные `JWT_SECRET` и `JWT_REFRESH_SECRET` в локальном
`.env`. Приложение проверяет, что они заданы, отличаются друг от друга и имеют
длину не менее 32 байт.

Публичные маршруты:
- GET /products
- GET /products/:id
- GET /categories
- GET /categories/:id
- GET /banners
- POST /orders

MANAGER и ADMIN:
- GET /orders
- GET /orders/:id
- PATCH /orders/:id — изменение статуса

Только ADMIN:
- POST/PATCH/DELETE товаров, категорий и баннеров

Без токена защищённые маршруты возвращают 401.
При недостаточных правах — 403.

Роль пользователя читается из базы данных по sub проверенного JWT.
Передача role в теле запроса не изменяет права.

Регистрация и обновление профиля пока не реализованы.
Проверку запрета изменения роли через эти маршруты нужно выполнить
при подключении модуля регистрации и профиля.

## Ограничения запросов авторизации

- `POST /auth/login`: по умолчанию 5 запросов за 60 секунд на IP.
- `POST /auth/register`: по умолчанию 3 запроса за 60 секунд на IP.
- Счётчики login и register независимы.
- Учитываются успешные, неуспешные и невалидные запросы.
- Смена email, username или пароля не сбрасывает счётчик.

Настройки окружения:

- `AUTH_LOGIN_LIMIT` — лимит запросов входа.
- `AUTH_LOGIN_TTL_MS` — интервал входа в миллисекундах.
- `AUTH_REGISTER_LIMIT` — лимит запросов регистрации.
- `AUTH_REGISTER_TTL_MS` — интервал регистрации в миллисекундах.

Значения должны быть положительными безопасными целыми числами.
При отсутствии переменных используются значения по умолчанию.
Некорректные значения останавливают запуск приложения.

После превышения лимита возвращается HTTP 429 в общем формате ошибок API.
Сообщение: `ThrottlerException: Too Many Requests`.
Заголовок `Retry-After` содержит оставшееся время блокировки в секундах.

Длительность блокировки совпадает с TTL соответствующего маршрута
и отсчитывается от запроса, превысившего лимит.

Существующие ограничения остальных маршрутов сохраняются.
После изменения настроек окружения приложение необходимо перезапустить.

Счётчики хранятся в памяти отдельного процесса и сбрасываются при перезапуске.
Для нескольких экземпляров API требуется общий storage.

- Переменные окружения должны быть заданы до запуска приложения.
- Для запуска собранного API с локальным `.env`:
  `node --env-file=.env dist/main.js`.
- После изменения переменных окружения приложение необходимо перезапустить.

## Разрешённые origins задаются переменной `CORS_ORIGINS`:

CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000

Несколько origins разделяются запятыми.
Каждый origin должен содержать протокол HTTP/HTTPS, адрес и при необходимости порт.
Не указывайте путь, завершающий слеш, query-параметры или fragment.

Для production укажите origin вашего frontend, например:
CORS_ORIGINS=https://shop.example.com

Credentials включены. Значение `*` не поддерживается.
Если переменная отсутствует, пуста или содержит некорректный origin,
приложение завершает запуск с ошибкой конфигурации.

После изменения переменной перезапустите API.

## Завершение работы приложения

В приложении включены NestJS shutdown hooks.
При корректном завершении приложения PrismaService вызывает
`$disconnect()` через `onModuleDestroy()`.

Локально остановите API сочетанием Ctrl+C.

Принудительное завершение процесса не гарантирует выполнение shutdown hooks.
