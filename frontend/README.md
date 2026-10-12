# Баха — Furniture Store Frontend

Furniture catalog, product pages, and shopping cart. The interface supports Russian, Kyrgyz, and English.

Built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Zustand, next-intl, and Axios.

## Setup

Requires Node.js 20.9+ and npm.

From the project root, open the frontend folder and install dependencies:

```bash
cd frontend
npm install
```

Create a `.env.local` file inside `frontend`:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001
```

This is the store API URL. If omitted, it defaults to `http://localhost:3001`. The API must be running and accessible to load products, categories, and banners.

Start the development server:

```bash
npm run dev
```

Open http://localhost:3000. Russian is the default language.

Restart the development server after changing `.env.local`.

## Commands

- `npm run dev` — start the development server.
- `npm run lint` — check the code with ESLint.
- `npm run build` — create a production build.
- `npm run start` — run the production build after `npm run build`.

## Project Structure

```text
src/
├── app/[locale]/   # App Router pages: home, catalog, product, cart
├── components/     # UI components
├── widgets/        # Larger page sections
├── store/          # Zustand cart persisted in localStorage
├── i18n/           # Language and navigation configuration
├── messages/       # Translations: ru, ky, en
├── lib/api.ts      # API requests
├── axios.ts        # HTTP client configuration
└── types/          # Data types
public/             # Static assets and logos
```

## Frontend Development

Edit pages in `src/app/[locale]`, shared components in `src/components`, and styles in `src/app/globals.css`.

Add new text to all three language files in `src/messages`. Use `Link` from `@/i18n/navigation` to preserve the selected language when navigating.

Add API requests to `src/lib/api.ts` and cart logic to `src/store/useCartStore.ts`.

---

# Баха — фронтенд мебельного магазина

Каталог мебели, страницы товаров и корзина. Интерфейс поддерживает русский, кыргызский и английский языки.

Стек: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Zustand, next-intl и Axios.

## Установка и запуск

Требуются Node.js 20.9+ и npm.

Из корня проекта перейдите в папку фронтенда и установите зависимости:

```bash
cd frontend
npm install
```

Создайте файл `.env.local` в папке `frontend`:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001
```

Это адрес API магазина. Если переменная не задана, используется `http://localhost:3001`. Для загрузки товаров, категорий и баннеров API должен быть запущен и доступен по этому адресу.

Запустите сервер разработки:

```bash
npm run dev
```

Откройте http://localhost:3000. По умолчанию используется русский язык.

После изменения `.env.local` перезапустите сервер разработки.

## Команды

- `npm run dev` — запуск для разработки.
- `npm run lint` — проверка кода ESLint.
- `npm run build` — сборка для production.
- `npm run start` — запуск готовой сборки после `npm run build`.

## Структура проекта

```text
src/
├── app/[locale]/   # Страницы App Router: главная, каталог, товар, корзина
├── components/     # Компоненты интерфейса
├── widgets/        # Крупные блоки страниц
├── store/          # Корзина на Zustand с сохранением в localStorage
├── i18n/           # Настройка языков и навигации
├── messages/       # Переводы: ru, ky, en
├── lib/api.ts      # Запросы к API
├── axios.ts        # Настройка HTTP-клиента
└── types/          # Типы данных
public/             # Статические файлы и логотипы
```

## Работа с фронтендом

Страницы редактируются в `src/app/[locale]`, общие компоненты — в `src/components`, стили — в `src/app/globals.css`.

Новые тексты добавляйте в файлы всех трёх языков в `src/messages`. Для переходов между страницами используйте `Link` из `@/i18n/navigation`, чтобы сохранять выбранный язык.

Запросы к серверу добавляйте в `src/lib/api.ts`, логику корзины — в `src/store/useCartStore.ts`.