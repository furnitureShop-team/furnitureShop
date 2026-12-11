#!/usr/bin/env bash
# Deploy status in Telegram.
#   notify-telegram.sh start             -> sends a new message, prints message_id
#   notify-telegram.sh update <msg_id>   -> edits the message (deploy in progress)
#   notify-telegram.sh finish <msg_id>   -> edits the message with the final result
#
# Env: TG_TOKEN, TG_CHAT, SITE_URL, COMMIT_MSG, RUN_URL,
#      S_GUARD, S_BACKEND, S_FRONTEND, S_BUILD, S_DEPLOY (job results)
#
# Never fails the job: every Telegram request is bounded by a timeout and
# errors only print a warning.
set -uo pipefail

mode="${1:-}"
message_id="${2:-}"

if [[ -z "${TG_TOKEN:-}" || -z "${TG_CHAT:-}" ]]; then
  echo "Telegram is not configured, skipping"
  exit 0
fi

esc() { sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }

icon() {
  case "$1" in
    success) echo "✅" ;;
    failure) echo "❌" ;;
    cancelled) echo "⛔️" ;;
    skipped) echo "⏭" ;;
    running) echo "⏳" ;;
    *) echo "▫️" ;;
  esac
}

commit="$(printf '%s' "${COMMIT_MSG:-manual run}" | head -n1 | cut -c1-120 | esc)"
sha="${GITHUB_SHA:0:7}"

case "$mode" in
  start)
    header="🚀 <b>Деплой запущен</b>"
    S_GUARD=success S_BACKEND=running S_FRONTEND=running S_BUILD=pending S_DEPLOY=pending
    ;;
  update)
    header="🚀 <b>Деплой на сервер…</b>"
    S_DEPLOY=running
    ;;
  finish)
    if [[ "${S_DEPLOY:-}" == "success" ]]; then
      header="✅ <b>Деплой прошёл успешно</b>"
    else
      header="❌ <b>Деплой не прошёл</b>"
    fi
    ;;
  *)
    echo "usage: $0 start|update|finish [message_id]" >&2
    exit 1
    ;;
esac

text="${header}

<b>Коммит:</b> <code>${sha}</code> ${commit}
<b>Автор:</b> ${GITHUB_ACTOR}

$(icon "${S_GUARD:-}") Проверка источника (PR)
$(icon "${S_BACKEND:-}") Backend: тесты и линт
$(icon "${S_FRONTEND:-}") Frontend: тесты и сборка
$(icon "${S_BUILD:-}") Сборка Docker-образов
$(icon "${S_DEPLOY:-}") Деплой: бэкап → миграции → запуск"

if [[ "$mode" == "finish" && "${S_DEPLOY:-}" == "success" ]]; then
  text="${text}

🌐 ${SITE_URL}"
fi
text="${text}

<a href=\"${RUN_URL}\">Логи в GitHub Actions</a>"

api="https://api.telegram.org/bot${TG_TOKEN}"

# POST JSON from stdin to a Bot API method, at most ~10s per attempt.
telegram() {
  curl -sS --connect-timeout 5 --max-time 10 --retry 1 --retry-max-time 20 \
    -X POST "$api/$1" -H 'Content-Type: application/json' -d @- ||
    echo "WARNING: Telegram $1 failed" >&2
}

send_new() {
  jq -n --arg chat "$TG_CHAT" --arg text "$text" \
    '{chat_id: $chat, text: $text, parse_mode: "HTML", disable_web_page_preview: true}' |
    telegram sendMessage |
    jq -r '.result.message_id // empty' 2>/dev/null
}

if [[ "$mode" == "start" || -z "$message_id" ]]; then
  id="$(send_new)"
else
  ok="$(jq -n --arg chat "$TG_CHAT" --arg text "$text" --argjson mid "$message_id" \
    '{chat_id: $chat, message_id: $mid, text: $text, parse_mode: "HTML", disable_web_page_preview: true}' |
    telegram editMessageText |
    jq -r '.ok' 2>/dev/null)"
  id="$message_id"
  [[ "$ok" == "true" ]] || id="$(send_new)"
fi

if [[ -n "${GITHUB_OUTPUT:-}" && -n "$id" ]]; then
  echo "message_id=$id" >> "$GITHUB_OUTPUT"
fi
exit 0
