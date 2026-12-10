---
name: verify-hh
description: "Drive the Hollow Hall client (Vue 3, mock API) like a user and capture proof: screenshots at 390/1440, whole journeys, layout checks. Use before calling any UI change done, to reproduce a bug, or to attach evidence to a PR."
---

# Verify Hollow Hall

`npm run verify -- <command>` runs one isolated instance per checkout: a production build served by `vite preview` on a free port, plus headless Chrome. Every command prints one JSON object. On failure it has `error` and a `hint` that says what to do. Exit code 1 means a failed command or check.

Read [`features/README.md`](features/README.md) first: it maps every route to its feature file, with the commands that drive it and the end state that proves it works.

## Launch

```bash
npm ci                                   # once per checkout
npm run verify -- up --label EBS-50      # build + serve + Chrome; about 5 s
```

Ready means `up` printed `"ok": true` with a `base` URL. Default (or `--mocks on`) is the unchanged mock mode: a reload (`reset`) drops sign-in, holds and new bookings. `--no-build` reuses only a recorded build with matching source, mode and dist fingerprint; doctor detects overwritten output.

For local real-API proof (one-step startup):

```bash
npm run verify -- up --mocks off
npm run verify -- doctor
npm run verify -- signin --as customer   # or admin; server demo seed users
npm run verify -- flow real-smoke --width 390,1440
npm run verify -- down
```

`HH_SERVER_DIR` defaults to `~/projects/hollow-hall-server` (install its dependencies first). Startup invokes that repository's own verify stack: private rs0 MongoDB, migrations, mail catcher, fake payment provider, then its demo-user seed and `seed-events`. It refuses an existing server state; a non-release checkout is reported as a warning in `ownedServer.release`. `down` stops only the recorded owned stack, not an externally supplied API. Server tracked files are never edited.

Payments with Stripe test mode (EBS-93 only; the key file is not read by any other command):

```bash
npm run verify -- up --mocks off --provider stripe   # server in Stripe test mode + a client build with the TEST publishable key
npm run verify -- flow real-stripe --width 390,1440
npm run verify -- down && npm run build              # leave a dist/ without the key
```

`--provider fake|stripe` needs `--mocks off` and the managed server (no `--api`). For `stripe`, `STRIPE_PUBLISHABLE_KEY` is read from `~/.config/hollow-hall/stripe-test.env` (or `STRIPE_ENV_FILE`), checked for the `pk_test_` prefix and passed to vite only as `VITE_STRIPE_PUBLISHABLE_KEY`; the server's own `up --provider stripe` reads `STRIPE_SECRET_KEY` from the same file. No key is ever printed, logged, recorded in `build.json` (it keeps `provider`) or put in the evidence; every other build gets an empty key. `--no-build` refuses a provider mismatch.

Startup also seeds `src/mocks/events.js` through the same-origin proxy: seeded admin sign-in, session cookie + CSRF, draft → PATCH → publish → public readback (and cancel for cancelled mock events). `up` reports `runtime.mockupSeed`: created/published/cancelled counts and every omitted field or rejected event with its reason. No prices are invented. Missing stock maps to 100; **WAKAS AT SIMULA** has GA 100 and VIP standing 3 for mandatory mixed-tier and low-stock checkout proof. Sold counters cannot be written, so mock sold-out flags are reported, not faked. The mock Skybox's maxParty is 6 (the server maximum) and is sent; array-shaped goodToKnow, featured and vipStory are unsupported and reported. Past same-day starts may fail publish; their server response stays in the summary.

Alternatively, seed and start a local server yourself, then `up --mocks off --api http://127.0.0.1:<port>`. External APIs are **not** seeded automatically: explicitly run `npm run verify -- seed-mockup` after startup if wanted. Repeating that command matches title + start through the admin API and skips existing events; fresh owned stacks start empty. Only loopback HTTP origins are accepted (no paths or credentials). `signin` reads the versioned demo fixtures in `HH_SERVER_DIR/src/scripts/seed.ts`, never `.env`; the seeded emails are `user@example.com` and `admin@example.com`.

