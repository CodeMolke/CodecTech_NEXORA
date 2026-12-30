# Data model and architectural decisions

## Collections

- **users**: id, name, username, email, passwordHash, color, bio, status, createdAt, lastSeen. Unique indexes on id, email, username.
- **sessions**: id (JWT jti), userId, expiresAt (number), expiresDate (BSON Date for MongoDB TTL). Unique id and TTL index, userId lookup.
- **chats**: id, type, dmKey (direct only; unique sparse), members[] (user UUIDs), ownerId (group only), name (group only), readBy (user ID -> timestamp), createdAt, lastActivityAt. Membership/activity index. Direct pair key is sorted IDs to prevent duplicate chats.
- **messages**: id, chatId, senderId, clientId, text, createdAt, editedAt, deleted, replyTo, reactions (user ID -> emoji). Unique (chatId, senderId, clientId) index for retry idempotency; compound (chatId, createdAt, id) for pagination.

```mermaid
erDiagram
 USERS ||--o{ SESSIONS : opens
 USERS }o--o{ CHATS : participates
 CHATS ||--o{ MESSAGES : contains
 USERS ||--o{ MESSAGES : authors
 MESSAGES o|--o{ MESSAGES : replies_to
```

## Flow

1. Express validates registration, hashes password and creates JWT-backed session.
2. Browser sends the HttpOnly cookie on API calls and the Socket.IO handshake.
3. Server validates token/session and checks membership before data access.
4. Message service persists a validated message before fanout.
5. The recipient browser updates conversation state from a socket event. On reconnection the frontend refreshes history.
6. Opening a conversation records read time; receipt events are delivered to current members.
7. Logout removes session and disconnects matching sockets.

Read receipts use latest reading timestamp per member. Presence is in-process and counts socket connections per user. Typing is ephemeral, with frontend expiry. Message history is server-paginated. This is a single-instance architecture; production horizontal scaling requires a shared Socket.IO adapter, presence store, distributed limits and additional operational tests. Local JSON is atomic-file persistence for development only, not a multi-process database.
