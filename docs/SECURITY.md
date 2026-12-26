# Security

## The model

There is one owner. Signing in takes one secret, the access code (called `pin` in the code and API, though any characters are allowed). There are no user accounts, no email, no password reset link and no second factor. Whoever knows the code, holds a live session cookie or holds a configured setup token controls the site's content. So does anyone who can write to the database.

Visitors never sign in. They can read published content, download published files and send the contact form.

## The access code

- 8 to 128 characters, and at least 10 if it is only digits. A single repeated character, a straight ascending or descending run and a short list of common values are refused.
- Stored only as a scrypt hash (N = 131072, r = 8, p = 1) with a random 16 byte salt, in `admin_credentials`. If the parameters in the code are raised, the hash is upgraded at the next sign-in.
- Changing it needs the current code, signs out every other session, forgets every other trusted device and replaces your own session cookie.

## Sessions and cookies

- The session token is 32 random bytes. The database stores only its SHA-256.
- A session ends 7 days after it was created, or after 24 hours without use, or when revoked. Activity is recorded at most every five minutes.
- The session cookie is `__Host-ka_session`: `HttpOnly`, `Secure`, `SameSite=Strict`, path `/`. On plain HTTP at `localhost` or `127.0.0.1` it is `ka_session` without `Secure`.
- A second cookie, `__Host-ka_device` (400 days), marks a browser that has signed in before. It grants no access. It only decides which lockout counter applies. At most 20 such devices are kept.
- The owner can list active sessions and sign out any of them or all others. "Sign out everywhere else" also forgets other trusted devices and replaces your own session cookie; the new session ends when the old one would have, and its cookie lasts only that long. Changing the access code starts a new 7 days.
- When a session has ended, the dashboard sends the owner back to the screen they asked for after sign-in. The path comes from a request header the middleware always overwrites and is limited to addresses inside `/admin`.
- Dashboard API requests that change something must come from the same origin: the `Origin` header must match the host, or be absent with `Sec-Fetch-Site: same-origin`.

## Lockout

The window is 15 minutes. A refused attempt is not recorded, so retrying does not extend the lock.

| Who is trying | Locked after |
| --- | --- |
| A trusted device (sign-in, code change) | 5 failures from that device since its last success |
| Any other browser (sign-in, code change) | 5 failures from that address since its last success, or 20 failures in total across all addresses and devices |
| Setup with the token | 5 failed setup attempts from that address |

While sign-in is paused for a browser, the public `GET /api/admin/auth/session` tells that browser how long is left (`retryAfterSeconds`). Asking records nothing.

The total limit means that someone guessing from many addresses also locks out unknown browsers. A trusted device is not affected by it, and `npm run admin:set-pin` clears the failures.

The client address is used only when the host is known to set it: on Vercel (`VERCEL` present) or with `TRUST_PROXY_HEADERS=1`. It is then taken from `x-vercel-forwarded-for`, `x-real-ip` or `x-forwarded-for`, in that order. Counters treat an IPv6 /64 as one address.

Otherwise the address is unknown, so that nobody can dodge a limit by writing these headers. Per-address limits are then skipped, not shared by everyone:

| What | Limit when the address is unknown |
| --- | --- |
| Sign-in or code change from a browser that has not signed in before | 20 failures in total |
| The same from a trusted device | 5 failures from that device, as usual |
| Setup with the token | 20 failed setup attempts in total |
| Contact form | Only the 60 per hour total |
| Downloads | Only the site-wide limits, and every download is counted, not once per hour |

`GET /api/admin/system/health` (signed in) reports `clientAddress` as `seen` or `unknown` for that request, and **System status** on the Security page shows it as **Visitor addresses**, with a warning when unknown.

## The setup token

`ADMIN_SETUP_TOKEN` (at least 24 characters) enables `POST /api/admin/auth/setup`. A caller who has it can set a new access code **whether or not one already exists**, which also signs out every session, and is signed in. It exists for the first setup and for recovery. Remove it and redeploy as soon as you have used it. The health check reports `setupTokenPresent`, and the public `/api/admin/auth/session` reports `setupEnabled`, so anyone can see when it is left configured.

## Storage: what is public and what is private

