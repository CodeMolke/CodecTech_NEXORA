# Deployment and security checklist

## Host

Use a Node.js service or container platform with WebSocket support and persistent processes. Deploy UI and API together on the same HTTPS origin. Build command: `npm ci && npm run build`; start command: `npm start`. Dockerfile is also included.

Set:
- NODE_ENV=production
- HOST=0.0.0.0
- PORT=4000 (or platform-assigned port)
- MONGODB_URI=<authenticated MongoDB/Atlas connection string>
- MONGODB_DB=nexora
- JWT_SECRET=<random unique secret of at least 32 characters>
- PUBLIC_ORIGIN=https://your-hostname
- TRUST_PROXY=1 only if deployed behind exactly one trusted reverse proxy

Generate the JWT secret locally. In production use HTTPS and an HTTPS reverse proxy; Secure cookies are enabled by default. Do not use the LOCAL development Compose deployment as a public production server. Never expose MongoDB directly to the internet without authentication and network rules.

## Security and limits

- Password hashing with bcrypt, JWT HS256 with issuer/audience/expiry, persisted session checks and HttpOnly SameSite Strict cookies.
- Origin checks for mutations and socket handshake, request validation, membership checks, message author checks, size limits, REST/socket rate limits, no plaintext password storage.
- Source secrets are not shipped. Use restricted DB credentials, environment variables, backups, and logging monitoring.
- HTTPS protects transport only; database contents are visible to authorized database/server admins. The application does NOT implement end-to-end encryption.
- Educational baseline, not independent security-audited: production deployment requires additional threat modeling, password recovery and email verification if public account signup, abuse moderation, automated dependency updates, backups, and load tests.
- For multiple backend replicas, replace in-process presence/rate limits and Socket.IO routing with shared services; use sticky sessions when polling is enabled. Use MongoDB transactions/atomic conditional updates where cross-document or concurrent invariants must be guaranteed at scale.

## GitHub submission

Create the repository CodecTech_NEXORA, upload the project (exclude node_modules, .env and .data), and use README.md as project documentation. Deploy only when your MongoDB connection and unique secrets have been provisioned.
