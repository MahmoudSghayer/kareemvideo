# Architecture

A Next.js 15 App Router application, on React 19 (plus one Pages Router file, `pages/500.tsx`). Postgres holds all metadata, two R2 buckets hold the files, and uploads and downloads travel directly between the browser and R2.

## The pieces and why

| Piece | Why |
| --- | --- |
| Public pages (`app/(site)/`) | Rendered from the database but cached, so visitors get static-like pages and the database is not on the path of each visit. |
| Dashboard (`app/admin/`, `components/admin/`) | Server components load the first data; client components change it through `/api/admin/**`. |
| Postgres (Drizzle), 14 or newer | Content, settings, sessions, attempts, rate limit counters and download counts. No separate cache or session store to run. Developed and tested on 16. |
| Two R2 buckets | Public access is a setting of a whole bucket, so what anyone may read and what needs a signed link are kept apart. |
| Presigned uploads and downloads | Files do not pass through the application, so host body limits and function time limits do not apply to them. |
| Resend | Delivers contact form messages; nothing about them is stored. |

## Data model

The schema is `lib/db/schema.ts`; the SQL is in `drizzle/` (`0000` to `0004`). Primary keys are random UUIDs unless noted.

| Table | What a row is | Relations | Indexes and constraints beyond the primary key |
| --- | --- | --- | --- |
| `admin_credentials` | The one access code hash. | | Check: `id = 1`. |
| `admin_sessions` | A signed-in browser: token hash, address, user agent, last use, expiry, revocation. | | Unique `token_hash`; `expires_at`. |
| `admin_devices` | A browser that has signed in before. Chooses a lockout counter only. | | Unique `token_hash`. |
| `login_attempts` | One sign-in, setup or code change attempt (numeric id). | Holds a device id, not a foreign key. | `created_at`; `(ip, created_at)`; `(device_id, created_at)`. |
| `rate_limit_events` | One counted request to a rate limited public route (numeric id). | | `(bucket, subject, created_at)`; `created_at`. |
| `categories` | A category with scope `portfolio` or `download`, optional Arabic name, visibility flag. | Referenced by cuts and downloads. | Unique `(scope, slug)`; `(scope, sort_order)`. |
| `media_assets` | One stored object: bucket, key, purpose, kind, size, dimensions, status, multipart state, `etag`, `link_expires_at`, `broken_at`. | Referenced by the tables below. | Unique `storage_key`; `(status, created_at)`; `kind`. |
| `storage_tombstones` | An object of a deleted asset that a still-valid upload link could bring back; deleted again after `delete_after` (numeric id). | None: the asset row is already gone. | Unique `storage_key`. |
| `portfolio_items` | A cut: video, image or link, draft or published, featured flag, order. | `media_asset_id`, `cover_asset_id`, `category_id` (all "set null"). | Unique `slug`; `(status, sort_order)`; `category_id`; unique `media_asset_id`; unique `cover_asset_id`. |
| `services` | A service, English and optionally Arabic. | | |
| `cut_reviews` | A visitor's rating of a cut, 1 to 5, with optional comment and name, waiting, approved or hidden. | `portfolio_item_id` (cascade). | Unique `(portfolio_item_id, visitor_hash)`; `(portfolio_item_id, status)`; `(status, created_at)`; checks on `rating`, `status`, `lang`. |
| `clients` | A client with an uploaded logo or a built-in `logo_path`, and where it shows. | `logo_asset_id` ("set null"). | Unique `logo_asset_id`. |
| `downloads` | A downloadable product: texts, links, cover, status, total count. | `category_id`, `cover_asset_id` ("set null"). | Unique `slug`; `(status, sort_order)`; `category_id`; unique `cover_asset_id`. |
| `download_versions` | A version of a download. | `download_id` (cascade). | Unique `(download_id, version)`; unique `download_id` where current, so at most one is current. |
| `download_files` | A file in a version: label, platform, main flag, count. | `version_id` (cascade), `asset_id` ("restrict"). | `(version_id, sort_order)`; unique `asset_id`. |
| `download_screenshots` | An ordered screenshot. | `download_id` (cascade), `asset_id` ("restrict"). | Unique `asset_id`. |
| `download_events` | One counted download (numeric id). | `download_id` (cascade), `file_id` ("set null"). | `created_at`; `(download_id, created_at)`. |
| `site_settings` | Key and JSON value. Also holds the `_seeded`, `_housekeeping` and `_cleanup` markers. | | |
| `site_media` | A named place on the site that holds a picture, one row each: `hero`, `about`, `grade-before` and `grade-after`. `options` (JSON) holds the hero's choices: `visual` and `style`. | `asset_id` ("set null"). | Primary key `slot`; check: `slot` is one of those four; unique `asset_id`. |

