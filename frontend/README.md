# Баха — фронтенд мебельного магазина

- Каталог, карточки товаров, корзина.
- Языки: русский, кыргызский, английский.

## Быстрый запуск

- `cd frontend`
- `npm ci`
- `cp .env.example .env.local` — пример задаёт `API_URL_SERVER=http://localhost:3001`.
- `npm run dev`

- Сайт: `http://localhost:3000` (открыть `/ru`, `/ky` или `/en`).
- API должен быть доступен по адресу `API_URL_SERVER`.

Если политика выполнения PowerShell блокирует `npm.ps1`, используйте `npm.cmd`.

## Требования

- Поддерживаемая версия Node.js для установки: `>=24.22.2 <25`.
- Рекомендуемая версия для разработки и CI: `24.22.2`, закреплённая в корневом `.nvmrc`.
- `engine-strict=true` применяет указанный диапазон при `npm ci`.
- npm

## Стек

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Zustand, next-intl, Axios.

## Переменные окружения (.env.local)

- `API_URL_SERVER` — серверный HTTP(S) origin backend. Если переменная пуста
  или отсутствует, используется `http://localhost:3001`. Укажите origin без
  пути и завершающего `/`.
- `src/lib/serverApi.ts` обращается к backend напрямую. Браузерный клиент
  использует относительный `/api`, а rewrite Next.js передаёт запрос на
  `API_URL_SERVER`, снимая префикс. `remotePatterns` для Next Image разрешает
  `/static/**` на том же протоколе, хосте и порту, а также `https://images.unsplash.com`.
- `INGRESS_SHARED_SECRET` — приватное значение для проверки входящих `/api`
  запросов. В development его можно оставить пустым. При заданном значении
  dev-прокси требует совпадающий заголовок, иначе возвращает `404`.
- `.env.local` не коммитится. После изменения переменных перезапустите dev-сервер.

## Скрипты

- `npm run dev` — Запуск dev-сервера с hot-reload.
- `npm run build` — Сборка для production.
- `npm run start` — Запуск прод-сборки (после build).
- `npm run lint` — Проверка кода ESLint.

## Расписание баннеров

В админской форме и таблице даты показаны в часовом поясе браузера. Таблица
форматирует даты по выбранному языку интерфейса. Пустая дата оставляет границу
показа открытой. Форма отправляет даты в UTC и сохраняет точность неизменённых
дат. Несуществующее или повторяющееся местное время при переводе часов нужно
заменить однозначным временем при вводе новой даты.

При новом серверном запросе главная страница запрашивает актуальный список
баннеров без кеширования ответа. Запросы каталога сохраняют свою политику кеша.
Уже открытая страница использует полученный список до нового серверного запроса.

## Production-запуск

1. Выполните `npm ci`. Задайте `API_URL_SERVER` и выполните `npm run build`.
   API должен быть доступен сборщику для запросов при предрендеринге. Сборке
   также нужен доступ к Google Fonts для получения Inter.
2. Запустите `npm run start` с тем же `API_URL_SERVER` и заданным
   `INGRESS_SHARED_SECRET`. Серверные запросы читают адрес при загрузке модуля
   в запущенном процессе. Rewrite записывается при сборке, настройки изображений
   используются при сборке и при работе оптимизатора. При смене `API_URL_SERVER`
   выполните повторную production-сборку и запустите её с новым значением.
3. Пропускайте браузерные запросы через доверенный HTTPS ingress. На входе
   обязательно удаляйте клиентские `X-Forwarded-*` (включая `X-Forwarded-Host`,
   `X-Forwarded-Proto`, `X-Forwarded-For`), `X-Real-IP`, `Forwarded` и
   `X-Ingress-Proxy-Secret`. Затем ingress сам устанавливает нужные заголовки
   из проверенной конфигурации и наблюдаемого IP клиента. `X-Forwarded-Host`
   задаёт доверенный публичный хост сайта, `X-Forwarded-Proto` — фактическую
   схему внешнего запроса на доверенной точке завершения TLS, `X-Real-IP` —
   наблюдаемый IP клиента. `X-Ingress-Proxy-Secret` должен совпадать со значением
   `INGRESS_SHARED_SECRET` у Next.js.

Ограничьте прямой сетевой доступ к origin Next.js доверенным ingress, а к
backend — необходимыми сервисами и доверенными прокси. Next.js формирует
`X-Forwarded-For` только из валидного `X-Real-IP`, удаляет недоверенное значение
и снимает оба служебных заголовка перед обращением к backend. Без правильного
секрета браузерный `/api` получает `503`. При смене секрета обновите ingress и
перезапустите Next.js с новым значением. Пересборка для смены секрета не нужна.
В `TRUST_PROXY` backend укажите только доверенные адреса или CIDR на пути к API.

В production Next Image блокирует загрузку с локальных и приватных IP, даже
если URL совпадает с `remotePatterns`. Чтобы оптимизировать изображения backend,
Next.js должен видеть у origin `API_URL_SERVER` публичные IP-адреса и иметь
доступ к `/static/**` на этом origin. URL медиа, в том числе из
`PUBLIC_API_URL` и `DEMO_ASSET_BASE_URL`, должны совпадать с этим протоколом,
хостом и портом. Доверенный ingress должен обеспечить доступность API и статики
и ограничить прямой доступ к сервисам. Конкретные адреса и сетевые правила
зависят от инфраструктуры.

