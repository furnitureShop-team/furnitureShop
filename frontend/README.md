# Баха — фронтенд мебельного магазина

## Поиск товаров (Task-210)

Лупа в шапке открывает окно поиска на компьютере и нижнюю панель на телефоне.
Поле получает фокус автоматически. Окно закрывается кнопкой, нажатием на фон
или Escape; фокус возвращается на лупу. Анимация окна и фона выполнена средствами
Tailwind: появление — 50 мс, закрытие — 80 мс. При уменьшенной анимации эффекты
отключаются. Поддерживаются русский, кыргызский и английский языки и обе темы.

В окне отображается до пяти товаров с изображением, названием, категорией и
ценой. Совпадения в названии подсвечиваются. Запрос выполняется после паузы
300 мс при вводе (debounce); предыдущий запрос отменяется, устаревший ответ
не заменяет новые результаты. Кнопка «Показать все результаты» отображается
только при найденных товарах. Enter открывает страницу результатов.

Страница `/[locale]/search?q=...`, например `/ru/search?q=диван`, показывает
количество совпадений, карточки товаров и пагинацию. На ней поиск отправляется
кнопкой «Найти» или Enter. Запрос, категория, флаги и размер страницы сохраняются
в URL при переходах по страницам, перезагрузке и смене языка. Новый запрос
сбрасывает номер страницы на первый. Очистка возвращает обычный каталог
с сохранёнными фильтрами. Старые ссылки `/catalog?search=...` перенаправляются
на страницу поиска.

Поисковый текст после удаления пробелов по краям должен содержать от 2 до 100
символов Unicode. Один символ показывает подсказку под полем и не отправляется
в API. Начальное состояние, загрузка, отсутствие результатов и ошибки различаются.
HTTP 400, HTTP 429, сетевые и серверные ошибки имеют отдельные сообщения и
повтор запроса; при HTTP 429 учитывается `Retry-After` без автоматических повторов.

Параметр интерфейса `q` передаётся в публичный API как `search`. Браузер использует
`/api/products`, серверный helper — настроенный backend origin. Поисковые запросы
выполняются с `no-store`; обычный каталог сохраняет ревалидацию раз в 60 секунд.
Данные открытой страницы поиска автоматически не опрашиваются повторно.

Проверки выполняются из папки `frontend`:

```sh
npm run format:check
npm run lint
npx tsc --noEmit --incremental false
npm test
npm run build
npm run test:e2e
```

### Именование тестов

- Node (`node:test`) — `test/*.test.ts` и `test/*.test.mjs` непосредственно в каталоге `test/`, запуск через `npm run test:node`.
- Vitest — `test/**/*.test.tsx` для тестов с JSX и `test/**/*.vitest.ts` для тестов без JSX, запуск через `npm run test:ui`. Новые файлы обнаруживаются автоматически, в том числе во вложенных каталогах. Каталог `test/e2e/` исключён.
- Playwright — `test/e2e/**/*.spec.ts`, запуск через `npm run test:e2e` после production-сборки.

Команда `npm test` последовательно запускает Node и Vitest. Соблюдайте указанные шаблоны имён, чтобы каждый файл запускался подходящим тестовым раннером.

Node-тест API-прокси в `npm test` по умолчанию запускает отдельный dev-сервер.
Если dev-сервер проекта уже работает, используйте production-режим этого теста
в PowerShell:

```powershell
$env:TASK_171_PRODUCTION_IMAGE_TEST = '1'
try { npm test } finally { Remove-Item Env:TASK_171_PRODUCTION_IMAGE_TEST }
npm run build
$env:PLAYWRIGHT_CHROMIUM_CHANNEL = 'chrome'
npm run test:e2e
```

