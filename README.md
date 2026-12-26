# kareem.video

The website of Kareem Anis, a video editor and colorist, at `https://kareem.video`: a public portfolio, a public page of free downloads, and a private dashboard where the owner changes both without touching code. Content and settings live in Postgres. Uploaded files live in Cloudflare R2.

## What is in it

| Part | Address | What it does |
| --- | --- | --- |
| Portfolio | `/` | The animated one-page site in English and Arabic (the visitor's choice is remembered, and `?lang=ar` or `?lang=en` on a public address selects one): featured cuts that open in a viewer (a cut's own address is `/#cut=<slug>`), services, clients and a contact form. It is drawn from the database, and from built-in content when there is no database. |
| Downloads | `/downloads`, `/downloads/<slug>` | Tools, presets and packs with versions, several files per version and screenshots. Files are handed out through `/api/downloads/file/<fileId>`, which redirects to a short-lived signed link; a visitor whose download is refused is sent back to the page, which says why. The home page shows up to three of them, featured first and then newest, once any is public. |
| Owner dashboard | `/admin` | One owner, one access code, no email sign-in. Sections: Overview, Portfolio, Videos, Images, Categories, Services, Clients, Downloads, Files, Site settings, Security. |

If you are the site's owner, read the [owner guide](docs/OWNER-GUIDE.md).

## Stack

- Next.js 15.5 (App Router, plus `pages/500.tsx`), React 19, TypeScript in strict mode. `@/` is an alias for the repository root.
- Framer Motion, Lenis, Three.js and Tailwind CSS 3 for the interface.
- Postgres 14 or newer (developed and tested on 16) through Drizzle ORM and `postgres` (postgres-js). Migrations are generated with `drizzle-kit`.
- Cloudflare R2 through the AWS S3 SDK.
- Zod for input validation, Vitest for tests.
- Resend's HTTP API for the contact form.
- Deployed on Vercel.

## Folder map

| Path | Contents |
| --- | --- |
| `app/(site)/` | The public pages, including the screen for a missing item. |
| `app/not-found.tsx` | The screen for an address that matches no page. |
| `app/admin/` | The dashboard screens, sign-in and first-time setup. `app/admin/(dashboard)/` holds one folder per section, each with a `loading.tsx`; the Overview is in `(overview)/`, and the two lists with editors under them are in `portfolio/(list)/` and `downloads/(list)/`. |
| `app/api/admin/` | The dashboard API. |
| `app/api/downloads/`, `app/api/contact/` | The public API routes. |
| `pages/500.tsx` | The "Dropped frame" screen shown when a server render fails. |
| `components/`, `providers/` | Interface components: the public site, `components/downloads/` and `components/admin/`. |
| `lib/auth/` | Access code, sessions, trusted devices, lockout. |
| `lib/content/` | Content services (`admin/`), public queries (`public.ts`), validation (`schemas.ts`), default content. |
| `lib/admin/` | Browser-side code of the dashboard: its API client and uploader. |
| `lib/db/` | Drizzle schema, connection, TLS rules, migration runner and seed. |
| `lib/storage/` | R2 client, upload rules, presigned URLs, deletion. |
| `lib/env.ts` | Reads most environment variables (see the table below). |
| `drizzle/` | SQL migrations and their metadata. |
| `scripts/` | Command line tools: migrate, seed, set the access code, apply CORS, generate brand assets, and clear cached content before a build. |
| `tests/` | Unit, integration and HTTP test suites. |
| `middleware.ts` | Turns away requests to `/admin` and `/api/admin` that carry no session cookie. |
| `next.config.mjs` | Security headers, content security policy, image and page cache settings. |

## Running it locally

Use Node.js 22. The project was developed and tested on it, and `package.json` declares no required version. The installed test runner (Vitest) needs 22.12 or newer on the 22 line (it also accepts 24, and 26 or newer); Next.js itself accepts 18.18 or newer.

Install the dependencies:

```bash
npm ci
```

