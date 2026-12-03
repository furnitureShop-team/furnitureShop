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
- `src/lib/serverApi.ts` обращается к origin `API_URL_SERVER`. Браузерный клиент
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

В [production Compose](../deploy/docker-compose.prod.yml) Caddy публикует
HTTP(S) на портах 80 и 443. Next.js, NestJS и PostgreSQL доступны внутри
Docker-сети. Порты сервисов 3000, 3001 и 5432 на хосте не публикуются.

- Витрина на `SITE_DOMAIN`: клиент → Caddy на домене витрины → Next.js →
  Caddy на API-домене → NestJS. Next.js снимает префикс `/api` при rewrite.
- Публичный API на `API_DOMAIN`: клиент → Caddy на API-домене → NestJS.
  Этот маршрут обслуживает REST и файлы под `/static/**`.

В Compose `API_URL_SERVER` задаёт, куда Next.js отправляет серверные запросы
и rewrite. `PUBLIC_API_URL` задаёт публичный origin, по которому NestJS
формирует ссылки на загруженные файлы. Оба значения выводятся из
`API_DOMAIN`, например `https://api.shop.example.test` для витрины
`https://shop.example.test`. Для production-сборки frontend Deploy использует
значение `API_DOMAIN` из GitHub Actions. Согласуйте его со значением на
сервере. При смене `API_URL_SERVER` пересоберите frontend, поскольку
rewrite и правила оптимизации изображений записываются при сборке.
Сборщику также нужен доступ к Google Fonts для получения Inter.

### Доверенный ingress

Следуйте [Caddyfile](../deploy/Caddyfile) из того же deployment. На входе
витрины Caddy удаляет клиентские `Forwarded` и `X-Forwarded-For`,
перезаписывает `X-Forwarded-Host` и `X-Forwarded-Proto` и задаёт
`X-Real-IP` из адреса непосредственного TCP-соединения. Caddy сам
устанавливает `X-Ingress-Proxy-Secret` из своего `INGRESS_SHARED_SECRET`.
Next.js принимает для `/api` запрос с совпадающим секретом, переносит
единственный валидный `X-Real-IP` в `X-Forwarded-For` и удаляет
`X-Real-IP` и `X-Ingress-Proxy-Secret` перед rewrite. Отсутствие или
несовпадение секрета даёт HTTP 503 в production.

На API-домене Caddy удаляет `Forwarded`, `X-Real-IP` и
`X-Ingress-Proxy-Secret`. Для внешнего недоверенного соединения Caddy
сам формирует `X-Forwarded-*`. Для запроса от доверенного hop, например
от Next.js на пути через API-домен, Caddy сохраняет и дополняет
forwarded-цепочку.

Ограничьте доступ к origin Next.js сетевым доступом от ingress. Для Express
укажите в `TRUST_PROXY` адреса фактических доверенных hops или выделенные
CIDR. Caddy использует свой список `trusted_proxies`. Текущий Caddyfile
доверяет `private_ranges`, а Compose задаёт Express доверие ко всей
Docker-подсети. Эти настройки предполагают изолированную сеть с доверенными
участниками. После изменения DNS, NAT, сети или добавления CDN проверьте,
какой TCP-адрес видит Caddy при входе снаружи и при повторном вызове из
Next.js. По возможности ограничивайте доверие адресами реальных прокси.
На витрине `X-Real-IP` сейчас берётся у непосредственного peer, поэтому
добавление прокси перед Caddy требует заново проверить определение IP.

Задайте один случайный `INGRESS_SHARED_SECRET` для Caddy и Next.js через
закрытый серверный `.env` или хранилище секретов. Держите его вне Git,
`NEXT_PUBLIC_*`, клиентского кода, аргументов сборки и логов. При ротации
согласованно обновите значения и перезапустите оба сервиса. Ротация секрета
сама по себе не требует пересборки frontend.

В тестовом развёртывании проверьте оба публичных маршрута. После исчерпания
квоты запросов входа с одного наблюдаемого адреса ожидается HTTP 429, а со
второго адреса доступна независимая квота. Локальный integration test
в Backend CI проверяет путь через Next.js с тестовым ingress. Поведение
Caddy и сетевой доступ к приватным портам проверяйте отдельно.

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
