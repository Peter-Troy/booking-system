# Going live with Coolify

This guide puts one copy of the booking system on a rented server. You'll repeat steps 4–7 for each buyer's copy later. Each copy gets its own app and its own database.

## 1. What you need

| Item | Notes | Typical cost |
|---|---|---|
| A rented server (VPS) | Ubuntu 24.04, at least 2 CPUs and 4 GB memory. Pick a data center close to your guests. | about $5–10/month |
| A domain name | e.g. `yourbrand.com`. You'll use a subdomain like `book.yourbrand.com`. | about $10–20/year |
| A private GitHub repository | Holds this code. Coolify installs updates from it. | free |
| Off-site backup storage | Cloudflare R2 or Backblaze B2 (S3-compatible). | free–cents/month |
| An email service (SMTP) | For the morning emails, e.g. Resend, Brevo, or your mail host. Optional at first. | free to start |

## 2. Install Coolify on the server

Follow the install guide at <https://coolify.io/docs>. It is one command run on the server. When it's done, open Coolify in your browser and create your admin login.

## 3. Point your domain at the server

At your domain provider, add an **A record** for `book` (or the name you want) pointing to the server's IP address. Coolify sets up the secure https link automatically once this works.

## 4. Create the database

In Coolify: **Project → New resource → PostgreSQL 17**.

- Note the connection address Coolify shows (the "internal URL"); the app uses it as `DATABASE_URL`.
- **Backups:** open the database → *Backups* → add your S3 storage → schedule **every hour** (`0 * * * *`) and keep 30 days.

## 5. Add the app

**New resource → Application → your GitHub repository**.

- **Build pack:** Dockerfile
- **Port:** 3000
- **Domain:** `https://book.yourbrand.com`
- **Persistent storage:** add a volume mounted at **`/data`** (photos and saved emails live here). Include it in backups.
- **Health check path:** `/manage/login`

**Environment variables:**

| Name | Value |
|---|---|
| `DATABASE_URL` | the database's internal URL from step 4 |
| `BETTER_AUTH_URL` | `https://book.yourbrand.com` |
| `BETTER_AUTH_SECRET` | a long random value, made with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
| `CRON_SECRET` | another long random value |
| `SETUP_TOKEN` | a one-time code for step 6 (16+ characters) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | from your email service (leave empty to start; **needed before the website takes requests**) |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | free "I'm not a robot" check from Cloudflare (needed before the website takes requests) |

Click **Deploy**. On every start, the app applies any new database changes by itself.

## 6. First-time setup

Open `https://book.yourbrand.com/setup`, enter the `SETUP_TOKEN`, your business name, your login, currency and time zone. Then:

1. Sign in at `/manage/login`.
2. Turn on 2-step login under **My account**.
3. In Coolify, **remove** `SETUP_TOKEN` and redeploy. (The setup page also disappears by itself once an account exists.)

## 7. Timed jobs

In Coolify, open the app → **Scheduled tasks** and add:

| Name | Command | Schedule |
|---|---|---|
| Release expired holds, send reminders and retry emails | `node job.mjs frequent` | `*/5 * * * *` (every 5 minutes) |
| Morning summary email | `node job.mjs daily` | `0 6 * * *` (6:00 server time; adjust to your mornings) |

Holds are also released whenever someone books, so nothing breaks if a job runs late.

## 8. Monitoring

- **Down alerts:** create a free check at UptimeRobot (or similar) for `https://book.yourbrand.com/manage/login`. It must run outside your server.
- Check Coolify's logs if something looks wrong.

## 9. Test a restore (do this before go-live, then monthly)

In Coolify, restore the latest backup into a **new, separate** database, and check it contains your bookings. A backup you've never restored might not work.

## 10. Go-live checklist

- [ ] Settings: business details, logo, currency, time zone, weekend days, taxes and fees
- [ ] Properties, rooms/cottages/spaces, prices, special prices, deposits, rules, photos
- [ ] Staff accounts with the right roles and properties
- [ ] 2-step login on for every admin
- [ ] Bring in your existing future bookings: **Bookings → Import** (download the template, fill it in, check the preview, import). Do this after prices and rooms are set up. Guests are not emailed
- [ ] Train staff on: new booking, calendar, payments, cancelling
- [ ] For the first week, keep the paper book too, and print the week each morning (**Calendar → Print week**)
- [ ] Backups running, restore tested, down alerts set up

## Go-live 2: opening the website to guests

Do this after the owner app has run smoothly for a while.

- [ ] Email service (SMTP) set up and tested: guests get their links by email
- [ ] Turnstile keys added (Cloudflare dashboard → Turnstile → add your domain)
- [ ] Each property: description, photos, amenities, house rules, cancellation policy, then **Show on website**
- [ ] Settings → Online booking: hold time, cancellation cut-off, open requests per guest, then switch on **Take booking requests on the website**
- [ ] Send yourself a test request from your phone; confirm it in the owner app; check both emails arrive
- [ ] Staff know to keep the owner app open (for the pop-up) and to answer requests before holds run out

## Your data and guests' privacy

- **Full export:** Settings → Your data → **Export everything** downloads all business data as one JSON file. Do this before cancelling a buyer's copy, and give them the file. Photos are not inside it: copy the photo storage folder or bucket too.
- **A guest asks to be forgotten:** open the guest (Guests → name) as an admin → **Remove personal details**. Their bookings must be finished, cancelled or declined first. Emails already sent can't be recalled; mention this if asked.
- **Backups still hold old data** for up to 30 days, until they roll over. Say so in your privacy policy.

## Updating

Push changes to GitHub → Coolify builds and redeploys. Database changes apply automatically on start. Update your own copy first, check it, then buyers' copies.