Повторная обычная сборка восстанавливает конфигурацию после сборки с тестовыми
адресами API. Для Playwright нужен установленный Chromium (`npx playwright install
chromium`) либо Chrome с указанной переменной. Браузерные тесты используют
изолированный API без изменения рабочей БД. Поиск покрыт Node-тестами URL и API,
тестами компонентов `test/storefront-search.test.tsx` и браузерными сценариями
`test/e2e/storefront-search.spec.ts`.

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
  `API_URL_SERVER`, снимая префикс.
- `SSR_API_URL` и `SSR_CATALOG_SECRET` включают отдельный серверный канал каталога.
  В production Compose это `http://api:3001` и одинаковый приватный секрет
  (не менее 32 байт) у Next.js и API. Они читаются при запуске запросов и не
  передаются в build args или `NEXT_PUBLIC_*`. Также нужен `INGRESS_SHARED_SECRET`.
  Без обеих SSR-переменных локальная разработка использует прежний маршрут.
  Неполная или некорректная SSR-конфигурация вызывает ошибку.
  С доверенного ingress передаётся только проверенный одиночный `X-Real-IP`;
  cookie, Authorization и клиентские forwarded-заголовки не копируются в SSR.
  API выделяет отдельную квоту `60 запросов / 60 секунд` на посетителя и обработчик
  для публичных товаров, категорий и баннеров. Квота браузерных запросов отдельная.
  Для SSR-канала используется `no-store`, чтобы заголовки посетителя не попадали
  в общий Next.js Data Cache. React request memoization сохраняется.
- `PUBLIC_API_URL` — публичный HTTP(S) origin изображений, совпадающий со значением
  в API. Если переменная пуста или отсутствует, используется `API_URL_SERVER`.
  `remotePatterns` разрешает `/static/**` на публичном origin и
  `https://images.unsplash.com`. Внутренний адрес API отдельно не разрешается,
  если публичный origin отличается.
- `INGRESS_SHARED_SECRET` — приватное значение для проверки входящих `/api`
  запросов. В development его можно оставить пустым. При заданном значении
  dev-прокси требует совпадающий заголовок, иначе возвращает `404`.
- `.env.local` не коммитится. После изменения переменных перезапустите dev-сервер.

## Скрипты

Корзина отображает названия товаров на языке страницы (RU/KY/EN). Для
авторизованного пользователя используются переводы из ответа cart API;
гостевые товары запрашиваются с `locale` через публичный products API.
Пустой или отсутствующий перевод использует русское название, как в каталоге.
При смене языка повторно загружаются актуальные гостевые товары; устаревший
ответ не заменяет результат нового запроса. ID, количество и цены не зависят
от языка. Ошибка загрузки сохраняет позиции корзины и позволяет повторить запрос.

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

В [production Compose](../deploy/docker-compose.prod.yml) nginx публикует
HTTP(S) на портах 80 и 443. Next.js, NestJS и PostgreSQL доступны внутри
Docker-сети. Порты сервисов 3000, 3001 и 5432 на хосте не публикуются.

- Витрина на `SITE_DOMAIN`: клиент → nginx на домене витрины → Next.js →
  nginx на API-домене → NestJS для браузерного `/api`. Next.js снимает префикс `/api`.
- SSR-каталог: клиент → nginx → Next.js → `http://api:3001` внутри Compose-сети.
- Публичный API на `API_DOMAIN`: клиент → nginx на API-домене → NestJS.
  Этот маршрут обслуживает REST и файлы под `/static/**`.

В Compose `API_URL_SERVER` задаётся как `https://${API_DOMAIN}` для rewrite
Next.js; SSR-каталог использует runtime `SSR_API_URL`. API использует публичный origin в `PUBLIC_API_URL`
для ссылок на загруженные файлы. Настройки Next Image в этом развёртывании
используют `API_URL_SERVER` как значение по умолчанию для `PUBLIC_API_URL`.
Для production-сборки frontend Deploy использует `API_DOMAIN` из GitHub
Actions. Согласуйте его со значением на сервере.

