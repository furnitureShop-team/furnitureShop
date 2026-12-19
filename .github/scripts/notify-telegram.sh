#!/usr/bin/env bash
# Deploy status in Telegram.
#   notify-telegram.sh start             -> sends a new message, prints message_id
#   notify-telegram.sh update <msg_id>   -> edits the message (deploy in progress)
#   notify-telegram.sh finish <msg_id>   -> edits the message with the final result
#
# Env: TG_TOKEN, TG_CHAT, TG_THREAD (optional: topic id in a forum group),
#      SITE_URL, COMMIT_MSG, RUN_URL, S_GUARD, S_BUILD, S_DEPLOY (job results)
#
# TG_CHAT of a group is negative, of a supergroup it starts with -100. If the
# group was upgraded to a supergroup, the message is sent to the new id and a
# warning asks to update the TELEGRAM_CHAT_ID secret.
#
# Never fails the job: every Telegram request is bounded by a timeout, and an
# error is shown as a workflow warning with Telegram's own description.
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
    S_GUARD=success S_BUILD=running S_DEPLOY=pending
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

$(icon "${S_GUARD:-}") PR смержен, тесты бэка и фронта прошли
$(icon "${S_BUILD:-}") Сборка Docker-образов
$(icon "${S_DEPLOY:-}") Деплой: бэкап → миграции → запуск"

if [[ "$mode" == "finish" && "${S_DEPLOY:-}" == "success" ]]; then
  text="${text}

🌐 ${SITE_URL}"
fi
text="${text}

<a href=\"${RUN_URL}\">Логи в GitHub Actions</a>"

api="https://api.telegram.org/bot${TG_TOKEN}"
chat="$TG_CHAT"
# workflow warnings go to the job log even from inside $(...)
exec 3>&1
warn() { echo "::warning::$*" >&3; }

# Calls a Bot API method with a JSON body and prints the response. On an error
# prints Telegram's description as a workflow warning and returns 1. A group
# that became a supergroup is retried once with its new id.
telegram() { # method json
  local response description new_chat
  response="$(curl -sS --connect-timeout 5 --max-time 10 --retry 1 --retry-max-time 20 \
    -X POST "$api/$1" -H 'Content-Type: application/json' -d "$2" 2>&1)" || {
    warn "Telegram $1: request failed: ${response//$TG_TOKEN/***}"
    return 1
  }
  if [[ "$(jq -r '.ok' <<<"$response" 2>/dev/null)" == true ]]; then
    printf '%s' "$response"
    return 0
  fi
  new_chat="$(jq -r '.parameters.migrate_to_chat_id // empty' <<<"$response" 2>/dev/null)"
  if [[ -n "$new_chat" && "$chat" != "$new_chat" ]]; then
    warn "Telegram: the group became a supergroup, set the TELEGRAM_CHAT_ID secret to $new_chat"
    chat="$new_chat"
    telegram "$1" "$(jq -c --arg chat "$chat" '.chat_id = $chat' <<<"$2")"
    return
  fi
  description="$(jq -r '.description // empty' <<<"$response" 2>/dev/null)"
  warn "Telegram $1 failed: ${description:-${response//$TG_TOKEN/***}} (chat $chat)"
  return 1
}

# message fields shared by sendMessage and editMessageText
body() { # extra-jq-filter
  jq -nc --arg chat "$chat" --arg thread "${TG_THREAD:-}" --arg text "$text" \
    '{chat_id: $chat, text: $text, parse_mode: "HTML", disable_web_page_preview: true}
     + (if $thread != "" then {message_thread_id: ($thread | tonumber)} else {} end)'"$1"
}

send_new() {
  telegram sendMessage "$(body '')" | jq -r '.result.message_id // empty'
}

id=""
if [[ "$mode" != "start" && "$message_id" =~ ^[0-9]+$ ]]; then
  if telegram editMessageText "$(body " + {message_id: $message_id} | del(.message_thread_id)")" >/dev/null; then
    id="$message_id"
  fi
fi
[[ -n "$id" ]] || id="$(send_new)"

if [[ -n "${GITHUB_OUTPUT:-}" && -n "$id" ]]; then
  echo "message_id=$id" >> "$GITHUB_OUTPUT"
fi
exit 0
