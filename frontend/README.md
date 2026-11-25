# Баха — фронтенд мебельного магазина

- Каталог, карточки товаров, корзина.
- Языки: русский, кыргызский, английский.

## Быстрый запуск

- `cd frontend`
- `npm ci`
- Создать `.env.local`:
- `NEXT_PUBLIC_API_URL=http://localhost:3001`
- `npm run dev`

- Сайт: `http://localhost:3000` (открыть `/ru`, `/ky` или `/en`).
- API должен быть запущен на `http://localhost:3001`.

## Требования

- Поддерживаемая версия Node.js для установки: `>=24.22.2 <25`.
- Рекомендуемая версия для разработки и CI: `24.22.2`, закреплённая в корневом `.nvmrc`.
- npm

## Стек

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Zustand, next-intl, Axios.

## Переменные окружения (.env.local)

- `NEXT_PUBLIC_API_URL` — URL бэкенда (по умолчанию `http://localhost:3001`).
- `.env.local` не коммитится (в `.gitignore`). После изменения — перезапустить сервер.

## Скрипты

- `npm run dev` — Запуск dev-сервера с hot-reload.
- `npm run build` — Сборка для production.
- `npm run start` — Запуск прод-сборки (после build).
- `npm run lint` — Проверка кода ESLint.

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
- `src/proxy.ts` — Middleware локализации.
- `public/` — Логотип и статика.

## Работа с фронтендом

**Страницы:**
- `src/app/[locale]/page.tsx` — Главная.
- `src/app/[locale]/catalog/page.tsx` — Каталог.
- `src/app/[locale]/catalog/[id]/page.tsx` — Карточка.
- `src/app/[locale]/cart/page.tsx` — Корзина.

**Локализация:**
- Тексты — в `src/messages/ru.json`, `ky.json`, `en.json`.
- При добавлении нового текста — добавьте ключ во все три файла.
- Иначе при переключении языка будет ошибка `MISSING_MESSAGE`.
- Для навигации — `Link` из `@/i18n/navigation` (сохраняет язык).

**API (`src/lib/serverApi.ts`):**
- `getProducts(filters?)` — принимает `sale`, `new`, `hit`, `category`.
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
