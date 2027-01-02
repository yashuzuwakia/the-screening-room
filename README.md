# The Screening Room

A platform for movie lovers to discover what to watch, keep a watchlist, and discuss films. Get a scored recommendation based on your mood, genres, streaming services, and available time.

Monorepo layout: [ARCHITECTURE.md](./ARCHITECTURE.md) (`frontend/` React + Vite, `backend/` Express + Prisma + Postgres).

---

## Prerequisites

- **Node.js** 20+ (LTS recommended)
- **npm** from your Node install (run commands in this project folder; avoid unrelated `npm` on your PATH)
- **Docker Desktop** (or compatible engine) for Postgres when using API mode
- Optional: [TMDB](https://www.themoviedb.org/settings/api) API key (v3)

---

## First-time setup

From the repo root (`the-screening-room/`):

```bash
# 1. Install dependencies (all three package roots)
npm install
npm install --prefix frontend
npm install --prefix backend

# 2. Frontend env
cp frontend/.env.example frontend/.env.local
# Edit frontend/.env.local — see table below

# 3. Backend + database (only if VITE_USE_API=true)
docker compose up -d
cp backend/.env.example backend/.env
# Set TMDB_API_KEY and JWT_SECRET in backend/.env

npm run db:push
```

---

## How to run

| Goal | Command (from repo root) | URLs |
|------|---------------------------|------|
| **UI only** (TMDB in browser or offline catalog) | `npm start` | http://localhost:5173 |
| **UI + API + DB** | `npm run dev` | UI :5173, API :5000, `/api` proxied by Vite |
| **API only** | `npm run dev:api` | http://localhost:5000/api |
| **Production build** | `npm run build` | Output in `frontend/dist/` |
| **Preview production build** | `npm run preview` | Vite preview server |

### Database

| Command | What it does |
|---------|----------------|
| `npm run db:up` | Start Postgres (`docker compose up -d`) |
| `npm run db:push` | Apply `backend/prisma/schema.prisma` to the DB |
| `npm run db:generate` | Regenerate Prisma client after schema edits |
| `npm run db:studio` | Open Prisma Studio (edit users, promote admin, etc.) |

### Lint

```bash
npm run lint
```

### Windows (PowerShell)

Use `;` instead of `&&` between commands, or run each line separately:

```powershell
cd backend; npm run db:push
```

---

## Environment variables

### Frontend (`frontend/.env.local`)

| Variable | Required | Purpose |
|----------|----------|---------|
| `VITE_USE_API` | No | `true` = auth, watchlist, server recommendations, community via `/api` |
| `VITE_TMDB_API_KEY` | No* | TMDB in the browser when API mode is off |
| `VITE_WATCH_REGION` | No | Default country for streaming (e.g. `US`) |
| `VITE_API_URL` | No | Empty in dev (Vite proxy); set in production if API is on another host |

\* With `VITE_USE_API=true`, TMDB is normally called from the **backend** (`TMDB_API_KEY` in `backend/.env`).

### Backend (`backend/.env`)

| Variable | Required | Purpose |
|----------|----------|---------|
| `DATABASE_URL` | Yes (API mode) | Postgres connection string (matches `docker-compose.yml` by default) |
| `JWT_SECRET` | Yes (API mode) | Signs login tokens |
| `TMDB_API_KEY` | Strongly recommended | Discover, details, recommendations |
| `CLIENT_ORIGIN` | Yes | CORS — default `http://localhost:5173` |
| `BREVO_API_KEY` and `AUTH_EMAIL_FROM` | For account email | Server-only Brevo key and verified sender email address |
| `GOOGLE_CLIENT_ID` | For Google sign-in | Google OAuth Web client ID. Add the frontend URL under Authorized JavaScript origins. |

See [backend/README.md](./backend/README.md) for API routes.

---

## Accounts, admin access and the database

### Where can I see my database?

Start in the project root, the folder containing `docker-compose.yml`. Check which environment you are using before editing a user.

| Environment | Where to look |
|---|---|
| Local app | With `VITE_USE_API=true` and an empty `VITE_API_URL` in `frontend/.env.local`, Vite forwards requests to the local backend. Check the host in `backend/.env` → `DATABASE_URL`. The Docker default is `localhost:5432/moviematch`. |
| Live app | Vercel serves the frontend. Render runs the API. Open the [Supabase dashboard](https://supabase.com/dashboard), select the project used by the Render service, then open **Table Editor → public → users**. See the [Supabase database guide](https://supabase.com/docs/guides/database/overview). |

A local website can still use a remote API or database. Check for environment overrides before making changes. Keep connection strings, passwords, reset links and API keys private.

**Local database browser** — Start Docker Desktop, then run these commands from the project root.

```sh
npm run db:up
npm run db:studio
```

Open the URL printed by Prisma Studio and select **User**. Filter by the full email address. Studio uses the backend’s configured database. Stop Studio with Ctrl+C. For a new installation, complete the setup above first.

The app manages its own accounts in `public.users`. Supabase Authentication has a separate user list. Prisma Studio shows models such as **User**, **Rating** and **WatchlistItem**. For playlists and Spotlight articles, use the **SQL Editor** in Supabase or a local PostgreSQL client to inspect `library_private.playlists` and `library_private.articles`.

### Make a user an admin

**From the website** — Sign in as an existing admin and open **Profile → Open dashboard → Users**. Search for the full email, check the account and choose **Make admin**. Confirm the email in the prompt. To revoke access, choose **Remove admin**. You cannot change your own role. Ask the affected person to refresh their profile or sign in again.

Use the database instructions below for the first admin or to recover access.

**Live website shortcut** — Open the [Supabase SQL Editor](https://supabase.com/dashboard/project/_/sql/new) and select the project used by Render. If you see the organization page, open the project first. Choose **SQL Editor → New query** in the project sidebar. With [Explorer preview](https://supabase.com/blog/explorer-and-notebooks-investigations-your-team-can-rerun) enabled, choose **Explorer** and the Postgres database instead. Use the lookup and grant statements below, one at a time, clicking **Run** for each. This works without editing a table cell. If the editor is missing or read-only, ask the Supabase project owner to run the grant.

The person needs a verified account in the target database. Give this role only to someone you trust with Discover curation, Spotlight publishing, comment moderation and account deletion. An app admin role grants no Supabase or Render dashboard access.

1. Confirm the person's email and environment. In Prisma Studio, open **User** and check that `emailVerifiedAt` has a value.
2. Set **role** to `admin` and save. To revoke access, set it back to `user`. Keep at least one trusted administrator.
3. Ask the person to sign out and back in to refresh the interface. Check **Spotlight → Write an article** or **Profile → Discover**. The backend checks the current database role on protected requests.

**SQL alternative** — In the Supabase SQL Editor, replace the example email and run this read-only lookup first. Verify the result identifies exactly one intended account.

```sql
SELECT id, email, display_name, role, email_verified_at
FROM public.users
WHERE email = 'person@example.com';
```

Run only the statement for the change you intend. Replace both placeholders using the lookup result. Check the returned row. If no row comes back, recheck the project, ID, email, verification and current role.

**Grant admin access**

```sql
UPDATE public.users SET role = 'admin'
WHERE id = 'account-id' AND email = 'person@example.com'
  AND email_verified_at IS NOT NULL AND role = 'user'
RETURNING id, email, role;
```

**Revoke admin access**

```sql
UPDATE public.users SET role = 'user'
WHERE id = 'account-id' AND email = 'person@example.com' AND role = 'admin'
RETURNING id, email, role;
```

### How do I sign in locally if I forgot my password?

Use the reset page for the database that holds the account. With the default Docker setup, a live account and a local account are separate even if they use the same email address.

- **Live account** — Use [Forgot password on the live site](https://the-screening-room-nu.vercel.app/forgot-password). For a Google-only account, choose Google on the [live sign-in page](https://the-screening-room-nu.vercel.app/login).
- **Local account** — Look up the email in Prisma Studio. If there is no matching row, create a test account at [local sign-in](http://localhost:5173/login) after configuring email below. Verify the account using the email link.
- **Google-only local account** — A blank `passwordHash` with a linked **GoogleIdentity** means the account uses Google. Set `GOOGLE_CLIENT_ID` in `backend/.env`, authorize `http://localhost:5173` as a JavaScript origin for that Google web client, restart the backend and use Google sign-in.

**Local email recovery**

1. Set `CLIENT_ORIGIN=http://localhost:5173`, `BREVO_API_KEY` and `AUTH_EMAIL_FROM` in `backend/.env`. Use a Brevo API key and a verified sender address. If you use a different frontend port, match it in `CLIENT_ORIGIN`. Keep these credentials out of frontend files and Git.
2. Start the database with `npm run db:up`, then start or restart both servers with `npm run dev`. Check [local email configuration](http://localhost:5000/api/auth/password-reset/config). `emailConfigured: true` means both email settings are present. Delivery also depends on the provider accepting them.
3. Open [local Forgot password](http://localhost:5173/forgot-password), enter your account email and select **Request reset link**. Open the email on the computer running the app. The link should point to your local frontend.
4. Choose a new password of at least eight characters and at most 72 UTF-8 bytes. The link expires after 60 minutes by default. A successful reset invalidates earlier sessions and other reset links. Sign in again.

If the email never arrives, check spam, the account’s sign-in method, the sender configuration and backend delivery logs. The request page gives the same response for unknown addresses. The local app needs working email delivery for password resets. The database stores a one-way password hash. Never paste a password into `passwordHash` or copy production credentials into a test account.

---

## Routes (frontend)

```text
/                 Home
/discover       Browse (?tab=action&sort=rating)
/find             Wizard (Surprise Me skips genre → platforms)
/results          Match + passes / already seen
/watchlist
/community
/profile        Edit profile, watch country, already seen list
/login            Register / login (API mode)
/forgot-password  Request a password reset email
/verify-email     Confirm ownership of the signup email
/admin/discover   Admin: hide/search titles (admin only)
/movie/:id
```

---

## Recommendation pipeline (summary)

```text
Preferences → TMDB discover (with runtime/platform filters) → score → top 10
```

Scoring: `frontend/src/services/recommendationEngine.js` (offline) and matching logic in `backend/`. Offline catalog: `frontend/src/data/fallbackMovies.js`.

**Results extras (when using the app):**

- **`excludeIds`** — passed, already seen, recent picks for same wizard combo
- **`/api/seen`** — account sync for “I’ve seen it”
- **`?resume=1`** — Home “View results” keeps the same top pick

---

## Project structure

```text
frontend/src/     React UI, hooks, TMDB client fallback
backend/src/      Express routes + services + Prisma
docker-compose.yml  Postgres 16
```

Deeper breakdown: [ARCHITECTURE.md](./ARCHITECTURE.md).

---

Movie data and images from [TMDB](https://www.themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB.