**Public bucket:** portfolio videos and images, preview images, screenshots, client logos, the hero picture. Anyone with the address can read them, **including files that belong to drafts or hidden categories**, from the moment they are uploaded. The address contains a random identifier, so it is hard to guess, but it is not access controlled. Do not upload anything confidential. Removed files may remain for a while in caches, including the image optimiser's, which keeps results for up to 31 days.

**Private bucket:** download files. They are reachable only through signed URLs, issued to visitors for published files (5 minutes) and to the signed-in owner. A signed URL works for anyone who has it until it expires.

A signed download answers `Cache-Control: private, no-store`.

A refused download answers 404, 429 or 503 as JSON. A browser following the link gets a 303 to the site's own download page instead, with one of three fixed reasons (`rate`, `gone`, `down`) in the address; the page address comes from the database, not from the request.

The dashboard's **Allow uploads from this site** button and its API accept only `https://kareem.video` and the address the owner is on, so a session alone cannot open the buckets to another site. The `r2:cors` script accepts any origin.

The R2 keys are server side only. The token should be limited to object read and write on these two buckets.

The database connection is encrypted and the server certificate verified for any host that is not local, unless the URL says `sslmode=no-verify` or `sslmode=disable`.

## How uploads are validated

- Only the signed-in owner can start an upload.
- The extension must be on the list for that purpose. A type declared by the browser must fit the extension. SVG is not accepted as an image.
- File names are reduced to one safe path segment; control and direction-override characters are removed.
- A single upload link is bound to the content type, exact length and cache header, and can create the object only once. Parts are bound to their length, and completion requires the ETag of every part.
- Completion checks the stored size and headers (an added `Content-Encoding` or `Content-Disposition`, or a different `Cache-Control`, is refused), checks that public images and videos begin with the byte signature of their extension, and records the object's ETag.
- A stored object is looked at once more after its upload link has died. If it differs, it is removed, marked broken and taken off the public pages at once.
- Before issuing a download link the app also asks storage for the file (3 second limit) and refuses with 503 if it is missing or differs.
- Deleting a file whose upload link could still be alive deletes it a second time later.
- Download files are **not** inspected: their contents are not checked and there is no malware scan. They are stored and served as `application/octet-stream` attachments, so a browser saves them instead of running them as part of the site. Executables and scripts are allowed on purpose, so visitors are trusting the owner.
- Width, height, duration and the blur placeholder are supplied by the owner's browser and not verified.

## Response headers and content security policy

Set in `next.config.mjs` on every response:

| Header | Value |
| --- | --- |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Frame-Options` | `DENY` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` |

`includeSubDomains` tells browsers to require HTTPS on every subdomain, so all of them must serve HTTPS. The framework's `X-Powered-By` header is turned off.

Every page also has a content security policy: everything from the site itself, images and media additionally from the public media address, inline scripts and styles allowed, no framing, no plugins, forms posting only to the site. The dashboard's policy additionally allows connections to the storage endpoint, and `/admin/*` and `/api/admin/*` are sent with `Cache-Control: no-store`. Because scripts and styles allow `'unsafe-inline'`, the policy does not stop injected inline script. The R2 addresses in it are fixed at build time.

The middleware marks `/admin` and `/api/admin` responses `noindex`, and `robots.txt` asks crawlers to stay out of `/admin` and `/api/`.

The contact form accepts only same-origin requests, limits the body to 64 KiB and each field's length, escapes the values in the message it sends, and has a hidden field that catches simple bots. Its error messages suggest emailing only while the site shows an email address.

## Secrets and where they live

| Secret | Where | Notes |
| --- | --- | --- |
| Access code | In the owner's head or password manager; only a hash in the database | |
| `DATABASE_URL`, `DIRECT_DATABASE_URL` | Host environment | Also keys the visitor address hashes. |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Host environment | |
| `RESEND_API_KEY` | Host environment | |
| `ADMIN_SETUP_TOKEN` | Host environment, only during setup or recovery | |
| Session and device tokens | The owner's browser cookies; only their SHA-256 in the database | |

For local work they are in `.env.local`, which `.gitignore` excludes. None is sent to the browser.