Event and tier `photoId`s in either mode resolve via `src/lib/photos.js` to the bundled mock-up image and original credit; unknown ids keep the null-photo placeholder. Profile photos are unaffected. `real-events` checks a published mock-up image and credit at both widths; `real-checkout` requires WAKAS mixed-tier (4 GA + 2 VIP) and stock (3 VIP refuses 4 with the server's 422 message) rather than reporting skipped cases.

Both modes build with `/api`; real mode sets `VITE_USE_MOCKS=false`. A loopback Vite preview proxy serves client and API on one origin, adding `/v1` to unversioned API paths. Local-only HTTP tradeoff: the proxy translates its same-origin Origin header to the server verify allowlist and sends `X-Forwarded-Proto: https`. It preserves the Secure/HttpOnly/SameSite cookie flags; Chromium accepts Secure cookies on trustworthy loopback origins. This is not TLS/transport-security proof. No application API adapter or production config changes.

Flows named `real-*` require mocks off; all other flows require mocks on. The lead runner uses this naming convention to separate passes. `real-smoke` checks demo sign-in, server fixture event titles, and `/auth/me` after a full reload, with screenshots at both widths. `real-events` reads the seeded events from the API and checks Home, Events (list, search, filters, empty state) and the event pages (listed, unlisted, draft, sold out, past) against it. `real-auth` registers a new account through the UI and checks sign-up, reload, sign-out, sign-in, a wrong password, the CSRF header and the absence of demo links against the server. `real-account` signs in as the seeded customer and drives `/account/profile`: the form equals the server profile, a save (names trimmed, `0917…` stored as `+639…`) survives a reload and a fresh GET, a 422 from the server, a photo upload (progress line, one `<32 hex>.png` in `HH_SERVER_DIR/.verify/photos` with the same bytes, replaced by a JPG), refused photos, the unsaved-changes confirm, and the admin seeing their own data after the customer. It puts the seeded name back at the end. `real-payments` pays through the UI against the fake provider (decline, retry with a new key, one confirmed booking with `HHP-`/`HHB-` refs, key replay 200, paid hold 409, pending card, lease 409, GCash redirect to `fake-pay.invalid` and back); `real-stripe` does decline, success and a refund with Stripe.js, cancelling through the booking page (see `features/checkout.md`); `pay` is the mock-mode version. `enquiry` (mocks) and `real-enquiry` (real API) drive the Skybox enquiry (see `features/skybox-enquiry.md`): the copy promises no hold or payment link, the sent screen shows the server ref and stored mobile, a double click makes one row, 422/409/401, and the admin reads the ref back with no reply. `refunds` (mocks) and `real-refunds` (real API, fake provider) drive the buyer cancel and the refund: Cancel booking from the server's `cancellable`, the cancel answer is Refund pending, Refunded only after a GET says so, 409/404/401 from the server (see `features/my-bookings.md`). `admin-events` (mocks) and `real-admin-events` (real API) drive the organiser events editor (see `features/admin-events.md`): City and Category, the server's 422 limits and keys, five tiers at most, publish problems, Unlisted, the one Pick, tier order, a real booking, and Cancel event with the refund wording (refunds _started_, "Refunded" only when the server says so). `admin-bookings` (mocks) and `real-admin-bookings` (real API) drive the organiser Bookings page (see `features/admin-bookings.md`): the list (12 a page, matching count, page 2), a two-tier booking as "2× GA, 1× VIP" and as two detail lines, the no-match state, and the Export CSV file (12 columns, one row per tier, total on the first line only); the real flow also checks 401/403/422/404 and compares the screen with direct API calls. `admin-enquiries` (mocks) and `real-admin-enquiries` (real API + the server's mail catcher) drive the organiser Enquiries inbox (see `features/admin-enquiries.md`): the list (12 a page, counts, page 2), a reply shown as Sent with a date and the buyer's address, the status New -> Replied; the real flow also compares the screen with direct API calls (status filter, page 2, a page past the end), reads the catcher (recipient, subject, text hash) and checks a refused reply (502, Failed, no date, the text kept, the enquiry still New), its retry, a double click and 401/403/404/422. `admin-refunds` (mocks) and `real-admin-refunds` (real API, fake provider) drive the organiser Refunds page (see `features/admin-refunds.md`): the list and chips, the Failed filter, a page past the end and a refused page (422), a retry ("Retry started", Refund pending, Refunded only when a later read says so); the real flow makes 13 refunds through the API (hold, `tok_test_ok_*` payment, cancel), puts three into failed and one into pending by writing the verify database only, checks 401/403/404/409/422/CSRF 403, five parallel retries (one 200), compares the screen with direct API calls, drives a double click on Retry and shows the server's 403 sentence for a session that is no longer admin. `recovery` (mocks) and `real-recovery` (real API + the server's mail catcher) drive password recovery (see `features/password-recovery.md`): Forgot password? on the sign-in password step, the same "We've sent a reset link." for a known and an unknown email, the four states of the emailed link (form, 'Link used or expired', 'Invalid reset link', 'Password reset'), "Password is too long." for 37 × ñ, and no token in the address bar, storage, cookie or resource list; the real flow plants links in the VERIFY database only, prints the timing of 5 known and 5 unknown requests, reads the catcher (one mail for the known address, none for the unknown one), checks 400/410/422/200 with the other open link cancelled, every session of the user ended (a second cookie jar and the signed-in tab) and the old and new passwords. `real-bookings` signs in as the seeded customer, makes a booking through the server (`POST /holds`, then `POST /holds/:id/payments` with a fake-provider `tok_test_ok_*` token, polling `GET /payments/:id`; two tiers when a seeded event has two on sale, else one), checks the API (`GET /bookings` page with the new ref and no `qrCode`, `GET /bookings/:ref` with `qrCode` `HHB1:<ref>.<6 chars>`, `items` adding up to the total, 401 signed out, 404 for `HHB-1`, 422 for `limit=0`), then My bookings, the details (one row per item, the total once, QR payload equal to the server's, PDF disabled) and the confirmation (email line only when the server sends `confirmationEmail`), and last the admin account opening the customer's ref (404, "Booking not found", no QR).

Regression and release evidence (EBS-101, see `features/release-evidence.md`): `real-journey` (register with padded names, a two-tier hold, a declined then a good card, the QR, the enquiry reply, the CSV, cancel and refund, a refund retry, then the mail audit), `real-resilience` (stale identity, parallel reads, a wrong browser clock, answers lost after the server committed, CSRF and cookie, ownership), `real-layout` (11 screens at the widths you give with `--width 390,768,1440,1920,2560,3840`, keyboard and focus, deep links, back and forward) and `real-release` (run last: every booking this run made ends refunded, mail only to example.com, no secret in the saved evidence). They make their own users and bookings through the page or the API, never touch a hosted system, and print every check with its detail; no token, QR secret, cookie, CSRF value or key reaches their output. `npm run verify -- release [--out dir]` (after `down`) runs `format:check`, `lint`, `test` and `build`, saves the commands, exit codes, test counts and the gates NOT run to `release.json`.

## Doctor

Run it first whenever anything looks off:

```bash
npm run verify -- doctor
```

It checks: both processes alive, the app and Chrome answer, the build matches the current files (any edit after `up` makes it fail with "run `down` then `up`"), the Vue app mounted, who is signed in, and the current page.

## Drive

```bash
npm run verify -- signin --as customer          # or admin; through the real sign-in page
npm run verify -- go /events/1                  # moves inside the app, no reload
npm run verify -- shot /events/1 --width 390,1440 --full
npm run verify -- text h1                       # what a user reads
npm run verify -- eval 'document.title'
npm run verify -- flow --list                   # book, pay, refunds, guards, admin, tour, checkout-limit, real-*
npm run verify -- flow book --width 1440,390    # whole journey, a screenshot per step
npm run verify -- fit admin                     # admin pages fit 390 px (scripts/check-admin-390.mjs)
npm run verify -- fit wide                      # public content stays in the 1920 px column (scripts/check-wide.mjs)
```

- Selectors and journeys live in `scripts/verify/project.mjs`. Add a flow there when a ticket adds a journey; don't paste long `eval` scripts into PRs.
- `go` to the page you are already on runs no route guard. Go somewhere else first.

## Evidence

Files go to `.verify/evidence/<label>/` (git-ignored). `down` keeps them. Proof standards:

- Exercise the real user path (the sign-in page, the Book button), not store setters, unless the feature map says otherwise.
- Capture the action and the result: the steps of a flow, not only the last screen.
- UI change: screenshots at 390 and 1440 of every changed page, plus `fit admin` or `fit wide` when layout changed.
- Bug fix: the failing output before the fix and the passing output after it, from the same command.
- When the change is visible (a page, a state, a message), embed the screenshots in the PR: `npm run verify -- publish --pr <N> --label <label> --only <screen>,<screen>` pushes them to the `verify-evidence` branch (`pr-<N>/<label>/`, never merged) and prints Markdown (390 and 1440 side by side, pinned to that commit). Paste it under `## Evidence` at the end of the PR body. Pick the screens the change touched, with the real-API label first, not the whole tour. `--dry-run` shows the files and Markdown without pushing.
- When nothing visible changed (config, a client module with no new screen state), paste a short output snippet instead: the flow's check lines, trimmed.
- In the Verification section, give each command with its ok/rc line. Say what you did not check.

## Cleanup

```bash
npm run verify -- down --dry-run   # shows what it would stop and delete
npm run verify -- down             # stops only what `up` started (by process group), deletes the Chrome profile; keeps evidence
```

Never kill Chrome or vite by name: other checkouts and agents may run their own.

## Helpers

- `scripts/verify/cli.mjs`, `core.mjs`: shared core (copied from the Hermes `verify-core` skill; change it there first).
- `scripts/verify/project.mjs`: this app's layer (build/serve, demo users, sign-in, flows, `fit`).
- `tests/verify-feature-map.test.js`: fails when a route in `src/router/index.js` is missing from the feature map or from `flow tour`.

## Keep it current

A PR that adds or changes a route, journey or check updates the feature map and, when useful, a flow. Run `npm run verify -- flow tour` before handing over a change that touches routing, guards or layouts.
