# Local Development

## Prerequisites

- Node.js 22+ and npm 10+
- PostgreSQL 15+ (local Postgres or Supabase)

## Setup

1. Install all workspace dependencies from the repository root:

   ```bash
   npm install
   ```

2. Build the shared package so `server` and `web` can resolve `@clinic/shared`:

   ```bash
   npm run build -w shared
   ```

3. Copy the environment templates and fill in your local values:

   ```bash
   cp server/.env.example server/.env
   cp web/.env.example web/.env.local
   ```

## Running locally

Start both the Express API (`http://localhost:4000`) and the Next.js web app (`http://localhost:3000`):

```bash
npm run dev
```

The Next.js server proxies `/api/*` requests to `API_URL` (`http://localhost:4000` by default). Visit `http://localhost:3000` to verify the `/api/health` check succeeds.

## Useful scripts

Run from the repository root:

- `npm run build` — build `shared`, `server`, and `web`
- `npm run typecheck` — run TypeScript type-checking across all workspaces
- `npm run lint` — run ESLint across all workspaces
- `npm run test` — run Vitest tests in `server`