`site_media` is a table of slots so that a later place for a picture needs no new table, only its name added to the check. "Set null" leaves the slot and its choices if the asset row goes, and the built-in picture takes over.

Deleting a category leaves its items uncategorised. "Restrict" means an asset row cannot be deleted while a file or screenshot points at it.

What visitors may see is decided in one place, `lib/content/visibility.ts`: the item is published and either has no category or its category is visible. A download also needs a version with a ready file; while the current version has none, the newest version that has one is served. Assets marked broken are left out. Deleting a hidden category first turns its published items into drafts, so that nothing becomes visible by being deleted. In the dashboard these states read **Live**, **Draft**, **Hidden** and **No files yet**.

## Where files live

Each upload has a purpose, which fixes its bucket and folder (`lib/storage/file-rules.ts`).

| Purpose | Bucket | Folder | Size limit |
| --- | --- | --- | --- |
| `portfolio-video` | public | `portfolio/video` | video |
| `portfolio-image` | public | `portfolio/image` | image |
| `cover` | public | `covers` | image |
| `screenshot` | public | `screenshots` | image |
| `client-logo` | public | `clients` | image |
| `hero-picture` | public | `hero` | image |
| `grade-picture` | public | `grade` | image |
| `about-picture` | public | `about` | image |
| `download-file` | private | `downloads` | download |

The object key is `<R2_KEY_PREFIX>/<folder>/<asset id>/<sanitised file name>`. The prefix part is omitted when unset. The asset ID is a random UUID. The full key is stored in the row, so changing the prefix affects only new uploads. A public address is `R2_PUBLIC_BASE_URL` followed by the key and is computed when read, so the base address can change without touching the database. The health check also writes and then deletes objects under `_health/` in the public bucket.

### Asset lifecycle

1. `pending`: the row exists and an upload URL has been issued.
2. `ready`: the stored object has been verified.
3. `deleting`: a tombstone. The object is to be removed. The row is deleted only after the object is gone, so a failed removal is retried instead of being forgotten.

A `ready` asset can also be **broken** (`broken_at`): its stored object no longer matches the ETag recorded when it was verified. The re-check described below sets this. The asset is then left out of public pages and shown as broken in the dashboard.

### Cleaning up

- **Replaced or removed files.** The content services mark an asset `deleting` in the same transaction that removes the last reference to it, then delete the object immediately after the commit. Anything that fails stays `deleting`. If the asset's single upload link could still be alive, a `storage_tombstones` row schedules a second delete.
- **What counts as used** is listed in `lib/content/admin/common.ts`: `referenced` (housekeeping and clean-up keep such a file) and `findUsage` (the Files page shows where, and refuses to delete it). The `site_media` slots are in both.
- **Housekeeping** (`lib/content/admin/housekeeping.ts`) retries old tombstones, discards uploads still `pending` after 24 hours, removes `ready` assets older than 48 hours that nothing references, performs due second deletes, looks once more at uploads whose link has died (a changed object is deleted and the asset marked broken) and prunes old log rows. It handles up to 25 files per step and runs at most once an hour. It does not run while a page is rendered: once the dashboard's Overview has loaded, the browser calls `POST /api/admin/system/housekeeping` (so it needs JavaScript) and, if files were removed, or if a file has been marked broken since the figures were counted (by this or any other request; the route returns a marker the page compares), fetches them again from `/api/admin/stats/overview` and draws them from state (`app/admin/(dashboard)/(overview)/LiveOverview.tsx`), without a route refresh. `GET /api/admin/stats/overview` also runs it. Both routes allow 60 seconds.
- **Cleanup on other requests.** Any signed-in dashboard API request also runs the security part of this: due second deletes, another look at changed files, stale `pending` uploads and failed deletions, up to 10 per step. Each server instance asks at most once every 10 minutes, and the `_cleanup` marker lets one instance win each period, so with several instances the gap can approach 20 minutes. It holds the request for at most about 1.5 seconds; a file whose storage calls miss that limit is left for the next pass. Removing unused files and pruning old log rows are not part of it. **There is no scheduled job.**
- **Public pages after a re-check.** When either kind of pass finds a changed file, it refreshes the cached public pages in the same request, so the file leaves them at once.
- **Manual cleanup.** The Files page, or `POST /api/admin/assets/cleanup` with any of `unused`, `pending` and `deleting` set to `true`. Unused files completed within the last 60 minutes are kept, because a form may not have been saved yet.

