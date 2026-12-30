# NEXORA — Realtime Workspace

**Codec Technologies · Project 4 — Real-Time Chat Application**

NEXORA is a complete educational full-stack messaging application with an original responsive React interface, Express REST API, authenticated Socket.IO realtime communication, and MongoDB persistence. A separate, persistent local demo mode is provided so you can run the application before setting up MongoDB.

## 1. Quick start (recommended for first demo)

Install Node.js 20+ (Node.js 22 or 24 recommended), unzip the project, and open its folder in VS Code.

```bash
npm install
npm run demo
```

Open **http://localhost:4000**. The compiled frontend (`dist/`) is included, so no separate build is necessary for the first run.

Click **Sign in as Alex**. Open a second browser profile / incognito window, go to the same address, and select **Sign in as Maya**. Both accounts are in Product Studio and can send actual messages to each other. This is not a static or simulated chat: both accounts connect through the same backend and Socket.IO server. Demo accounts and sample messages are available only in explicit local demo mode.

## 2. Run with MongoDB (internship submission)

### Option A — Local MongoDB / MongoDB Atlas

Copy `.env.example` to `.env`. Configure:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/nexora
MONGODB_DB=nexora
PORT=4000
```

For Atlas, replace the URI with your own authenticated database connection string. Never commit the actual `.env` file.

```bash
npm install
npm run build
npm start
```

Visit http://localhost:4000. Register two separate accounts (different emails/usernames), and start a direct conversation or group. If no MONGODB_URI is set, normal non-demo development mode uses a local persistent JSON store; if MongoDB is configured but unavailable the backend fails visibly rather than silently switching databases.

### Option B — Docker Compose

```bash
docker compose up --build
```

This starts MongoDB 7 and NEXORA, binds the app to localhost:4000, and uses persistent volumes. Register your own accounts. The Compose file is for **local development**, not public production.

### Developer mode

```bash
npm run dev
```

Vite serves React at http://localhost:5173 and proxies API / Socket.IO requests to Express on port 4000.

## 3. Features

- Register, sign in, sign out, edit profile, user directory and availability status
- JWT sessions in HttpOnly SameSite cookies, bcrypt password hashing, server-side session revocation
- Private direct chats and group conversations; group owner rename/add/remove, member leave
- Authenticated realtime Socket.IO messaging, online presence, typing indicators
- Messages persisted in MongoDB (or single-process local JSON development store)
- Reconnect handling, REST fallback for sending, client-generated message idempotency keys
- Message editing/deletion by sender, replies, emoji reactions, unread badges, read receipts
- Conversation and message search, cursor-based older message pagination
- Dark/light theme, mobile inbox/chat navigation, responsive desktop information panel
- Server-side validation, origin checks, membership authorization, request/socket rate limiting, Helmet headers
- Demo data, tests, Docker setup, deploy instructions, data model, API reference and Postman collection

## 4. Technology

| Layer | Technology |
|---|---|
| Frontend | React, Vite, JavaScript, custom responsive CSS, Lucide |
| Backend | Node.js, Express REST API |
| Realtime | Socket.IO (WebSocket and fallback transport) |
| Database | MongoDB native driver; local persistent JSON as dev-only alternative |
| Authentication | JWT, HttpOnly cookies, bcryptjs |
| Validation | Zod |
| Tests | Node.js test runner + actual Socket.IO clients |

## 5. Architecture

```mermaid
flowchart LR
    A[React client A] -->|REST + Cookie| S[Express server]
    B[React client B] -->|REST + Cookie| S
    A <-->|Socket.IO| W[Authenticated realtime server]
    B <-->|Socket.IO| W
    W --> V[Chat service / authorization]
    S --> V
    V --> D[(MongoDB)]
```

Socket.IO uses authenticated user-specific delivery rooms. The server verifies chat membership before reading, sending or typing, and fans out events only to current members of a conversation. Group membership is stored independently of socket connections.

## 6. Folder structure

```
src/                     React app, API client, styling
server/
  index.mjs              application entry point/config
  app.mjs                Express routes, JWT sessions, Socket.IO
  service.mjs            chat and user business logic
  store.mjs              MongoDB and local storage adapters
  validation.mjs         Zod validation and error handling
  seed.mjs               fictional demo workspace
tests/                   automated integration tests
docs/                    architecture, API, deployment, submission docs
dist/                    verified production build
Dockerfile / compose.yaml
.env.example
```

## 7. Tests

```bash
npm test
```

To run the same integration tests against a MongoDB test instance, supply `NEXORA_TEST_MONGODB_URI` in the environment. The test creates and drops its own uniquely named temporary test database. Do not use production credentials for tests.

## 8. Deployment / submission

Suggested repository name: **CodecTech_NEXORA**. The project needs a Node.js host that supports persistent WebSocket connections; do not deploy only the dist folder to Firebase static hosting if you want working authentication and chat. See [deployment guide](docs/DEPLOYMENT.md).

**Important scope:** NEXORA is an educational, single-backend-instance project. It is not end-to-end encrypted, has no file uploads/voice or video calling, and does not include email verification/password recovery. Public deployment requires HTTPS, an authenticated MongoDB instance and unique secrets. Production mode rejects the demo and requires MongoDB. No actual cloud account, credentials, or deployed URL is included.

Demo accounts (fictional):
- alex@nexora.test
- maya@nexora.test
- jordan@nexora.test
- priya@nexora.test
- noah@nexora.test

Demo password: `NexoraDemo2026!` (demo mode only; never use this password in production).