## What someone without the access code can and cannot do

They **can**:

- read everything published, and any public-bucket file whose address they have, including files of drafts;
- download published files, up to the rate limits (per address 20 a minute and 120 an hour for `GET`, twice that for `HEAD`; 600 a minute across the site, separately for each), and inflate download counts from many addresses (or download without being counted by using `HEAD`);
- send the contact form up to the limits, and by flooding it use up the hourly total so that real messages are refused for a while;
- try codes, and by failing on purpose lock out browsers that have never signed in, for 15 minutes;
- see whether the setup token is currently configured.

They **cannot** read drafts' text or the list of files, obtain a private file that is not published, change any content or setting, upload anything, or see sessions, attempts or counts, unless they also obtain the code, a session cookie, a configured setup token, the database or the storage keys.

## Personal data stored about visitors

| Where | What | Kept |
| --- | --- | --- |
| `login_attempts` | Network address (as is), kind of attempt, result, time, trusted device ID. Includes anyone who tries to sign in. | 30 days |
| `admin_sessions` | Address and user agent of the owner's sign-ins | Until expired or idle (removed at a later sign-in), or 30 days after expiry or revocation |
| `rate_limit_events` | Which route or file, and a keyed hash of address plus date, for contact form and download requests | 24 hours |
| `download_events` | Which file and when. No address, no user agent | 400 days |
| `cut_reviews` | Rating, comment and name as typed, and a keyed hash of the address (with the browser's random id, when it sends one) that does not change daily, so a later rating replaces the earlier one | Until the owner deletes the review or its cut |

There is no scheduled job, so these periods are applied when later activity triggers the pruning (a successful sign-in, a rate limited request, a counted download, or dashboard housekeeping). Rows can outlive them on a quiet site.

The hash is an HMAC whose key is derived from `DATABASE_URL`, which is not stored with the data. Someone holding both could recover an IPv4 address by trying all of them, so treat it as pseudonymous.

Contact form messages (name, email address, project type, message) are not stored by the app. They are sent to Resend and delivered by email. If Resend refuses a message, its error response is written to the server log, with email addresses removed.

The public site keeps two things in the visitor's browser, neither sent to the server: the chosen language (local storage, key `ka_lang`), and a session storage flag (`ka_loaded`) so the loading screen shows once. The only cookies the app sets are the two dashboard cookies. Your hosting and CDN providers keep their own logs.

## Operations checklist

After the first deploy:

- [ ] `ADMIN_SETUP_TOKEN` is removed and the site redeployed; System status shows **Setup token** as **Closed**.
- [ ] The access code is a long passphrase that is used nowhere else.
- [ ] The private bucket has no custom domain and no development address.
- [ ] The R2 token is limited to the two buckets.
- [ ] CORS lists only your own origins.
- [ ] Preview deployments do not use the production database or buckets.
- [ ] No `.env` file with real values is committed.
- [ ] On Supabase, row level security is enabled on every table.
- [ ] Database backups are on.

From time to time:

- [ ] Review signed-in devices and sign-in attempts on the Security page.
- [ ] Update dependencies and redeploy.
- [ ] Open the dashboard's Overview, so that housekeeping runs.

## Recovery

| Problem | Do | What else it invalidates |
| --- | --- | --- |
| Access code lost | Set `ADMIN_SETUP_TOKEN`, redeploy, use **Lost the code? Reset with the setup token**, remove the token, redeploy. Or run `npm run admin:set-pin` against the database. | Every session and trusted device. `admin:set-pin` also clears failed attempts. |
| Access code known to someone else, or a device lost | Change the code on the Security page, or `npm run admin:set-pin`. Then look at the sign-in attempts and at the content. | Every other session and device. |
| Setup token leaked | Remove it and redeploy. If it may have been used (you cannot sign in, or see **Setup token accepted** in the attempts that was not you), reset the code with `npm run admin:set-pin`. | Nothing by itself. |
| Storage key leaked | Delete the R2 token, create a new one, update the two variables, redeploy. Then look for objects you did not upload or that changed, and check the buckets' public access and CORS settings. | Signed download and upload links made with the old key stop working, including uploads in progress. |
| Database URL or password leaked | Change the database password (or role), update `DATABASE_URL` and `DIRECT_DATABASE_URL`, redeploy. Then run `npm run admin:set-pin`, because whoever had access could have replaced the code hash or added a session. Review content. | The keys of the address hashes change, so running rate limit counts and hourly download de-duplication start again. |
| Resend key leaked | Revoke it in Resend, set a new one, redeploy. | Nothing else. |

After any of these, check that `ADMIN_SETUP_TOKEN` is not set.

## Limits accepted on purpose

- **Anonymous failures can lock out new browsers** for 15 minutes. A browser that has signed in before is exempt, and the setup token recovers.
- **The contact form's hourly total can be used up by a flood.** A challenge such as Turnstile would be the next step.
- **Download counts are counted per address and hour**, so they can be inflated from many addresses, and `HEAD` downloads a link without counting. When addresses are unknown every download is counted.
- **The CORS button trusts an `Origin` that matches `Host`.** When self-hosting, the proxy must pass the real `Host`.
- **The same-origin check compares host, not scheme.**
- **Request bodies to `/api/admin` may be buffered by the framework** before the size check. Vercel limits them; when self-hosting, set a limit in the reverse proxy.
- **One secret.** No second factor, no roles, no log of content changes.
- **A proxy that hides visitor addresses** (such as a proxied CDN record in front of the host) makes many visitors share one address, so limits become coarser.
- **Public rate limits fail open** when the database is unavailable; without a database the contact form has no limit.
- **Draft media is readable** by anyone who has its address.
- **No malware scanning** of uploaded files.
- **No scheduled jobs.** Cleanup and pruning depend on activity.
- **No backups** are made by the app.
- **Known advisories left in place** (checked 24 December 2026). `npm audit` reports 6 findings (5 moderate, 1 high). `npm audit --omit=dev` reports 2 (1 moderate, 1 high): `next` and the `postcss` copy inside it, which is used to build the site. The other four are `drizzle-kit` and the `esbuild` packages under it; this project runs `drizzle-kit` only to generate migrations (`npm run db:generate`), and `scripts/migrate.ts` applies them without it. The only fix offered for either group is a breaking version change (`npm audit fix --force`: `next` 16, or a much older `drizzle-kit`), which was not taken. Run both commands again after changing dependencies.
- **Recommended next step: move to Next.js 16.3 or later.** It is a major version change and has not been done here. It should clear the two findings in production packages, and it also carries the fix for [route refreshes that are never drawn](ARCHITECTURE.md#showing-new-data-after-an-action).
- **New releases are held back for about a week.** A bad release is usually caught within days, so on 24 December 2026 every version in `package-lock.json` had been public for more than a week. `npm ci` installs exactly what that file says. When adding or updating a package, pass a date about a week back: `npm install <name> --before=YYYY-MM-DD`.

## What could not be tested

Nothing has been run against the real R2 service, a hosted database (including Supabase), Resend, Cloudflare or the production host. In particular these are untested there: that R2 honours the single-use upload condition and the signed headers, its CORS behaviour, a provider's certificate chain, the visitor address headers on Vercel, and mail delivery. The test suites use a local Postgres and a local S3 compatible server. The checks in [Setup](SETUP.md#after-the-first-deploy-six-checks) cover the main ones by hand.

The registry signatures and provenance of the installed packages have not been checked either: `npm audit signatures` needs a host that could not be reached where the project was built. Run it once on your own machine after `npm ci`.

To check again on the real services:

- R2: uploads complete (the stored headers are accepted), and a private download answers `Cache-Control: private, no-store`.
- R2: what a part listing returns while a multipart completion is in progress. The app assumes it may list nothing, and therefore does not delete an upload for that reason. This cannot be checked by hand from the site.
- Vercel: the sitemap and home page change right after publishing or unpublishing, and a redeploy shows current content.
- Vercel: the health check reports `clientAddress` as `seen`.
- Vercel: no `stale-while-revalidate` reaches the browser on public pages.
- Resend: with the fallback sender, `CONTACT_INBOX` works only if it is the Resend account's own address.
- Self-hosting: the proxy passes the real `Host`, on which the CORS button's origin check relies.