## Three flows

### A save reaching the public page

1. A dashboard client component calls `api.post`, `api.patch` and so on (`lib/admin/api.ts`).
2. The route is wrapped in `adminRoute`: session, same origin, database configured. It validates the body with Zod and calls a service in `lib/content/admin/`, which writes in a transaction.
3. The route calls `revalidateContent()`, which runs `revalidateTag("content")`.
4. On success the browser waits 1.5 seconds (so several quick saves count once), then requests `/` and `/downloads`, plus the download's own page where known, without cookies. The page is rebuilt for this request, not for a visitor. Sign-in and upload calls do not trigger it.
5. The browser also posts on a same-origin `BroadcastChannel("ka-content")` (`lib/admin/api.ts`). Public pages open in the same browser re-fetch their data (`components/ContentSync.tsx`), keeping scroll position, typed text and language; a hidden tab does so when it is looked at. The message carries the id of the page load that sent it. Public pages ignore it; another dashboard tab notes that its history is out of date and loads the screen from the server on the next Back or Forward that changes the path or the query (`components/admin/shell/ReloadOnRestore.tsx`). A change of the hash alone leaves the screen and its form as they are. The browser asks nothing before that reload, about an unsaved form or a Quick add upload, because the screen is already being left.

### An upload

All these calls require a session and a same-origin request. Code: `lib/storage/uploads.ts` on the server, `lib/admin/upload*.ts` in the browser.

