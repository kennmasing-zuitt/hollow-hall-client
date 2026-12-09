# Admin: refunds

Tickets: EBS-23, EBS-100. Status: Post-MVP in the EBS TSD (FE-024). Wired to the real API (hollow-hall-server v1.3.0); mock mode follows the same contract.

Routes: `/admin/refunds`

## Sub-features

- List: 12 a page, newest update first, status chips (All / Pending / Refunded / Failed) with the server's counts (they ignore the filter), page links. A page past the end shows the last page the server sends and the address follows; a page the server refuses (422, for example `?page=100001`) starts again at page 1.
- Retry on a Failed row only (amount no more than paid; the server checks again). The click sends one request, even for two clicks in one tick. The server answers 200 with the refund as `pending` and attempts + 1: the toast says "Retry started" and the row reads Refund pending. Refunded appears only when a later read says so: the page reads the list again at once and keeps asking every 3 s (20 times) while any refund is pending.
- A retry that did not work shows the sentence under the row and reads the list again: 404 "Refund not found.", 409 "Only a failed refund can be retried." or "This refund is more than the amount paid, so it cannot be retried." (the server's words). No answer at all, or a 5xx, may still have been accepted: the row says "We could not confirm the retry. Checking the refund status." and the list is read again; the page never calls it failed or sent.
- A late answer never overwrites a newer read, and nothing changes after the page is closed or for a row that is no longer on the page.
- States: loading, empty, no match, error with Try again; a 403 shows the server's sentence ("Administrators only.") with no Try again.

## How to get to it (user POV)

- Open `/admin/refunds` as an admin (the organiser navigation has no Refunds item). A customer who opens the address is sent to No access by the router before any request.

## Driving it with verify-hh

```bash
npm run verify -- flow admin-refunds --width 390,1440          # mocks on: list, Failed filter, last page, retry -> Pending -> Refunded
npm run verify -- up --mocks off                                 # local hollow-hall-server v1.3.0, fake provider
npm run verify -- flow real-admin-refunds --width 390,1440       # real API, see below
```

## What proves it works

- `flow admin-refunds` (mocks on) passes: the count equals the All chip and the chips add up; Retry shows only on Failed rows; the Failed filter lists only failed refunds; `?page=9` shows the last page and the address drops `page=9`; `?page=100001` (422) starts again at page 1; a retry shows the toast "Retry started", the row is Refund pending with no Retry button and the chips move one from Failed to Pending; the row reads Refunded by itself after the mock provider clock (5 s); a customer does not see the list.
- `flow real-admin-refunds` (mocks off, fake provider) passes, no mock adapter used:
    - Signed out, `GET /admin/refunds` and `POST .../retry` are 401 "Sign in required."; as the seeded customer they are 403 "Administrators only.".
    - 13 bookings paid with `tok_test_ok_*` and cancelled as the customer give 13 real refunds (each pending for its full amount, then refunded by the fake provider). The fake provider cannot be made to fail from outside, so three are put into `failed` and one into `pending` by writing the verify database only (`HH_SERVER_DIR/node_modules/mongodb`, URI from `.verify/server.json`, refused unless the database is `hollow-hall-verify`).
    - Admin `GET /admin/refunds` is 200 with exactly `items, page, pageSize, total, totalPages, counts`; `pageSize` is 12; a row has `ref, name, event {id,title}, amount, paid, reason, status, updatedAt, attempts` in pesos; `?status=failed` is 200 and all failed; `?status=&page=` is 200 like no filter; `?status=bogus` is 422 (`errors.status` "Choose a valid status."); `?page=0` is 422; `?page=9999` is 200 and the last page.
    - `POST /admin/refunds/HHB-000000-0000/retry` and a malformed ref are 404 "Refund not found."; a refunded ref is 409 `not_failed`; the over-paid failed ref is 409 `over_paid`; no CSRF token is 403 "Invalid CSRF token."; none of these changes the refund. Five parallel retries of one failed refund give one 200 (pending, attempts 2) and four 409 `not_failed`; a replay is 409; a later read shows it refunded.
    - The screen equals direct API calls: refs, count, chips and row statuses; `?status=failed` (the over-paid row has no Retry); page 2 (pager says 2); `?page=9999` (the address becomes the last page); `?page=100001` (page 1). A pending row shows as Refund pending without Retry.
    - A double click on Retry through the page sends one `POST .../retry` with no body; the answer is 200 pending with attempts + 1; the toast says "Retry started"; the list is read again; the API later says refunded with attempts 2; reopened, the row is Refunded and the chips equal the API.
    - A session that stops being admin under an open tab (sign-in as the customer from the same tab) shows "We could not load the refunds" with "Administrators only.", no list and no Try again.
- Not proved on the real server: a lost answer and a 5xx on the retry (covered by `tests/adminRefunds-real-api.test.js` and `tests/AdminRefundsPage.test.js`), a refund the provider fails by itself (the fake provider cannot be asked to from outside), Stripe or PayMongo.

## Gotchas

- The status labels are uppercased by CSS: match on `textContent`, not `innerText`.
- The real flow writes to the verify database for the failed and pending states: it never runs against any other database. Each run adds 13 refunds; run it on a fresh `up --mocks off`.
- The mock state lives in the page: a second `flow admin-refunds` finds fewer failed refunds (each run retries one). Run `reset` first.
- A pending row set in the database is settled by the server's reconciler after about 20 s; take the pending shot right away.
- A customer cannot reach the 403 screen from the address: the router stops them first. The flow gets it by signing in as the customer from the admin's open tab.
- There is no axios timeout in `src/api.js`: "no answer" means a dropped connection, not a slow server.
