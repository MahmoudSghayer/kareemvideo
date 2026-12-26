# Production setup

This guide takes a new deployment from nothing to a live site, on Vercel with the domain managed in Cloudflare. Do the steps in order. Each ends with how to see that it worked.

Menu names in the Cloudflare, Vercel, Resend and database dashboards change. Where this guide gives a path, treat it as a pointer and rely on the description of what has to be achieved. Nothing here has been tried against the real R2 service, a hosted database, Resend or the production host (see [What could not be tested](SECURITY.md#what-could-not-be-tested)).

Throughout, `example.com` stands for your site's domain and `cdn.example.com` for the address of your media bucket.

## Before you start

You need:

- A Vercel project connected to this repository.
- A Postgres database, version 14 or newer.
- A Cloudflare account with R2 enabled and the domain added to it.
- A Resend account, for the contact form.
- For the optional command line steps, a local copy of the repository with Node.js 22 (22.12 or newer; the project was developed and tested on 22, and `package.json` declares no required version). `npm ci` installs the dependencies.

Some values are written into the code, not configured. `lib/site.ts` holds the site address (`SITE_URL`, used for sitemap, sharing links, the dashboard's address labels and the origins the CORS button accepts) and the built-in inbox for contact form messages (`social.inbox`), which `CONTACT_INBOX` replaces without a code change. `app/api/contact/route.ts` holds the sender address. Change them there if the site moves to another domain or owner. Editing the email address in Site settings changes what the page shows, not where the form delivers.

## 1. Database

Any hosted or self-run Postgres of version 14 or newer will do; the app was developed and tested on 16. Create an empty database and copy its connection string.

- `DATABASE_URL` is what the running site uses. Migrations and the seed use it too, unless the next variable is set.
- `DIRECT_DATABASE_URL` is optional. Set it when `DATABASE_URL` points at a connection pooler that cannot run schema changes. Only migrate and seed read it. `npm run admin:set-pin` and the site itself always use `DATABASE_URL`.

The app turns prepared statements off, opens at most five connections per server instance and sends one query at a time on each connection. The database role must be able to create tables in `public` and to create a schema named `drizzle`, where the list of applied migrations is kept.

### Certificates

A connection to any host other than the local machine is encrypted and the server's certificate is verified. Only `sslmode=no-verify` (encrypted, not verified) or `sslmode=disable` (not encrypted) in the URL turn this off.

A provider that signs certificates with its own authority needs `DATABASE_CA_CERT`: download its CA certificate and set the variable to the PEM text, or to base64 of the file. To produce the base64 form:

```bash
base64 -w0 provider-ca.crt
```

On macOS use `base64 -i provider-ca.crt`.

On Windows no command is needed: paste the whole text of the certificate file into the variable, which takes PEM text as well as base64. For the base64 form in Windows PowerShell:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("provider-ca.crt"))
```

### If you use Supabase

This section is written from general knowledge of the service and has not been tested against it, so check each point against Supabase's own documentation.

- Use the **transaction pooler** string for `DATABASE_URL`. It suits serverless hosts. The app already disables prepared statements and sends one query at a time on each connection, which this pooler needs.
- Use the **session pooler** or **direct connection** string for `DIRECT_DATABASE_URL`, so migrations run over a connection that supports schema changes. A direct connection may only be reachable over IPv6; if the build cannot connect, use the session pooler.
- Both the direct and the pooled endpoints use Supabase's own certificate authority, so set `DATABASE_CA_CERT` to the certificate offered in the project's database settings.
- Close the Data API for these tables. Supabase can expose tables in `public` through an HTTP API. This app never uses it, and the tables hold the access code hash, session token hashes and visitor addresses. After the first deploy has created them, run this in the SQL editor:

```sql
ALTER TABLE public.admin_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cut_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.downloads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_screenshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_tombstones ENABLE ROW LEVEL SECURITY;
```

No policies are created, so the API's roles can read and write nothing. A table's owner is not subject to row level security, so the role in `DATABASE_URL` must own these tables, which is the case when the same role ran the migrations. A later migration that adds a table needs the same statement.

**See that it worked:** with the Postgres client tools installed, this prints a row containing `1`:

```bash
psql "<your connection string>" -c "select 1"
```

The full proof comes at the first deploy.

## 2. R2 storage

### Two buckets

| Bucket | Holds | Access |
| --- | --- | --- |
| Public (`R2_PUBLIC_BUCKET`) | Portfolio videos and images, preview images, screenshots, client logos, the hero picture | Readable by anyone through its public address |
| Private (`R2_PRIVATE_BUCKET`) | Files offered for download | No public address at all |

They are separate because R2 public access is a setting of a whole bucket. The private bucket must never get a custom domain or a development address: the app hands out download files only through links that expire after five minutes, after checking that the download is published. A public address would bypass both.

**See that it worked:** both buckets are listed in R2, and the private one shows no public access.

### API token

Create an R2 API token with object read and write permission, limited to these two buckets. That is all the app needs: it reads, writes, inspects and deletes objects and runs multipart uploads. It does not list, create or delete buckets. Note the access key ID and secret access key; the secret is usually shown once.

Such a token is normally not allowed to change bucket settings. The one feature that would need that is applying CORS rules from the app (step 7), and you can set those rules by hand, so do not give the running site an administrative token.

Set `R2_ACCOUNT_ID` to your Cloudflare account ID. If the buckets were created in a jurisdiction such as the EU, set `R2_ENDPOINT` to the S3 endpoint Cloudflare shows for them, which overrides the account ID.

**See that it worked:** you have the two key values and the account ID written down somewhere safe. The keys are tested in step 6.

### Public address for the media bucket

In the public bucket's settings, connect a custom domain such as `cdn.example.com`. `R2_PUBLIC_BASE_URL` is that address, with `https://` and no trailing slash. Use a custom domain rather than the bucket's development address: Cloudflare presents that as a testing facility, and your own domain keeps media addresses stable.

The address is read at build time as well as at run time (`next.config.mjs` uses it for image optimisation and the content security policy), so redeploy after changing it.

**See that it worked:** Cloudflare shows the domain as active. It is tested with a real file in step 6.

## 3. Resend key

Create an API key in Resend. The form sends from an address at `kareem.video`, which works once that domain is verified in Resend; if that fails it retries from Resend's shared sender, which can deliver only to the Resend account's own address. Both deliver to `CONTACT_INBOX` if it is set, and otherwise to the inbox in `lib/site.ts`. So while the domain is not verified, set `CONTACT_INBOX` to the Resend account's own address unless the built-in inbox already is that address.

**See that it worked:** the key is shown once; keep it for step 4. The first of the [six checks](#after-the-first-deploy-six-checks) that sends mail is number 5.

## 4. Set the variables in Vercel

In the Vercel project's environment variable settings, add these **for the Production environment**:

| Name | Value | Read at build |
| --- | --- | --- |
| `DATABASE_URL` | From step 1 | Yes (migrate and seed) |
| `DIRECT_DATABASE_URL` | Only if you need it | Yes |
| `DATABASE_CA_CERT` | Only for a provider with its own authority | Yes |
| `ADMIN_SETUP_TOKEN` | A new random value, see below. Removed again in step 6 | No |
| `R2_ACCOUNT_ID` or `R2_ENDPOINT` | From step 2 | Yes |
| `R2_ACCESS_KEY_ID` | From step 2 | No |
| `R2_SECRET_ACCESS_KEY` | From step 2 | No |
| `R2_PUBLIC_BUCKET`, `R2_PRIVATE_BUCKET` | The two bucket names | No |
| `R2_PUBLIC_BASE_URL` | `https://cdn.example.com` | Yes |
| `RESEND_API_KEY` | From step 3 | No |
| `CONTACT_INBOX` | Optional: one email address that receives contact form messages (step 3) | No |

The optional ones (`R2_KEY_PREFIX`, `UPLOAD_MAX_*_MB`) are described in [.env.example](../.env.example). Every variable, with what happens without it, is in the [README](../README.md#environment-variables).

The setup token must be at least 24 characters; shorter counts as unset. To make one:

```bash
openssl rand -base64 32
```

In Windows PowerShell:

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

Also turn on **Automatically expose System Environment Variables** in the project settings. The app relies on `VERCEL` to trust visitor addresses and on `VERCEL_ENV` to keep preview builds from migrating your database.

**Preview deployments.** Do not give the Preview environment the production database or buckets. Preview builds skip migrations, but a preview site still reads and writes whatever database it is given. Leave the database variables out (the preview shows built-in content), or give it its own database and buckets and set `MIGRATE_ON_PREVIEW=1`.

**See that it worked:** the variables are listed for Production. They take effect at the next deployment, so redeploy after any change to them.

## 5. First deploy

Vercel runs the `vercel-build` script from `package.json`. If the project's build command has been overridden, set it to:

```bash
npm run vercel-build
```

It applies pending migrations from `drizzle/`, seeds the default content once (categories, the portfolio items, services, clients and site settings), deletes content cached by an earlier build (`.next/cache/fetch-cache`), then runs `next build`. It is safe to repeat: applied migrations are skipped, and a marker row (`_seeded` in `site_settings`) stops a second seed, so content you delete does not come back. If the database is configured but cannot be reached or verified, the deploy fails.

**See that it worked:** the build log shows `Migrations applied.` and `Seeded default content.` (later deploys show `Already seeded.`). The site loads, and `https://example.com/api/admin/auth/session` shows `"dbConfigured":true`.

**The domain's DNS record.** If the domain's DNS is in Cloudflare and the site runs on Vercel, set the record that points the site at Vercel to **DNS only** (not proxied). A proxied record puts Cloudflare in front of the host, and many visitors then appear to share its addresses, so lockouts and rate limits hit them together. Check 3 below shows whether this has happened. The custom domain of the media bucket is a separate record and is not meant by this.

## 6. Create the access code, then remove the setup token

1. Open `https://example.com/admin/setup`.
2. Paste the setup token and choose the access code. It needs at least 8 characters, or 10 if it is only digits, and must not be a repeated character, a straight run such as `123456`, or a common code. A long passphrase is best.
3. Press **Set access code**. You land on the Overview.

**See that it worked:** the Overview shows your content, and no warning about file storage or the database. Open **Security**: in **System status**, **Upload self-test** reads **Passed**, the public and private storage rows read **Online** and **Visitor addresses** reads **Seen**. If they do not, fix that before going on.

Now remove `ADMIN_SETUP_TOKEN` from Vercel and redeploy. While it is configured, anyone who has it can replace the access code.

**See that it worked:** in **System status**, **Setup token** reads **Closed**.

If you have database access from your machine you can set the code without the token: put the production `DATABASE_URL` in `.env.local` (remove it afterwards) and run this, typing the code twice:

```bash
npm run admin:set-pin
```

## 7. Allow browser uploads (CORS)

The browser uploads files straight to R2, so both buckets need a CORS rule that allows your site's origin.

Sign in at the address you will use, open **Security**, and in **System status** press **Allow uploads from this site**. It replaces the rules on both buckets with one for the address you are on. The button and its API accept only `https://kareem.video` (the `SITE_URL` in the code) and the address you are on; anything else is refused.

With the least-privilege token from step 2 it cannot change bucket settings. It then shows **Your storage key cannot change bucket settings. Add the rule by hand:** with a **Copy rule** button. Paste that into the CORS policy of **both** buckets. It looks like this:

```json
[
  {
    "AllowedOrigins": ["https://example.com"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

List every origin the dashboard is used from, for example both the bare domain and `www` if both serve it. `ExposeHeaders` with `ETag` is needed for files over 64 MiB.

Alternatively, from your own machine with R2 variables in `.env.local` and a token that may change bucket settings:

```bash
npm run r2:cors -- https://example.com https://www.example.com
```

**See that it worked:** the button shows **Uploads allowed**, and check 1 below passes.

### Lifecycle rule

Large files are uploaded in parts, and an interrupted upload leaves parts in the bucket. The app clears them only when its cleanup runs, which is only while someone uses the dashboard. Add a lifecycle rule on both buckets that aborts incomplete multipart uploads after a few days, for example seven, and not fewer than two.

## 8. Contact form

`RESEND_API_KEY` was set in step 4. If you added it later, redeploy.

**See that it worked:** check 5 below.

## After the first deploy: six checks

1. **Upload a small image and a file over 64 MiB.** For the image: **Portfolio**, **New cut**, choose **Image**, upload a picture. For the large file: **Downloads**, **New download**, give it a title, **Create draft**, then drop a file over 64 MiB on **Drop files to start version 1.0**. Both must finish. (Above 64 MiB the upload uses parts, which is a different path.) This also shows that R2 stores the headers the app asked for. Drafts are not visible to visitors.
2. **Download a file from the public page.** Press **Publish** on that download, open `https://example.com/downloads`, open it and download the file. It should arrive under its original name, and in the browser's network panel the response from storage should carry `Cache-Control: private, no-store`. `https://example.com/sitemap.xml` should list the download's page straight away. Then delete the test download and the test cut: the home page and the sitemap should drop them at once. After your next redeploy, check that the pages still show your current content.
3. **Try a wrong code.** In a private window, open `/admin/login` and enter a wrong code once. In your own window, **Security**, **Sign-in attempts** shows **Wrong code** with your real public address. If it says `From unknown`, the app is not receiving visitor addresses. If it shows an address that is not yours and not `unknown` (for example one belonging to a CDN), a proxy sits in front of the host, such as a proxied Cloudflare DNS record in front of Vercel: set that record to DNS only, or accept that visitors behind the proxy share limits. On the same page, **System status**, **Visitor addresses** should read **Seen** (`"clientAddress":"seen"` in `/api/admin/system/health`); that says an address arrived, not that it is the right one.
4. **System status is all green.** The label at the top of the card reads **All good** (the database and storage answer and visitor addresses are seen), and **Setup token** reads **Closed**.
5. **Send the contact form** from the public site. The page confirms, and the message arrives in the inbox (`CONTACT_INBOX` if set). If the message comes from Resend's shared sender, the domain is not verified in Resend yet, and it can be delivered only if the inbox is the Resend account's own address.
6. **Browsers must not keep old pages.** Run this against your address:

   ```bash
   curl -I https://example.com/
   ```

   In Windows PowerShell `curl` is a different command, so use:

   ```powershell
   curl.exe -I https://example.com/
   ```

   The `Cache-Control` line must not contain `stale-while-revalidate`. Then keep the home page open in one tab, save a visible change in the dashboard in another tab of the same browser, and go back: the page should follow within a couple of seconds. Undo the change.

## Troubleshooting

Server messages appear in the Vercel function logs or the build log, mostly prefixed with `[admin-api]`, `[content]`, `[storage]`, `[downloads]`, `[rate-limit]`, `[housekeeping]`, `[cleanup]` or `[health]`.

### Uploads

| What you see | Cause | Fix |
| --- | --- | --- |
| Upload fails at once: **This upload link had already been used, so the file was not accepted. Upload it again.** | Storage answered that the object already exists (HTTP 412). Each upload link works once. A proxy or extension that sends a request twice does this, as does someone else using a leaked link. | Upload again. If it repeats, try without extensions or VPN; if you suspect misuse, sign out everywhere else and change the code. |
| Upload reaches 100% and is refused: **That file isn't a real image or video. Export it again and retry.** | The server's check after upload failed for an image or video: the stored size differed, or a public file's content did not match its extension. | Export it again. |
| A download file is refused: **The uploaded file did not match what was announced. Upload it again.** | The stored size differed, or a multipart upload was incomplete. | Upload it again. |
| **The storage service stored different headers than were requested (...), so the file was not accepted.** | The object came back with a `Content-Encoding` or `Content-Disposition` that was not asked for, or a different `Cache-Control`. The log line `[storage] asset <id>: <header> requested "...", stored "..."` shows which. | Check that nothing between browser and storage (a Cloudflare rule, a proxy) adds or changes these headers. The app sends `Cache-Control: public, max-age=14400` and neither of the other two. |
| **Only this site's own addresses can be allowed here. ...** (from the CORS API) | An origin other than `https://kareem.video` or the current address. | Use `npm run r2:cors`, which accepts any origin. |
| **The file could not reach storage. Check your connection, or allow uploads from this site on the Security page.** and the browser console mentions CORS | No CORS rule for this origin on that bucket. | Step 7. |
| **Storage did not confirm a part. Allow uploads from this site on the Security page.** | The CORS rule does not expose `ETag`. | Use the rule in step 7. |
| **File storage is not connected yet. ...** | A required R2 variable is missing. | Set all of them and redeploy. |
| **Storage refused the file (HTTP 403).** | Wrong keys, a token without access to the bucket, a wrong endpoint, or the computer's clock is far off. | Check **System status**. |
| **That file is too large. The limit is ...** | Above `UPLOAD_MAX_*_MB`. | Raise the variable and redeploy. |
| **Your session ended before this finished. Sign in, then try again.** | The session ended while the file was uploading. | Enter the access code in the **Session ended** dialog, then retry the upload. |
| **That file type is not allowed here. ...** | The extension is not accepted for that place (`lib/storage/file-rules.ts`). | Use an accepted type. |
| **This file changed after it was uploaded and was taken off the site. Upload it again.** | The stored object no longer matches what was verified. | Upload it again, and find out what wrote to the bucket. |

### Build and command line

| What you see | Cause | Fix |
| --- | --- | --- |
| Build fails: **The database's TLS certificate could not be verified (...)** | The provider's certificate is signed by its own authority, or the host name does not match. | Set `DATABASE_CA_CERT` (step 1). Only as a last resort add `sslmode=no-verify`. |
| `DATABASE_CA_CERT is not a PEM certificate, or base64 of one` | The value is something else, or was cut off. | Paste the whole certificate, or its base64. |
| `DATABASE_URL is not set; skipping migrations.` | The build had no database URL. | Expected only for a deployment without a database. |
| `VERCEL_ENV is "preview": skipping migrations and seed. ...` | A preview build. | Expected, see step 4. |
| `Database query failed (...)` | The text in brackets is the database's own error. | Check the URL, the role's permissions and that migrations ran. |
| `No terminal; pipe the PIN and pass --stdin.` | `admin:set-pin` without an interactive terminal. | `npm run admin:set-pin -- --stdin` with the code on the first line of input. |
| `Usage: npm run r2:cors -- https://example.com [more origins]` | No origin given, or one with a path or wildcard. | Give plain origins. |
| Build fails while downloading fonts | Usually a network fault. | Build again. |

### Signing in

| What you see | Cause | Fix |
| --- | --- | --- |
| **Setup is off** / **Reset is off** | `ADMIN_SETUP_TOKEN` is missing, shorter than 24 characters, or not redeployed. | Step 6. |
| **That is not the setup token.** | The pasted value differs. | Copy it again. |
| **Too many tries** with a countdown | Lockout, at most 15 minutes. | Wait, use a browser that has signed in before, or reset the code. |
| **Not connected yet** | The database variable is missing, or the database does not answer. | Set `DATABASE_URL` or restore the database. |
| Sign-in succeeds but you are sent back to the sign-in page | The site is reached over plain HTTP, so the browser drops the `Secure` cookie. | Use HTTPS. |
| **Cross-origin request refused.** | A proxy rewrites the `Host` header, or the request had no matching `Origin`. | Pass `Host` through unchanged. |

### Visitors and the public site

| What you see | Cause | Fix |
| --- | --- | --- |
| **System status** reads **Needs attention** and **Visitor addresses** reads **Unknown**; attempts read `From unknown`; the health check shows `"clientAddress":"unknown"` | The app trusts proxy address headers only on Vercel (`VERCEL` present) or with `TRUST_PROXY_HEADERS=1`. Without an address, per-address limits are skipped: only the site-wide ones apply, browsers that have never signed in lock only at 20 failures in total, and every download is counted rather than once per hour. | On Vercel, turn on the system environment variables. Elsewhere, see [Self-hosting](#self-hosting). |
| Attempts show an address that is not the person's own (a CDN's, say), and unrelated people hit lockouts or limits together | A proxy in front of the host, such as a proxied Cloudflare DNS record in front of Vercel. | Set the site's DNS record to DNS only, or accept the coarser limits. |
| **Too many downloads. Please try again later, it can take up to an hour** | More than 20 downloads a minute or 120 an hour from one address, or 600 a minute across the site. | Wait. |
| A change is not showing on the site | Pages are cached for up to five minutes. Saving in the dashboard refreshes them, and public pages open in the same browser update by themselves; editing the database or bucket by hand does neither. The first visit after expiry can still get the old copy. A visitor moving around the site may also see a page they already opened for up to five minutes. | After a save, reload the page on other devices and browsers. After a change made by hand, reload twice after five minutes, or save anything in the dashboard. Check the item is **Live**, not **Draft** or **Hidden**. |
| Images fail through `/_next/image`, or the console reports a content security policy violation | `R2_PUBLIC_BASE_URL` or the endpoint changed after the last build. | Redeploy. |
| **Downloads are unavailable right now** (the API says **Downloads are not available right now.**) | Database or storage is missing or failing, storage did not answer within 3 seconds, or the stored file is gone or has changed. | Read the logs. |
| **This file is no longer available** | The download is a draft, its category is hidden, or the file was removed or marked broken. | Publish it, or add the file again. |
| Contact form: **Could not send right now. Please email me directly.** (or **... Please try again later.** when the site shows no email address) | `RESEND_API_KEY` is missing, Resend refused the message, or the request's `Origin` did not match its host. The browser's network panel shows which: the API answers **Email service not configured.** (500), **Please send the form from kareem.video.** (403), or the same sentence as the form (502 when Resend refused). | Set the key and redeploy; read the `Resend error` log line, which has the status; or pass `Host` through unchanged in any proxy. |
| Contact form: **Too many messages just now. ...** | 5 per ten minutes per address, or 60 per hour in total. | Wait. |

## Self-hosting

The app also runs as an ordinary Node server: build, apply migrations, start.

```bash
npm run build
```

```bash
npm run db:migrate
```

```bash
npm start
```

Seed once with `npm run db:seed` if you want the default content. Put a reverse proxy in front for HTTPS, and:

- Have the proxy **overwrite** `X-Forwarded-For` and `X-Real-IP` with the real client address, remove any incoming `X-Vercel-Forwarded-For`, and only then set `TRUST_PROXY_HEADERS=1`. If the proxy passes client-supplied values through, anyone can fake their address and get around lockouts. Without the variable addresses are unknown, per-address limits are skipped and only the site-wide ones apply.
- Set a request body size limit in the proxy, for example 2 MB. Files never pass through the app, and the app refuses larger API bodies itself, but the framework may buffer a body before that check.
- Pass the `Host` header through unchanged, with the value the visitor used. The CORS button trusts an `Origin` that matches `Host`.
- The `.next/cache` directory may be kept between deployments to speed up builds. `npm run build` deletes `.next/cache/fetch-cache` first, so content cached by an earlier build is not reused; running `next build` directly skips that.

Outside Vercel, the home and downloads pages answer `Cache-Control: s-maxage=300` with no `stale-while-revalidate`. A shared cache in front of the app may keep them for five minutes; a save does not clear it.

**See that it worked:** check 3 above shows your real address, and **Visitor addresses** reads **Seen**.

## Changing or recovering the access code

While signed in: **Security**, **Change access code**. Every other device is signed out.

If it is lost: set `ADMIN_SETUP_TOKEN` again (step 4), redeploy, then use **Lost the code? Reset with the setup token** on the sign-in screen, and remove the token again. Or run `npm run admin:set-pin` against the database, which also lifts any lockout.

## Upgrading

Deploy the new code. On Vercel, `vercel-build` applies new migrations before building. Elsewhere run `npm run db:migrate` before starting the new version. There are no down migrations, so back up the database before an upgrade that changes the schema. On Supabase, enable row level security on any new table.

## Backups

The app does not back anything up.

| Data | Where it lives |
| --- | --- |
| Titles, categories, ordering, settings, counts, the access code hash, sessions | Postgres |
| Uploaded files | The two R2 buckets |

Use your provider's database backups, or take your own:

```bash
pg_dump "<your connection string>" -Fc -f kareemvideo.dump
```

A dump contains the access code hash and visitor addresses, so store it accordingly. Copy the buckets separately. The two must be restored together: a database restored to an earlier point can refer to files deleted since, and files uploaded after that point are invisible to the app, which never lists bucket contents. A restore into new buckets must keep the same object keys.