1. `POST /api/admin/uploads` with `purpose`, `filename`, `contentType`, `size` and optionally `meta` (width, height, duration, a small blur placeholder).
2. The server checks the file name, the extension against the purpose, the declared type against the extension, and the size. It inserts a `pending` asset.
3. Up to 64 MiB: one presigned PUT URL, valid 15 minutes, signed for that content type, exact length, `Cache-Control: public, max-age=14400` and `If-None-Match: *`, so it can create the object once. The browser PUTs the file with those headers.
4. Above 64 MiB: multipart. Parts are at least 16 MiB, at most 1000. The browser asks `POST /api/admin/uploads/[assetId]/parts` for up to 50 URLs at a time (valid one hour, each bound to its part's length) and PUTs each part, keeping the `ETag` storage returns.
5. `POST /api/admin/uploads/[assetId]/complete`. For multipart the body must list every part's ETag; the server compares them with what storage holds, and checks count, numbering and total size before completing.
6. The server checks the stored object: the announced size, and for public files that the first 32 bytes match the extension's signature; then that no `Content-Encoding` or `Content-Disposition` was added and that `Cache-Control`, if present, is the expected one (ignoring letter case and spaces around `,` and `=`). A header difference answers 422 `upload_headers_mismatch`, naming the headers; other failures answer 422 `upload_verification_failed`. It records the object's ETag. A failed check discards the object, except that a multipart upload which is incomplete, or whose object is not there yet, is only refused: another instance may still be assembling it. The browser aborts it, or cleanup removes it after 24 hours. Calls to complete one upload take turns within a server instance, and calling `complete` again returns the same result.
7. Another call attaches the asset to content (for example creating a cut with `mediaAssetId`). Attaching checks that it is ready, not broken, uploaded for that slot and not already used.

`POST /api/admin/uploads/[assetId]/abort` cancels an unfinished upload. Public files are stored with the canonical type of their extension; files in the private bucket as `application/octet-stream`.

### A download

`GET /api/downloads/file/[fileId]`, public:

1. Rate limit: per address 20 requests a minute and 120 an hour, and 600 a minute across the site. Refused requests are not counted, so each budget frees as its counted requests age out. `HEAD` spends its own budget (40 a minute, 240 an hour) and then looks at the `GET` budget without spending it (`peekRateLimit`), so a download that would be refused is refused before the browser leaves the page. A refusal answers 429 with `Retry-After`.
2. Look up the file. It must be ready, not broken, and belong to a publicly visible download, otherwise 404.
3. Ask storage for the object, with a 3 second limit. `HEAD` always asks; `GET` asks when an ETag is recorded for the file, which every file verified by this code has. No answer in time, a missing object or a different ETag answers 503 and is logged. This check does not mark the asset broken.
4. Sign a GET URL for the private bucket, valid 5 minutes, which forces a download with the original file name and answers `Cache-Control: private, no-store`.
5. Count it, at most once per hour for each address and file (every time if the address is unknown), unless it is a prefetch or preview or looks like a crawler. At most 600 downloads per minute are counted across the site.
6. Redirect (302) to the signed URL.

The button on the site is a plain link, so it works without JavaScript. With JavaScript it first sends `HEAD`, which does the same checks without counting and has its own budgets of the same size, so a refusal can be shown on the page (`dl_err_rate` for 429, `dl_err_gone` for 404, `dl_err_down` otherwise).

A refused `GET` whose `Accept` includes `text/html` (a visitor following the link) is answered with 303 to `/downloads/<slug>?refused=rate|gone|down`, or `/downloads` when the file has no public page. `components/downloads/RefusedNotice.tsx` shows the reason in the visitor's language and removes the parameter; without JavaScript the visitor is back on the page with no message. Other clients get the JSON error. The dashboard fetches a file through `GET /api/admin/assets/[id]/download`.

## Sign-in and sessions

Code: `lib/auth/`. Rules and lifetimes are listed in [Security](SECURITY.md).

1. `POST /api/admin/auth/login` records the attempt as a failure before checking it, so parallel guesses cannot all pass under the limit, and marks it successful afterwards.
2. The code is verified against the scrypt hash. A session row is created with the SHA-256 of a random token, and the token is set as an HttpOnly cookie. A second cookie marks the browser as a known device.
3. `middleware.ts` rejects requests to `/admin` and `/api/admin` that have no session cookie (401 for the API, a redirect to `/admin/login` for pages). It only checks presence. The login, setup and session endpoints are exempt.

   The sign-in address carries the screen that was asked for (`next`, query string included), and signing in returns there. A redirect from the middleware sets it directly. When a cookie is present but the session has ended, the page guard does the redirect: the middleware writes the request path into the `x-ka-path` request header, always overwriting what the browser sent, and `requireAdmin()` cleans it with the same function the sign-in page uses (`lib/auth/return-path.ts`, `lib/admin/next-path.ts`). Only paths inside `/admin` survive.
4. The real check is `adminRoute` in `lib/http/admin-route.ts` for API handlers, and `requireAdmin()` in `lib/auth/guards.ts` for server components. **Every new protected handler or page must use one of them.**
5. On a screen that is already open, an API call answered with `unauthenticated` does not navigate. `lib/admin/api.ts` reports it and `components/admin/auth/SessionGuard.tsx` opens a **Session ended** dialog over the screen, so what was typed stays; after sign-in the owner saves again. While sign-in is paused, `GET /api/admin/auth/session` returns `retryAfterSeconds`, which the dialog and the sign-in page use to show the countdown.

## Dashboard API conventions

- Request APIs are asynchronous: `await` `headers()`, `cookies()`, and a page's or route's `params` and `searchParams` (see `lib/auth/guards.ts`). `adminRoute` and `publicAdminRoute` await `params` themselves and pass handlers the plain object.
- Every handler under `app/api/admin/` is wrapped in `adminRoute` (or `publicAdminRoute` for sign-in, setup and session), exports `runtime = "nodejs"` and `dynamic = "force-dynamic"`, and calls `revalidateContent()` after a change visitors can see.
- Responses are `{"ok":true,"data":...}` or `{"ok":false,"error":{"code","message","fields?"}}`, with `Cache-Control: no-store`. `fields` maps a dotted path to messages. The wrapper enforces the same-origin rule on anything but GET and HEAD and maps validation errors to 400, a missing database or storage to 503, and unexpected errors to 500. Length and number limits are worded in one place (`lib/http/field-errors.ts`), for example "Keep this to 254 characters or fewer."; a message a schema sets itself is kept. JSON bodies are limited to 1 MiB, and reading stops there.
- Site settings are versioned per group. `GET /api/admin/settings` and `GET /api/admin/settings/texts` return `versions`, derived from each row's update time (no extra column). `PUT /api/admin/settings/[key]` takes an optional `baseVersion` and answers 409 `conflict` ("This tab was changed somewhere else since you opened it.") if the group was written since. Without `baseVersion` it overwrites.
- The hero's picture has its own route. `GET /api/admin/site-media/hero` returns `{ hero }`: `visual`, `style`, `asset` (null means the built-in picture, also when the stored file can no longer be shown) and `updatedAt` (null before the first save). `PUT` states the whole slot: `visual`, `style` and `assetId`. A new file must have the purpose `hero-picture` and be an image of known size. The file the slot stops holding is marked for deletion in the same transaction. `baseUpdatedAt` is the `updatedAt` the caller loaded; if the slot was written since, the answer is the same 409 `conflict` as for settings and nothing changes. Without it the save overwrites.
- Cut reviews. Public: `GET` and `POST /api/cuts/[slug]/reviews` for a cut visitors can see; the post is same-origin, has a `website` honeypot and answers `approved` or `pending` (stars alone are approved at once, words wait unless the `reviews` setting has `autoApprove`). A second post from the same browser (its optional `visitorId`) at the same address replaces the first; without an id, the address alone decides. A replacement that changes only the stars of an approved review stays approved, one of a hidden review stays hidden whatever it says (the visitor is answered `pending`, and only the owner brings it back), and the rate limit counts the address whatever the id. The dashboard uses `GET /api/admin/reviews`, `PATCH` and `DELETE /api/admin/reviews/[id]`, and `POST /api/admin/reviews/bulk`.
- The before/after pictures have `GET` and `PUT /api/admin/site-media/grade`, returning `{ grade }`: `before`, `after` (assets or null) and `updatedAt`. `PUT` states both slots, `beforeId` and `afterId`, with `baseUpdatedAt` as for the hero. A new file must have the purpose `grade-picture`, be an image of known size and not be in use, so the two cannot be swapped in one save.
- The About picture has `GET` and `PUT /api/admin/site-media/about`, returning `{ about }`: `asset` and `updatedAt`. `PUT` states `assetId` (purpose `about-picture`), with `baseUpdatedAt` as for the hero.
- Two categories of the same scope cannot share a name (letter case and extra spaces ignored); the field error on `name` is "Another category already has this name." It is checked in the service under a transaction lock, not by an index, so pairs already stored stay editable while their names are unchanged.
- Validation lives on the server, in Zod schemas: `lib/content/schemas.ts`, `lib/storage/schemas.ts`, and the plain modules `lib/storage/file-rules.ts` and `lib/auth/pin-policy.ts`, which the browser shares.
- **Never import Zod, or a module that imports it, into a dashboard client component.** Zod probes `new Function` when loaded, which the dashboard's content security policy refuses, and it adds weight to the bundle. Send the request and show the field errors the server returns. Where a rule is needed before sending, copy it into a plain module (as `components/admin/downloads/model.ts` does). Types may be imported with `import type`.
- The client side goes through `lib/admin/api.ts`, which turns error bodies into `ApiError`, reports an ended session to the dashboard (see Sign-in and sessions), and after a change warms public pages and tells open public tabs.

## How dashboard screens load

- Each section has a `loading.tsx` that draws an outline of its screen from `components/admin/ui/Skeletons.tsx` (exported through `components/admin/ui`); the real screen replaces it.
- A `loading.tsx` covers everything below its folder. The route groups `(overview)/`, `portfolio/(list)/` and `downloads/(list)/` under `app/admin/(dashboard)/` exist to keep a list's outline off its editors; addresses are unchanged.
- The sidebar prefetches a section's loading state when its link is hovered, focused or touched.
- Dashboard screens are fetched fresh on every visit: Next.js 15 does not reuse a dynamic page from its client cache, so there is no setting for it. Back and Forward are the exception: they restore the router's copy (see the save flow above).
- An unknown section (`/admin/nope`) answers 404. An unknown id inside a section answers 200 with the dashboard's not-found screen, because streaming has started by the time the lookup fails. Signed-out requests are redirected to sign-in.

The Hero, About and Two moods tabs of Site settings do not take their data from the page: they read and save through the routes above into state (`components/admin/settings/HeroTab.tsx`, `AboutTab.tsx`, `GradeTab.tsx`), as described under [Showing new data after an action](#showing-new-data-after-an-action).

## How public pages get their data

`app/(site)/page.tsx`, the downloads pages and the sitemap use the cached getters in `lib/content/public.ts` (`getCachedHomeContent`, `getCachedDownloadsIndex`, `getCachedDownloadBySlug`, `getCachedPublishedDownloadSlugs`, `getCachedPublicSettings`). The uncached ones are for tests and scripts.

- Cached results carry the tag `content` and pages are revalidated every 300 seconds. Saving in the dashboard invalidates the tag.
- `app/sitemap.ts` is built on each request from the cached query, so publishing and unpublishing show in it at once.
- A new build does not show content cached by an earlier one. `npm run build` and `vercel-build` delete `.next/cache/fetch-cache` first (`scripts/clear-data-cache.mjs`), and during `next build` the content cache uses keys of its own, so prerendered pages are made from the database and still carry the tag.
- Download counts do not invalidate it, and neither do changes made directly in the database; both appear on the timed revalidation.
- A public tab already open in the browser that made a dashboard change re-fetches itself (see the save flow above). Other visitors receive nothing and nothing polls.
- A visitor moving around the site may see a page they already opened for up to five minutes before it is fetched again. A reload, a new visit and the open-tab refresh above show the current content.
- Next.js 15 puts a numbered `stale-while-revalidate` on prerendered pages, which browsers obey: an open tab would be handed its old copy after a change. Outside Vercel, `next.config.mjs` sets `expireTime: 0`, so `/` and `/downloads` answer `Cache-Control: s-maxage=300` alone. On Vercel the setting is left at its default, because Vercel caches on its own terms; [check it after the first deploy](SETUP.md#after-the-first-deploy-six-checks).

`HomeContent.hero` is `{ visual, picture }`. `picture` is null for the built-in one, and otherwise holds `url`, `width`, `height` and `style`. With nothing saved, or without a database, it is `{ visual: "picture", picture: null }`.

With `visual` `picture`, `components/Hero.tsx` draws `components/hero/HeroPortrait.tsx`: the picture (the built-in `public/assets/kareem-cut.webp` when `picture` is null) in the page's light with thin rings behind it. The 3D scene is then not rendered, so its code is never loaded. With `rings` the hero shows the 3D scene instead. The dashboard's preview (`components/admin/settings/HeroStage.tsx`) reuses the component with `variant="preview"`; its styles are under `[data-hp]` in `app/globals.css`, which the root layout gives the dashboard too.

Where the picture stands is decided in `app/globals.css` (`[data-hero-visual]` and `#home[data-picture]`, so the rings are untouched), on `data-hero-*` hooks from `Hero.tsx`:

- from 1024px wide, and on a phone held sideways (narrower, landscape, at most 500px high): beside the headline;
- otherwise a band above the words. On phones (to 640px, or held sideways) CSS `order` draws the intro paragraph after the buttons (the DOM order is unchanged), so that the first screen holds the picture, headline and both buttons.

On the home page a picture that cannot be loaded gives way to the built-in cut-out (`HeroPortrait.tsx`); the preview does not, so that the Hero tab can say what is wrong. Nothing detects a file deleted directly in the bucket.

`HomeContent.about` is null for the built-in picture, or `url`, `width` and `height`. `components/about/AboutPortrait.tsx` draws the frame for the page and, with `preview`, for the dashboard; a file that fails to load gives way to the built-in picture.

`HomeContent.grade` is null, or `{ before, after }` with `url`, `width` and `height` each; it is set only when both pictures can be shown. `components/GradeSlider.tsx` draws the built-in pair (one photo with CSS grading) for null, and otherwise the two files without the filters, tint and wash, both `object-fit: cover` in one frame. The frame takes the After picture's ratio between 9:16 and 21:9, else 16:10, and `frameWidth` keeps it within its column, 84% of the screen's height and the After picture's own pixel width, centred (`lib/content/grade.ts`). The owner's two files are `unoptimized`: a colourist's frames are sent as uploaded, not re-encoded by `/_next/image`. If either file fails to load, the built-in pair replaces both. The dashboard's preview is the same `GradeFrame` with `preview`.

| Situation | Result |
| --- | --- |
| No `DATABASE_URL` | Built-in default content; the downloads lists are empty. |
| A query fails during `next build` | Built-in default content, and a log line. (`vercel-build` runs migrations first, so an unreachable database already fails there.) |
| A query fails at run time | The getter throws, so defaults never replace the owner's content. Next.js keeps serving the last good page where it has one; otherwise the visitor gets the "Dropped frame" screen (`pages/500.tsx`). |

Stored settings are repaired on read (`lib/content/settings-repair.ts`): fields added since the row was written take their defaults. A timeline scene's Arabic period (`periodAr`) is optional inside the Experience setting; without it the English period shows on the Arabic page, including for scenes saved before the field existed.

## Missing pages and failures on the public site

- Both missing-page screens use `components/MissingView.tsx`, answer 404 and link to the home page and to all downloads.
- An address that matches no route gets `app/not-found.tsx`, a server component with both languages in its markup and an inline script (`notFoundLangScript` in `providers/lang-boot.ts`) that applies and remembers the language before first paint. **Do not import a client component of the public site into it:** the dashboard shares the root layout, and every dashboard page would load that code.
- A missing item inside the public site (for example `/downloads/<unknown>`) gets `app/(site)/not-found.tsx`, which renders `components/MissingScene.tsx` inside the site's layout. It is drawn in the browser, so with scripts off it is blank. With scripts off, the first screen is in English whatever language was chosen.
- The `nf_` texts are fixed and not offered in Site texts, because the first screen is drawn without the site's settings.
- If the site's scripts never arrive, CSS alone (the `html:not([data-app])` rules in `app/globals.css`) lifts the loading screen after 4.5 seconds and shows what scripts would have revealed. `components/Loader.tsx` sets `data-app` on `<html>` when the app wakes, and skips the intro if the screen has already been lifted.

## Arabic and English text

- On Arabic pages no text is letter-spaced (a rule on `html[lang="ar"]`; the two logotypes are exempt), because spacing pulls joined letters apart.
- Owner-written text in the other language than the page is wrapped by `components/util/inLang.ts` as a run with its own `lang` and direction.
- `tieMarks` (`lib/i18n.ts`) keeps a dash or middle dot from starting a line; `t()` applies it to fixed texts and `inLang` to owner-written ones.
- The server renders English. For an Arabic visitor the head script (`LANG_SCRIPT`, `providers/lang-boot.ts`) sets `lang`, `dir` and `data-lang-pending` before first paint, CSS hides the English words, and `LangProvider` switches and removes the attribute. If the app never takes over, the script brings the English page back: 8 seconds after `load`, or after 12 seconds in all; once the app has taken over, after 15 more. `tests/unit/lang-boot.test.ts` covers these waits.

## Performance decisions on the public site

- **Cached rendering**, as above, and pages rebuilt right after a save by the dashboard itself.
- **Three.js loads only when the hero scene will run**: the owner chose the rings, a wide screen with a fine pointer, motion allowed, data saver off, WebGL2 present, after the loading screen and an idle moment (`components/hero3d/Hero3D.tsx`).
- **The viewer for cuts and the home page's download teaser are separate chunks**, loaded only when used.
- **The dashboard has its own Tailwind build** (`tailwind.admin.config.ts`, `app/admin/admin.css`), so visitors do not download its styles. A component the dashboard renders from another folder must be listed there.
- **Images** go through `next/image` with sizes per layout; the dashboard downscales pictures before uploading them. `contentDispositionType: "inline"` is set so that opening an optimised image's address shows it instead of downloading it.
- **The hero's picture is not held back**: it has `fetchPriority="high"`, and while an Arabic page waits for its words the picture is already shown, its ring animations held (`html[data-lang-pending]` in `app/globals.css`).
- **The dark edge vignette** (`components/Overlays.tsx`, the VIGNETTE block in `app/globals.css`) is full size from 1280px wide and lighter in proportion below, so it does not dim content near a phone's edges. Keep its size tied to the width, or to the height on a phone held sideways.
- **The site is readable without JavaScript**: one `noscript` stylesheet (`components/NoScript.tsx`) undoes the states that scripts would otherwise reveal. New animations that start hidden need a rule there and in the `html:not([data-app])` rules of `app/globals.css`.

## Rate limiting

| What | Where | Limit |
| --- | --- | --- |
| Sign-in, setup and code change | `lib/auth/rate-limit.ts`, `login_attempts` | Lockout rules in [Security](SECURITY.md#lockout) |
| Contact form | `lib/content/rate-limit.ts`, `rate_limit_events` | 5 per 10 minutes per address, 60 per hour in total |
| Download links | same | `GET`: 20 per minute and 120 per hour per address. `HEAD`: 40 and 240, and it is also refused when the `GET` budget is full. 600 per minute in total for each |
| Cut reviews | same | 5 per hour per address and 100 per hour in total |
| Download counting | same, and `lib/content/file-download.ts` | Once per hour per address and file; 600 per minute in total |

All but the first fail open: without a database, or if the query fails, the request is allowed. The address is stored as a keyed hash that changes daily. When the address is unknown, per-address limits are skipped and only the totals apply.

## Conventions for contributors

- **Public components** use inline `style` objects, with hover and responsive rules in `app/globals.css` keyed on `data-*` attributes. Animation uses Framer Motion's `LazyMotion` with `m` components. Respect `prefers-reduced-motion` and keep the Arabic right-to-left layout working. Visible words come from `lib/i18n.ts` (both languages). The owner can override them in Site texts, except the keys that `isOverridableKey` (`lib/content/text-catalog.ts`) leaves out.
- **Dashboard code** uses Tailwind classes with the shared theme (`tailwind.theme.ts`) and the kit in `components/admin/ui/`.
- **Server only.** Modules that touch secrets or the database import `server-only`. `lib/db/schema.ts` must not, and must not use `@/` imports, because `drizzle-kit` loads it.
- **Environment variables** are read through `lib/env.ts` where possible. Add new ones to `.env.example`, the [README table](../README.md#environment-variables) and [Setup](SETUP.md).
- **Logging** of errors goes through `describeError`, which leaves out query parameters and row values.
- **A route refresh may never be drawn.** See below.

### Showing new data after an action

On a production build of Next.js 15, a soft navigation (`router.refresh()`, and as reported upstream `router.push` or `router.replace` too) on a page with a `loading.tsx` or any Suspense boundary is sometimes answered by the server and never drawn. This is [vercel/next.js#86151](https://github.com/vercel/next.js/issues/86151), fixed upstream in Next.js 16.3.

- Data that must appear after an action is fetched into state. The Overview (`LiveOverview.tsx`), the Security page's Devices and Attempts (`components/admin/security/changed.ts`), the storage summary on Files (`useResource`) and Categories all reload what they show; the other lists and the editors keep their own state.
- "Try again" on a failed screen, in the dashboard and on the public site, reloads the page.
- The `router.refresh()` calls stay, to keep the router's own copy of the screens current for Back and Forward. Do not build new behaviour on their answer being drawn.
- Remove these work-arounds, and the comments that explain them, only after moving to Next.js 16.3 or later.

### Adding a migration

1. Edit `lib/db/schema.ts`.
2. Generate the SQL:

```bash
npm run db:generate
```

3. Read the new file in `drizzle/`, and commit it together with `drizzle/meta/`.
4. Apply it:

```bash
npm run db:migrate
```

On Vercel the next deploy applies it. Do not edit a migration that has already been applied. On Supabase, enable row level security on any new table.

## Adding a content type

1. Add the table to `lib/db/schema.ts` and generate a migration.
2. Add input schemas to `lib/content/schemas.ts` and the returned shapes to `lib/content/types.ts`.
3. Write the service in `lib/content/admin/`, using the helpers in `common.ts` (transactions, ordering, slugs, asset claiming).
4. Add routes under `app/api/admin/`, following the conventions above.
5. If it holds files:
   - add an upload purpose in `lib/storage/file-rules.ts` if none fits;
   - **add the new reference to both `findUsage` and `referenced` in `lib/content/admin/common.ts`**, and to the usage type and its label in the Files screen. Otherwise cleanup treats the files as abandoned and deletes them;
   - put a unique index on the asset column with a name ending `_asset_id_unique`;
   - claim assets with `claimAssets` and release them with `tombstoneUnused` then `purgeNow`.
6. Add the dashboard screen: a page under `app/admin/(dashboard)/` that calls `requireAdmin()`, a `loading.tsx` beside it, a component under `components/admin/`, and an entry in `components/admin/nav.ts`.
7. If visitors see it: add the query and its cached getter to `lib/content/public.ts`, apply the visibility rule, render it under `app/(site)/`, and add its address to `app/sitemap.ts` and, if it is a new page, to the pages warmed in `lib/admin/api.ts`.
8. Extend the statistics (`stats.ts`) and the seed (`lib/db/seed.ts`, `lib/content/defaults.ts`) if needed, and add tests.
