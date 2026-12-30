# NEXORA API Reference

Base: `http://localhost:4000/api`. JSON requests use Content-Type: application/json. Authentication uses a signed JWT in an HttpOnly cookie set by registration/login. Cookie must be sent with subsequent requests; do not store JWT in localStorage or inject it into frontend code.

## Authentication and users

| Method | Endpoint | Request | Access |
|---|---|---|---|
| GET | /health | — | Public |
| GET | /meta | — | Public |
| POST | /auth/register | name, username, email, password | Public |
| POST | /auth/login | email, password | Public |
| POST | /auth/logout | — | Session revoked |
| GET | /me | — | Auth |
| PATCH | /me | name, bio, status | Auth/own |
| GET | /users?q=maya | search query | Auth |

## Conversations and messages

| Method | Endpoint | Request | Access |
|---|---|---|---|
| GET | /chats | — | Own conversations |
| POST | /chats | {type:"direct",userId} or {type:"group",name,memberIds} | Auth |
| PATCH | /chats/:id | name | Group owner |
| POST | /chats/:id/members | userId | Group owner |
| DELETE | /chats/:id/members/:userId | — | Owner or member leaving; owner cannot leave |
| GET | /chats/:id/messages | optional before cursor, q search | Member |
| POST | /chats/:id/read | — | Member |
| POST | /messages | chatId, clientId, text, optional replyTo | Member |
| PATCH | /messages/:id | text | Author/member |
| DELETE | /messages/:id | — | Author/member |
| POST | /messages/:id/reactions | emoji | Member |

IDs use UUIDs. Message text is limited to 4,000 characters; group membership is limited to 20. An optional cursor returned in nextCursor retrieves older messages; most recent page has at most 50 messages. Group additions allow current members to view existing history. Message deletion retains a deleted marker but clears the text and reactions.

## Socket.IO

Same origin as the REST API. Session cookie is validated during handshake and protected event handlers. The server associates the socket with authenticated user and session rooms.

Client -> server:
- `message:send`: {chatId, clientId, text, replyTo?}. Ack {ok:true,data:message} or {ok:false,error}.
- `typing`: {chatId,active}. Ack {ok:true,data:{ok:true}} or error.

Server -> authorized clients:
- `message:new`, `message:update`: sanitized message object
- `chat:changed`: {chatId}; refresh conversation metadata
- `chat:removed`: {chatId}
- `chat:read`: {chatId,userId,readAt}
- `typing`: {chatId,userId,active}
- `presence`: {userId,online,lastSeen}
- `profile:changed`: public user object

Send retries reuse clientId to avoid duplicate messages. No unauthenticated event handler can read chat payloads. Presence and directory are available to authenticated users. On logout the server deletes the session and disconnects sockets associated with it.

## Status codes

200 successful, 201 created, 400 validation failure, 401 unauthenticated, 403 forbidden, 404 missing/inaccessible resource, 409 conflict, 413 payload too large, 429 rate limited, 500 unexpected error. Errors are returned as {error:"message"}.