При ручном запуске выполните `npm ci`, задайте `API_URL_SERVER` и
`PUBLIC_API_URL`, затем выполните `npm run build`. Сборщику нужен доступ к
API для предрендеринга и к Google Fonts для получения Inter. Запустите
`npm run start` с теми же origin и заданным `INGRESS_SHARED_SECRET`. При
смене любого из origin повторите сборку и запустите её с новыми значениями.
Rewrite и правила оптимизации изображений записываются при сборке.

### Доверенный ingress

Следуйте [конфигурации nginx](../deploy/nginx/default.conf.template) из того же deployment. На входе
витрины nginx удаляет клиентские `Forwarded` и `X-Forwarded-For`,
перезаписывает `X-Forwarded-Host` и `X-Forwarded-Proto` и задаёт
`X-Real-IP` из адреса непосредственного TCP-соединения. nginx сам
устанавливает `X-Ingress-Proxy-Secret` из своего `INGRESS_SHARED_SECRET`.
Next.js принимает для `/api` запрос с совпадающим секретом, переносит
единственный валидный `X-Real-IP` в `X-Forwarded-For` и удаляет
`X-Real-IP` и `X-Ingress-Proxy-Secret` перед rewrite. Отсутствие или
несовпадение секрета даёт HTTP 503 в production.

На обоих доменах nginx удаляет `X-SSR-Catalog-Secret` и `X-SSR-Client-IP`.
На API-домене nginx удаляет `Forwarded`, `X-Real-IP` и
`X-Ingress-Proxy-Secret`. Для внешнего недоверенного соединения nginx
сам формирует `X-Forwarded-*`. Для запроса от доверенного hop, например
от Next.js на пути через API-домен, nginx сохраняет и дополняет
forwarded-цепочку.

Разрешайте сетевой доступ к origin Next.js только от ingress. Ограничьте
доступ к NestJS необходимыми сервисами и доверенными прокси. Для Express
укажите в `TRUST_PROXY` адреса фактических доверенных hops или выделенные
CIDR. Конфигурация nginx и Compose задают доверие ко всей
Docker-подсети. Эти настройки предполагают изолированную сеть с доверенными
участниками. После изменения DNS, NAT, сети или добавления CDN проверьте,
какой TCP-адрес видит nginx при входе снаружи и при повторном вызове из
Next.js. По возможности ограничивайте доверие адресами реальных прокси.
На витрине `X-Real-IP` сейчас берётся у непосредственного peer, поэтому
добавление прокси перед nginx требует заново проверить определение IP.

Задайте один случайный `INGRESS_SHARED_SECRET` для nginx и Next.js через
закрытый серверный `.env` или хранилище секретов. Держите его вне Git,
`NEXT_PUBLIC_*`, клиентского кода, аргументов сборки и логов. При ротации
согласованно обновите значения и перезапустите оба сервиса. Ротация секрета
сама по себе не требует пересборки frontend.

В тестовом развёртывании проверьте оба публичных маршрута. После исчерпания
квоты запросов входа с одного наблюдаемого адреса ожидается HTTP 429, а со
второго адреса доступна независимая квота. Локальный integration test
в Backend CI проверяет путь через Next.js с тестовым ingress. Поведение
nginx и сетевой доступ к приватным портам проверяет Docker CI ingress-тест.

В production Next Image блокирует загрузку с локальных и приватных IP, даже
если URL совпадает с `remotePatterns`. Чтобы оптимизировать изображения backend,
Next.js должен видеть у origin `PUBLIC_API_URL` публичные IP-адреса и иметь
доступ к `/static/**` на этом origin. URL медиа, в том числе из
`PUBLIC_API_URL` и `DEMO_ASSET_BASE_URL`, должны совпадать с этим протоколом,
хостом и портом. Доверенный ingress должен обеспечить доступность API и статики
и ограничить прямой доступ к сервисам. Конкретные адреса и сетевые правила
зависят от инфраструктуры.