This installs exactly what `package-lock.json` says. When adding or updating a package, pass a date about a week back, `npm install <name> --before=YYYY-MM-DD`, so that very new releases are left out ([why](docs/SECURITY.md#limits-accepted-on-purpose)).

Start the development server:

```bash
npm run dev
```

### Without a database

No environment variables are needed. The public site shows its built-in content at `http://localhost:3000`, `/admin/login` shows "Not connected yet", and sending the contact form fails until `RESEND_API_KEY` is set (the API answers "Email service not configured."; the form shows "Could not send right now. Please email me directly.", or "Could not send right now. Please try again later." when the site shows no email address). The first run downloads the fonts from Google Fonts, so it needs network access.

### Adding a database

1. Create an empty Postgres database (version 14 or newer) on your machine.
2. Copy the example environment file:

```bash
cp .env.example .env.local
```

3. Set `DATABASE_URL` in `.env.local`, for example `postgres://USER:PASSWORD@127.0.0.1:5432/kareemvideo`. TLS is not requested for `localhost` or `127.0.0.1`.
4. Create the tables:

```bash
npm run db:migrate
```

5. Load the default content:

```bash
npm run db:seed
```

6. Set an access code (you are asked to type it twice; at least 8 characters, or 10 if it is only digits):

```bash
npm run admin:set-pin
```

Then start `npm run dev` again and sign in at `http://localhost:3000/admin/login`. To try the first-time setup screen instead, skip step 6, put a value of 24 characters or more in `ADMIN_SETUP_TOKEN` and open `/admin/setup`.

Sign-in works over plain HTTP only on `localhost` and `127.0.0.1`. On any other host name, including a LAN address, the session cookie is marked `Secure` and the browser drops it without HTTPS.

### Adding file storage

Uploads need an S3-compatible service: either a development pair of R2 buckets or a local S3 server. All of `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_BUCKET`, `R2_PRIVATE_BUCKET`, `R2_PUBLIC_BASE_URL` and one of `R2_ACCOUNT_ID` or `R2_ENDPOINT` must be set, or storage counts as not configured. Requests use path-style addressing. With a local server, `R2_PUBLIC_BASE_URL` is usually the server address followed by the public bucket name. Create both buckets, allow anonymous reads on the public one only, and allow browser uploads from your development address:

```bash
npm run r2:cors -- http://localhost:3000
```

This replaces the CORS rules on both buckets, so do not point it at production buckets with only a local address. Restart `npm run dev` after changing R2 variables, because `next.config.mjs` reads them at start.

## Environment variables

Set them in the host's settings for production and in `.env.local` for local work. [.env.example](.env.example) lists them all with comments. [docs/SETUP.md](docs/SETUP.md#4-set-the-variables-in-vercel) says where each value comes from.

"Storage" below means the group that switches file storage on. If any one of its required values is missing, storage is off: uploads are refused, downloads are refused (the API answers "Downloads are not available right now."; a visitor's page says "Downloads are unavailable right now") and uploaded media is not served.

| Name | Required | What it is for | Without it |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes, in production | Postgres connection for content, sessions and settings. | The public site shows built-in content and the dashboard says "Not connected yet". |
| `DIRECT_DATABASE_URL` | Optional | A direct connection used by migrate and seed only. | Migrate and seed use `DATABASE_URL`. |
| `DATABASE_CA_CERT` | Only for a provider with its own certificate authority | The certificate to verify the database against (PEM, or base64 of it). | Connections to such a provider fail certificate verification. |
| `MIGRATE_ON_PREVIEW` | Optional | `1` lets Vercel preview builds run migrate and seed. | Preview builds skip both. |
| `ADMIN_SETUP_TOKEN` | Only while creating or resetting the access code | A secret of 24 characters or more that opens `/admin/setup`. | The setup page is closed. A shorter value counts as unset. |
| `R2_ACCOUNT_ID` | Storage, unless `R2_ENDPOINT` is set | Cloudflare account id; the S3 endpoint is built from it. | Storage is off. |
| `R2_ENDPOINT` | Optional | An explicit S3 endpoint (EU jurisdiction, or a local server). | The endpoint comes from `R2_ACCOUNT_ID`. |
| `R2_ACCESS_KEY_ID` | Storage | R2 API token, key id. | Storage is off. |
| `R2_SECRET_ACCESS_KEY` | Storage | R2 API token, secret. | Storage is off. |
| `R2_PUBLIC_BUCKET` | Storage | Bucket for images and videos shown on the site. | Storage is off. |
| `R2_PRIVATE_BUCKET` | Storage | Bucket for downloadable files. | Storage is off. |
| `R2_PUBLIC_BASE_URL` | Storage | Public address of the public bucket, without a trailing slash. | Storage is off. |
| `R2_KEY_PREFIX` | Optional | A folder name put in front of new object keys. | Keys start at the bucket root. |
| `UPLOAD_MAX_IMAGE_MB` | Optional | Largest image, in units of 1,048,576 bytes. | 25. |
| `UPLOAD_MAX_VIDEO_MB` | Optional | Largest portfolio video. | 2048. |
| `UPLOAD_MAX_DOWNLOAD_MB` | Optional | Largest download file. | 5120. |
| `TRUST_PROXY_HEADERS` | Only when self-hosting behind a proxy | `1` reads visitor addresses from proxy headers. | Off Vercel, visitor addresses are unknown: per-address limits are skipped and only the site-wide ones apply ([Security](docs/SECURITY.md#lockout)). |
| `RESEND_API_KEY` | For the contact form | Sends the form's messages through Resend. | Messages cannot be sent: the API answers "Email service not configured." and the form says it could not send. |
| `CONTACT_INBOX` | Optional | One email address that receives contact form messages. It does not change the email shown on the site. Until the sending domain is verified in Resend it must be the Resend account's own address. | The inbox written in `lib/site.ts`. A malformed value is ignored the same way, with a warning in the server log. |

The code also reads `NODE_ENV`, `NEXT_PHASE`, `VERCEL` and `VERCEL_ENV`. Next.js and Vercel set these; do not set them yourself. On Vercel, "Automatically expose System Environment Variables" must be on, or `VERCEL` and `VERCEL_ENV` are missing.

## npm scripts

`db:migrate`, `db:seed`, `admin:set-pin`, `r2:cors` and the migration step of `vercel-build` read `.env*` files the way Next.js does. Variables already set in the shell win.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server. |
| `npm run build` | Deletes `.next/cache/fetch-cache` (content cached by an earlier build), then runs `next build`. |
| `npm start` | Serves a finished build. |
| `npm run lint` | Runs `next lint`. |
| `npm test` | Runs `vitest run` over `tests/**/*.test.ts`. |
| `npm run db:generate` | Generates a new SQL migration in `drizzle/` from `lib/db/schema.ts`. |
| `npm run db:migrate` | Applies pending migrations. Stops with an error if no database URL is set. On a Vercel preview it does nothing unless `MIGRATE_ON_PREVIEW=1`. |
| `npm run db:seed` | Inserts the default content once. Later runs print "Already seeded." |
| `npm run admin:set-pin` | Sets or resets the access code directly in the database, signs every device out and clears lockouts. Add `-- --stdin` to pipe it in. |
| `npm run r2:cors -- <origin> [<origin> ...]` | Replaces the CORS rules of both buckets. |
| `npm run vercel-build` | Applies migrations and the seed if a database URL is set, deletes `.next/cache/fetch-cache`, then builds. Vercel runs this one. |

Type checking has no script:

```bash
npx tsc --noEmit
```

The icons and social card are regenerated with:

```bash
npx tsx scripts/generate-brand-assets.ts
```

## Tests

```bash
npm test
```

A suite whose requirements are missing is skipped, not failed, so read the summary for skipped tests before treating a run as complete. Export the variables in your shell before running; the tests read them from the process environment.

| Suite | Needs |
| --- | --- |
| `tests/unit/` | Nothing. |
| `tests/integration/` | `DATABASE_URL` on `localhost` or `127.0.0.1`, for a role that may create databases (each suite creates and drops its own). All R2 variables, with the endpoint also local. The suites create the two buckets if needed, write to them and change their CORS rules. |
| `tests/http/` | A running local server, plus `TEST_BASE_URL`, `DATABASE_URL` and `ADMIN_SETUP_TOKEN`, all matching what the server uses. The server needs storage configured, and the content suite expects a migrated and seeded database. |

The HTTP suites delete the access code, sessions, trusted devices and login attempts in the database they are pointed at, and add content. Use a disposable database. With the server already running:

```bash
TEST_BASE_URL=http://localhost:3000 npx vitest run tests/http
```

## Documentation

- [Production setup](docs/SETUP.md): from nothing to a live site, checks after the first deploy, troubleshooting, self-hosting.
- [Architecture](docs/ARCHITECTURE.md): the pieces, the data model, request flows, caching and conventions for contributors.
- [Security](docs/SECURITY.md): what is protected and how, where secrets live, accepted limits, recovery.
- [Owner guide](docs/OWNER-GUIDE.md): how to use the dashboard, task by task.