Главная страница приводит абсолютные HTTP(S) URL баннеров к каноническому виду
с сохранением query-параметров. Локальные пути и URL, совпадающие с
`images.remotePatterns`, используют оптимизацию Next.js. Остальные допустимые
URL браузер загружает напрямую. Если origin загруженного баннера из `PUBLIC_API_URL`
отличается от `API_URL_SERVER` и URL не совпадает с другим разрешённым шаблоном,
баннер также загружается напрямую. Такая загрузка зависит от доступности
источника, политики CSP и hotlink-защиты. HTTP-изображения на HTTPS-странице
могут быть заблокированы или запрошены по HTTPS браузером.

Для сопоставления с `images.remotePatterns` используется внутренний
`hasRemoteMatch` Next.js и тип `RemotePattern`. При обновлении Next.js повторно
проверьте импорт и соответствие правил фактической конфигурации оптимизатора.

## Структура

- `src/app/[locale]/` — Страницы.
- `src/components/` — UI-компоненты.
- `src/widgets/` — Крупные блоки.
- `src/store/` — Zustand.
- `useCartStore.ts` — Корзина (localStorage) и единственный хук `useCartHydrated`.
- `src/i18n/` — Языки.
- `routing.ts`, `request.ts`, `navigation.ts`.
- `src/messages/` — ru.json, ky.json, en.json.
- `src/lib/serverApi.ts` — Запросы к API.
- `src/lib/format.ts` — usePriceFormatter.
- `src/types/` — product, category, banner.
- `src/axios.ts` — HTTP-клиент.
- `src/proxy.ts` — проверка `/api` и middleware локализации.
- `public/` — Логотип и статика.

## Работа с фронтендом

**Страницы:**
- `src/app/[locale]/page.tsx` — Главная.
- `src/app/[locale]/catalog/page.tsx` — Каталог.
- `src/app/[locale]/catalog/[id]/page.tsx` — Карточка.
- `src/app/[locale]/cart/page.tsx` — Корзина.
- `src/app/[locale]/checkout/page.tsx` — Оформление заказа (`/checkout`).
- `src/app/[locale]/forgot-password/page.tsx` — Запрос письма и проверка кода восстановления.
- `src/app/[locale]/reset-password/page.tsx` — Установка нового пароля.

**Локализация:**
- Тексты — в `src/messages/ru.json`, `ky.json`, `en.json`.
- При добавлении нового текста — добавьте ключ во все три файла.
- Иначе при переключении языка будет ошибка `MISSING_MESSAGE`.
- Для навигации — `Link` из `@/i18n/navigation` (сохраняет язык).

**API (`src/lib/serverApi.ts`):**
- `getProductsPage(filters?)` — возвращает `{data, total, page, limit, totalPages}`.
  Поддерживает `sale`, `new`, `hit`, `categoryId`, `categorySlug`, `page`, `limit`.
- `getProducts(filters?)` — принимает те же фильтры и возвращает массив `data`.
- `getProductById(id)`.
- `getCategories()`.
- `getActiveBanners()`.

**Формат цены (`src/lib/format.ts` — `usePriceFormatter`):**
- `ru` / `ky` → `28 000 сом`.
- `en` → `KGS 28,000`.
- Почему вручную валюту: Chrome не знает валюту `ky` → fallback на `en`. Ручная валюта решает проблему Hydration.

**Корзина:**
- `useCartStore.ts` — Zustand + `localStorage`.
- `useCartHydrated` из `@/store/useCartStore` — общий хук состояния гидратации для Header и страницы корзины. При серверном рендеринге возвращает `false`, на клиенте отслеживает начало и завершение гидратации.

## Authentication recovery (Task-151)

Failed access-token refresh expires the session and redirects to the login
route for the active locale.

AuthProvider connects recovery to Next.js router.replace, avoiding a full
document reload while the application is mounted. Before the router is
available, recovery retains a browser-navigation fallback.

The validated returnTo parameter includes the current pathname, query and
fragment. The location is read when refresh fails, so navigation during a
pending request does not restore an outdated destination.

Successful refresh retries the protected request. Concurrent 401 responses
continue to share one refresh attempt.

Existing locale-switch query preservation and Task-131 cart recovery remain
covered by their regression tests.

After the client returns from login, AuthProvider restores the exact validated
fragment for that recovery destination. This avoids a Next.js 16 route-cache
case that appends the initial page fragment twice, without reloading the document
or changing unrelated navigation.

Browser regression tests use the production build and an isolated API fixture:

```sh
npx playwright install chromium
npm run build
npm run test:e2e
```

The tests cover Russian, Kyrgyz and English URLs and assert that the complete
return URL is unchanged after successful login and no document reload occurs.
To use an installed Chrome instead of bundled Chromium, set
`PLAYWRIGHT_CHROMIUM_CHANNEL=chrome`. The test server uses port 3100 by default;
set `AUTH_RECOVERY_TEST_PORT` to use a different port.
