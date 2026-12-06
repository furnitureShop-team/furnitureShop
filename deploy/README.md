# Production deploy

Деплой запускает `.github/workflows/deploy.yml` после merge PR из `dev` в
`master`. Workflow собирает образы, копирует эту папку в `/opt/furnitureshop`
и вызывает `deploy.sh` с тегом коммита.

## Схема

- Витрина на `SITE_DOMAIN`: клиент → nginx → Next.js → nginx на API-домене →
  NestJS. Next.js снимает префикс `/api` при rewrite.
- Публичный API на `API_DOMAIN`: клиент → nginx → NestJS. Этот маршрут
  обслуживает REST и файлы под `/static/**`.

Наружу открыты только порты 80 и 443 nginx. Next.js, NestJS и PostgreSQL
доступны только внутри Compose-сети `172.28.0.0/24`. nginx получает адреса
`frontend` и `api` через DNS Docker (`127.0.0.11`) с `valid=10s`, поэтому
пересозданные контейнеры и rollback подхватываются без перезапуска nginx.
После запуска приложения и после rollback `deploy.sh` дополнительно делает
`nginx -s reload`.

## Доверенный ingress

Правила совпадают с описанием в `frontend/README.md` (Task-175), роль ingress
выполняет nginx из [default.conf.template](nginx/default.conf.template).

На домене витрины nginx:

- удаляет клиентские `Forwarded` и `X-Forwarded-For`;
- перезаписывает `X-Forwarded-Host` и `X-Forwarded-Proto`;
- задаёт `X-Real-IP` из адреса TCP-соединения (`$remote_addr`);
- сам устанавливает `X-Ingress-Proxy-Secret` из `INGRESS_SHARED_SECRET`,
  клиентское значение не передаётся.

Next.js принимает `/api` только с совпадающим секретом, переносит
`X-Real-IP` в `X-Forwarded-For` и удаляет `X-Real-IP` и секрет перед rewrite.

На API-домене nginx удаляет `Forwarded`, `X-Real-IP` и
`X-Ingress-Proxy-Secret`. Для внешнего соединения `X-Forwarded-For`
заменяется адресом клиента. Для запросов из Compose-сети
(`TRUSTED_PROXY_CIDR`, по умолчанию `172.28.0.0/24`) цепочка сохраняется и
дополняется: так NestJS видит IP клиента витрины, когда Next.js ходит в API
через публичный домен. Запрос Next.js на `API_DOMAIN` возвращается на сервер
и приходит в nginx с адреса шлюза Docker, который входит в эту же подсеть.
Express доверяет той же подсети через `TRUST_PROXY`.

Эти настройки предполагают, что в Compose-сети работают только наши сервисы.
Если перед nginx появится CDN или другой прокси, `$remote_addr` станет его
адресом: тогда нужно настроить `real_ip_from` для этого прокси и заново
проверить определение IP.

`INGRESS_SHARED_SECRET` хранится только в серверном `.env`. При ротации
обновите значение и перезапустите `frontend` и `nginx`:
`./dc up -d --force-recreate frontend nginx`. Пересборка не нужна.

## Проверка в CI

Job `Ingress rate limits (nginx)` в `docker-ci.yml` запускает
[ci/ingress-rate-limit.sh](ci/ingress-rate-limit.sh): production Compose,
настоящий nginx с тестовым сертификатом и четыре клиента с разными IP в
отдельной сети. Скрипт проверяет:

- после исчерпания квоты входа с одного IP приходит 429, у второго IP своя
  квота, отдельно для витрины (`/api/auth/login`) и API-домена (`/auth/login`);
- поддельные `X-Forwarded-For`, `X-Real-IP`, `Forwarded` и
  `X-Ingress-Proxy-Secret` от клиента не меняют IP, который видит API;
- `frontend:3000` и `api:3001` недоступны снаружи Compose-сети;
- после пересоздания `api` с новым IP nginx продолжает отвечать без reload.

Локально, при собранных образах `furnitureshop-{api,api-migrate,frontend}:ci`:

```bash
bash deploy/ci/ingress-rate-limit.sh
```

## Сбои при деплое

`deploy.sh`: pull → бэкап БД → миграции → сертификат → запуск → health check.

- **Сертификат.** Действующий сертификат не удаляется. Если nginx уже
  запущен, новый выпускается через webroot без остановки сайта. certbot
  заменяет файлы lineage `furnitureshop` только после успешного выпуска, и
  `deploy.sh` проверяет, что сертификат действителен и покрывает оба домена.
  При ошибке nginx продолжает работать со старым сертификатом.
- **Первый переход с Caddy.** Caddy останавливается только перед standalone-
  выпуском сертификата или запуском nginx. При любой ошибке после этого
  (сертификат, запуск контейнеров, health check) nginx останавливается, а
  Caddy запускается снова. Контейнер Caddy удаляется только после успешного
  health check.
- **Миграции** выполняются до остановки прокси. Ошибка миграции оставляет
  работать текущую версию.
- **Health check.** Если сайт или API не отвечают 200, приложение
  откатывается на предыдущий тег из `.release`. Миграции не откатываются,
  бэкап лежит в `backups/`.
