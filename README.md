# Booking System

Bookings for resorts, event places, and other properties. One codebase, two apps:

- **Owner app** at `/manage`: staff manage properties, prices, rules, photos, staff accounts and settings.
- **Customer website** at `/`: guests browse published properties, check availability and send booking requests; staff confirm them.

Each business that buys the system gets its own separate copy, with its own name, logo, data and database.

## What's built so far (steps 1–5 of 6)

| Area | What works |
|---|---|
| Staff logins | Email + password, 3 roles (Admin, Manager, Front desk), optional 2-step login, deactivating someone signs them out immediately |
| Properties | Add, edit, show or hide on the website, archive, photos, extras (add-ons) |
| Rooms, cottages & spaces | Types booked by night, day or hour; units (e.g. room 101); prices, weekend prices, extra-guest fee, holiday prices; booking rules |
| Settings | Business details, logo, brand colour, currency, number format, time zone, weekend days, taxes & fees, online-request rules |
| Bookings | Phone and walk-in bookings: search all properties for free units, pick units, find or add the guest, extras, discount, price preview, confirmed or pencil (hold until a time) |
| No double bookings | A database rule refuses overlapping bookings for the same unit, including cleanup time between events; expired holds are released automatically |
| Statuses & payments | Confirm, check in, complete, cancel (with reason), no-show; record payments, void with reason (managers), optional deposits per type (waivable by managers) |
| Guests | Guest list and history, no-show count, staff notes, blocking |
| Date blocks | Block a unit for repairs, owner use or a booking taken elsewhere |
| Guest link | Every booking has a private link showing the booking, to send by text or chat app |
| Calendar | Rows = rooms and spaces, columns = days (or hours in day view); bookings as bars; click an empty spot to book it |
| Today | Dashboard shows today's arrivals, departures, events, and pencil bookings ending soon |
| Offline backup | Printable 7-day list per property, and a morning email with the same list |
| Going live | Docker image, first-time setup page, timed jobs, step-by-step guide in [docs/DEPLOY.md](docs/DEPLOY.md) |
| Customer website | Home page with published properties, property pages (photos, amenities, rules, map), a calendar for picking dates (fully booked dates are crossed out), availability search by night / day / hour, price breakdown with taxes |
| Online requests | Guest sends a request → a free unit is held automatically until the hold time runs out; limit on open requests per phone/email; blocked senders refused; "I'm not a robot" check (Turnstile, when keys are set); switch in Settings to turn requests on |
| Requests inbox | Staff see waiting requests, get an email and a pop-up with a chime; confirm, decline, extend the hold, or decline & block the sender; reminder email 2 hours before a hold runs out |
| Guest emails | Request received, confirmed, declined, cancelled, expired; failed emails are retried by the timed job |
| Guest self-service | Private link shows the booking; guests can cancel online until the cut-off |
| Guest accounts (optional) | Sign up with email confirmation, sign in, forgot password; "My bookings" shows every booking made with that email |
| Reports | Managers and admins: occupancy per type (nights, days or hours, minus blocked days), money booked vs collected, still to collect, payments by method, bookings by source, how online requests ended; any date range and property |
| Spreadsheets | Download bookings, payments and occupancy for the chosen period as CSV (opens in Excel or Google Sheets) |
| Import bookings | Managers and admins: bring in existing bookings from a CSV file (Bookings → Import). Every row is checked and shown before saving; clashes are left out, agreed prices and earlier payments are kept, and guests aren't emailed |
| Change log | Every change records who made it and when; admins can search and filter it, and see what changed |
| Remove guest details | Admins can remove a guest's name, phone, email, notes and online account on request (also from the change log); bookings and amounts stay for reports |
| Export everything | Admins can download all business data as one JSON file (Settings → Your data); passwords and login secrets are left out |

## Setting it up on your computer

You need **Node.js 22** and **Docker Desktop** (running).

```bash
npm install                 # install everything
cp .env.example .env        # then put a long random value in BETTER_AUTH_SECRET (command is in the file)
npm run db:up               # start the local database (in Docker)
npm run db:migrate          # create the tables
npm run db:seed             # optional: demo properties and demo staff accounts
npm run dev                 # start the app
```

Then open <http://localhost:3000/manage/login>.

**Demo accounts** (from `npm run db:seed`), all with password `demo-password-123`:

| Email | Role | Can see |
|---|---|---|
| admin@example.com | Admin | Everything |
| manager@example.com | Manager | Demo Beach Resort |
| frontdesk@example.com | Front desk | Both demo properties (read-only setup) |

**No demo data?** Create your own first admin instead:

```bash
npm run create-admin -- --email you@example.com --name "Your Name"
```

It prints a random password once. Sign in, change it under **My account**, and turn on 2-step login.

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the app on <http://localhost:3000> |
| `npm test` | Run the quick automated tests |
| `npm run test:integration` | Run the database tests (uses the separate test database) |
| `npm run test:e2e` | Run the browser tests (clicks through the app; uses the dev database) |
| `npm run typecheck` | Check the code for type mistakes |
| `npm run lint` | Check code style and common mistakes |
| `npm run db:up` | Start the local database |
| `npm run db:migrate` | Apply database changes |
| `npm run db:studio` | Browse the database in your browser |
| `npm run db:demo-bookings` | Add sample bookings for the next two weeks (development only) |
| `npm run job -- daily` | Send the morning emails now (saved to `storage/outbox` without an email service) |
| `npm run build` | Build the production version |

## How the code is organised

```
prisma/schema.prisma         database tables
prisma/migrations/           database changes, in order
prisma/seed.ts               demo data
scripts/create-admin.ts      create the first admin for a new copy
src/app/(site)/              customer website: home, /p/[slug] property pages, request form, /b/[token] guest page, /account
src/app/manage/              owner app pages and their save actions (actions.ts)
src/app/api/                 login endpoints and photo files
src/components/manage/       shared owner-app screen pieces
src/lib/                     business logic: permissions, money, times, settings, storage
src/lib/dal/                 data access: every read checks who is signed in (public.ts only returns published things)
src/lib/bookings/online.ts   online requests, guest cancelling, extending holds, blocking senders
src/lib/import/              importing existing bookings from a spreadsheet
src/lib/notify.ts            guest and staff emails
src/lib/guest-auth.ts        optional guest accounts (separate from staff logins)
src/lib/validation/          form rules (required fields, valid prices, opening hours…)
```

Rules worth knowing:

- **Every save action checks permission on the server**, never just in the screen. See `src/lib/dal/staff.ts` and `src/lib/permissions.ts`.
- **Money is stored in the smallest unit** (e.g. cents) as BigInt, so there are no rounding errors. See `src/lib/money.ts`.
- **Nothing about a business is hard-coded.** Names, logo, currency and rules come from Settings, so the same code can be sold to other owners.

## Notes

- This uses Next.js 16 with Cache Components. Pages read the database inside `<Suspense>` boundaries; see `AGENTS.md` and the docs in `node_modules/next/dist/docs/`.
- After changing `prisma/schema.prisma`, run `npm run db:migrate` and **restart** `npm run dev`; the running server keeps the old database client.
- The no-double-booking rule is written by hand in `prisma/migrations/*_bookings/migration.sql` (Prisma can't express it). Keep it when editing migrations.
- On Windows, run tests with `npm test` (not `npx vitest`). Git Bash reports the drive letter in lowercase, which breaks the test tool; `scripts/run-vitest.mjs` fixes that.