Главная страница приводит абсолютные HTTP(S) URL баннеров к каноническому виду
с сохранением query-параметров. Локальные пути и URL, совпадающие с
`images.remotePatterns`, используют оптимизацию Next.js. Остальные допустимые
URL браузер загружает напрямую. Изображения баннеров из `PUBLIC_API_URL`
с путём `/static/**` используют оптимизатор. Старые внешние изображения, которые
не совпадают с разрешёнными шаблонами, продолжают загружаться напрямую.
Такая загрузка зависит от доступности источника, политики CSP и hotlink-защиты. HTTP-изображения на HTTPS-странице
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

## Public image origin (Task-171)

`API_URL_SERVER` is the internal backend origin for server requests and `/api`
rewrites. `PUBLIC_API_URL` is the public asset origin and must match the backend
value. When omitted, it falls back to `API_URL_SERVER`.

```dotenv
API_URL_SERVER=http://api:3001
PUBLIC_API_URL=https://api.shop.example
```

Configure both values before building and retain the same values when starting
the production server. Changing either origin requires a new build. The public
origin must serve `/static/` and be reachable from the browser and Next.js.
Private IP optimization remains enabled only in development; do not disable
that production protection to use an internal API address for public images.

Product images in the catalogue, cart, details and admin previews are loaded
directly from their stored URLs (`unoptimized`). This preserves existing image
URLs when the API and public asset origins differ, without adding old or internal
hosts to the Image Optimizer allowlist. The original URL must remain reachable
from the browser; moving the asset server still requires keeping old URLs
reachable or a separate data migration. Product previews trade Next.js resizing
and caching for compatibility. Banner optimization and its legacy fallback are
unchanged.

Docker builds accept an optional `PUBLIC_API_URL` build argument in addition to
`API_URL_SERVER`; keep the same values at runtime. Production image compatibility
is covered by the frontend CI regression using
`TASK_171_PRODUCTION_IMAGE_TEST=1` with `test/api-proxy.integration.test.mjs`.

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

## Тема витрины и layout (Task-179)

Синхронный скрипт в `<head>` применяет сохранённую тему до первого
отображения страницы. Если выбор отсутствует или хранилище недоступно,
используется системная настройка.

Иконка переключателя выбирается через CSS по `data-storefront-theme`
на `<html>`. Серверная и первоначальная клиентская разметка содержат обе
иконки, поэтому отображение не зависит от задержки гидратации React.
Провайдер отвечает за переключение, сохранение выбора и синхронизацию.

Страницы витрины используют общий storefront layout. Административные
страницы, включая склад, используют собственный layout.

Старые адреса /ru/warehouse, /ky/warehouse и /en/warehouse перенаправляются
через proxy с кодом 308 на локализованный /admin/warehouse.
Query-параметры сохраняются.

`npm test` запускает проверки компонентов и layout.
`npm run test:e2e` после production-сборки проверяет иконки до гидратации,
переключение темы, сохранение выбора и отсутствие ошибок гидратации.

## Навигация сотрудников (Task-208)

На витрине ADMIN, MANAGER и WAREHOUSE используют одну ссылку на панель
управления. Для ADMIN и MANAGER она открывает /admin, а для WAREHOUSE
ведёт сразу на /admin/warehouse. Оба адреса сохраняют текущий язык.

В нижней части административного меню находится ссылка «В магазин».
Она открывает главную страницу текущего языка и сохраняет сессию.
В мобильном меню переход также закрывает боковую панель.

Отдельный пункт склада остаётся внутри административного меню
для ролей, которым он доступен.

`test/staff-navigation.test.tsx` проверяет роли, переводы, гостевой режим
и действия компонентов. Production-сценарии
`test/e2e/staff-navigation.spec.ts` проверяют переходы между витриной и панелью
для трёх ролей и языков на компьютере и телефоне, сохранение сессии
и отсутствие выхода или полной перезагрузки страницы.
