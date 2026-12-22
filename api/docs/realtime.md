# Real-time events (WebSocket)

Notifications for staff (Task-221/222) and the support chat (Task-223/224) are
pushed over [Socket.IO](https://socket.io) 4. REST stays the source of truth:
clients **never emit events**; every change (send a message, mark as read) is a
REST call, and the API then broadcasts the result. After a reconnect the client
reloads its state over REST, so no event is lost for good.

## Connection

|                       |                                                                                                                                                                                                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| URL (browser)         | storefront origin, path `/api/socket.io` without a trailing slash (`addTrailingSlash: false`), proxied by Next.js like the REST API; in production the request also passes the same ingress check as REST |
| URL (API)             | `/socket.io`                                                                                                                                                                                              |
| Transport             | WebSocket only (no long-polling)                                                                                                                                                                          |
| Heartbeat             | ping every 25 s, timeout 20 s                                                                                                                                                                             |
| Max frame from client | 4 KB (clients only send the handshake)                                                                                                                                                                    |
| Allowed `Origin`      | `CORS_ORIGINS` (handshakes from other sites are refused)                                                                                                                                                  |

The API keeps rooms in memory and runs as a **single instance**. Running more
than one instance requires a Socket.IO adapter (for example the Postgres or
Redis adapter) so that events reach sockets on every instance.

### Load

- Customers do not connect at all until they open the chat widget and have a
  conversation; the widget disconnects one minute after it is closed.
- Staff pages open one connection per tab; at most 10 sockets per user.
- Events carry only the changed item (one notification, one message).
- The server sends nothing periodically except Socket.IO heartbeats.

## Namespace `/staff`

For ADMIN, MANAGER and WAREHOUSE users.

Handshake: `auth: { token: <access token> }` (the same token as the
`Authorization: Bearer` header). Errors arrive as `connect_error` with
`message`:

| message                | meaning                                                                  |
| ---------------------- | ------------------------------------------------------------------------ |
| `unauthorized`         | no / invalid / expired / refresh token, unknown user or not a staff role |
| `too_many_connections` | the user already has 10 sockets                                          |
| `unavailable`          | the server could not check the token; retry later                        |

The server disconnects the socket when the access token expires
(`disconnect` reason `io server disconnect`). The client refreshes the token
(`POST /auth/refresh`, done by any REST call that gets 401) and reconnects.
Logging out disconnects on the client side.

Rooms: `user:<id>`, `role:<ROLE>`.

### Events

`notification:new` — to the recipient. Also sent when an unread chat
notification is refreshed with a newer message (same `id`, newer `createdAt`):
replace the item instead of adding it.

```json
{
  "id": "uuid",
  "type": "ORDER_CREATED | SUPPORT_CONVERSATION_CREATED | SUPPORT_MESSAGE",
  "entityId": "order or conversation id",
  "data": {
    "customerName": "…",
    "totalAmount": "1500",
    "currency": "KGS",
    "itemsCount": 2
  },
  "readAt": null,
  "createdAt": "2026-12-22T10:00:00.000Z"
}
```

`data` for chat notifications: `{ "visitorName": "…", "preview": "first 120 characters" }`.

`notification:read` — to the user, from another tab or after opening a chat:
`{ "ids": ["uuid"] }` or `{ "all": true }`.

`notification:deleted` — to the user, when history is cleared in another tab:
`{ "ids": ["uuid"] }` or `{ "read": true }` (every read notification).

`support:message` — to ADMIN and MANAGER: `{ "conversationId", "message" }`
(message format below).

`support:conversation` — to ADMIN and MANAGER when a conversation is created,
assigned, closed or reopened: the conversation summary (see
`GET /support/conversations`).

### REST

| Method | Path                                    |                                                                                                                                                                                                     |
| ------ | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/notifications?status=&cursor=&limit=` | own notifications; `{ items, nextCursor, unreadCount }`; limit ≤ 50. `status=unread`: the "New" tab, newest first. `status=read`: the history, most recently read first. Omitted: all, newest first |
| GET    | `/notifications/unread-count`           | `{ count }`                                                                                                                                                                                         |
| PATCH  | `/notifications/:id/read`               | 204                                                                                                                                                                                                 |
| POST   | `/notifications/read-all`               | 204                                                                                                                                                                                                 |
| DELETE | `/notifications/:id`                    | 204; deletes a read notification (unread ones are kept)                                                                                                                                             |
| DELETE | `/notifications/read`                   | `{ count }`; clears the history (all read notifications)                                                                                                                                            |

Who is notified: new order — ADMIN and MANAGER. New conversation — ADMIN and
MANAGER. New customer message — the assigned manager, or ADMIN and MANAGER
while the conversation is unassigned. Each user keeps at most one unread
notification per conversation.

## Namespace `/support`

For storefront customers, in two separate kinds of conversation:

- **Signed in:** `auth: { token: "<access JWT>" }` selects the account's
  conversation (the latest one), on any device. An invalid or expired token
  fails with `unauthorized` (refresh it and reconnect); it never falls back
  to the cookie.
- **Guest:** no token; the httpOnly cookie `support_session` (set by
  `POST /support/conversation`, path `/api`, 30 days) identifies the
  browser's guest conversation. A conversation that belongs to an account is
  never reachable through the cookie, so it stays private after sign-out.

Without a conversation the handshake fails with `connect_error`
`no_conversation`. At most 5 sockets per conversation
(`too_many_connections`).

Room: `conversation:<id>`.

### Events

`support:message` — `{ "conversationId", "message" }` for every new message,
including the visitor's own (other tabs stay in sync).

`support:conversation` — `{ "id", "status": "OPEN | CLOSED" }` when a manager
closes or reopens the conversation.

`support:read` — `{ "conversationId", "managerLastReadAt" }` when a manager
has read the conversation.

Message:

```json
{
  "id": "uuid",
  "conversationId": "uuid",
  "sender": "CUSTOMER | MANAGER",
  "authorName": "Manager display name or null",
  "body": "text, 1–2000 characters",
  "createdAt": "server time, ISO 8601"
}
```

### REST (visitor)

The same two identities: with `Authorization: Bearer` the account's
conversation (an invalid token is `401`, not the guest chat), without it the
cookie's guest conversation.

| Method | Path                                                |                                                                                                              |
| ------ | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| GET    | `/support/conversation`                             | the visitor's conversation with the last 50 messages, or `{ "conversation": null }`                          |
| POST   | `/support/conversation`                             | guest: `{ name, message }`, sets the cookie; signed in: `{ message }`, the account's name is used, no cookie |
| GET    | `/support/conversation/messages?before=<messageId>` | older messages (50 per page)                                                                                 |
| POST   | `/support/conversation/messages`                    | `{ body }`                                                                                                   |
| POST   | `/support/conversation/read`                        | marks manager messages read                                                                                  |

Limits: name 2–60 characters, message 1–2000 characters; 3 new conversations
per 10 minutes and 20 messages per minute per client.

### REST (staff: ADMIN, MANAGER)

| Method | Path                                                 |                                                                              |
| ------ | ---------------------------------------------------- | ---------------------------------------------------------------------------- |
| GET    | `/support/conversations?status=OPEN\|CLOSED&cursor=` | newest activity first, 30 per page                                           |
| GET    | `/support/conversations/:id/messages?before=`        | 50 per page                                                                  |
| POST   | `/support/conversations/:id/messages`                | `{ body }`; the first reply assigns an unassigned conversation to the author |
| POST   | `/support/conversations/:id/read`                    | marks customer messages and the related notifications read                   |
| PATCH  | `/support/conversations/:id`                         | `{ status }` and/or `{ assignedToMe: true }`                                 |

Any ADMIN or MANAGER can read and answer every conversation; the assignment
says who is responsible and who receives the notifications.

Retention of messages and notifications is handled by Task-226.
