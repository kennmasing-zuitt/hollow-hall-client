# My bookings, booking details and cancellation

Tickets: EBS-12, EBS-13, EBS-22, EBS-42, EBS-91, EBS-96. Status: MVP. Refund status is Post-MVP in the EBS TSD (cancellation stays).

Routes: `/my-bookings`, `/bookings/:ref`

## Sub-features

- Tabs Upcoming / Past / Cancelled with counts.
- Booking details with the QR and cancel. Cancel booking shows whenever the server says `cancellable` (paid and free bookings alike); after a cancel the band reads Booking cancelled with Refund pending, then Refunded once a GET says so. Past the cutoff the page points to the organiser. No retry control for the buyer (retry is admin only). One row per tier bought (`items`: type, qty × name, unit price, line total) and the booking total once in the Paid row.
- The Download ticket (PDF) button is disabled: the server has no PDF ticket. Add to calendar is built in the browser.

## How to get to it (user POV)

- Header: My bookings.

## Driving it with verify-hh

```bash
npm run verify -- signin --as customer
npm run verify -- shot /my-bookings --width 390,1440
npm run verify -- flow book   # the new ref must appear here, with two ticket rows and one total
```

Mocks on: `npm run verify -- flow refunds --width 390,1440` (pay for event 2, cancel, Refund pending, Refunded).

Real API (`up --mocks off`):

```bash
npm run verify -- flow real-bookings --width 390,1440
npm run verify -- flow real-refunds --width 390,1440   # paid booking, cancel through the page, refund
```

Stripe test mode (`up --mocks off --provider stripe`): `flow real-stripe` pays with Stripe.js, then cancels through the page and waits for the server's `refunded`.

## What proves it works

- A booking just paid appears as a row linking to /bookings/<ref>.
- `flow book` (mocks): the confirmation Tickets block and the My bookings row each have 2 `[data-test=booking-line]` with a type, a unit price and a line total each (6 cells), the details have 2 order lines and one `[data-test=booking-amount]`, and the QR `data-payload` matches `^HHB1:HHB-\d{6}-\d{4,}\.[2-9A-HJKMNP-TV-Z]{6}$`.
- `flow real-bookings` (real API, v1.3.0, run 2026-12-09, 26 of 26 checks): `GET /bookings` is a page (`page`, `pageSize`, `total`, `totalPages`) with the new ref and no `qrCode`; `GET /bookings/:ref` has `qrCode` equal to the QR `data-payload`; detail line count equals `items.length`; the confirmation block and the My bookings row show type, unit price and line total for every item; signed out 401, `HHB-1` 404, `limit=0` 422; the admin account gets 404 and "Booking not found" for the customer's ref. The seed has only single-tier events, so the real run had one line; two lines are covered by `tests/bookings-real-api.test.js`.

- `flow refunds` (mocks, 2026-12-09, 6 of 6 checks): a paid booking shows Cancel booking and the cutoff; the dialog says `Refund: ₱3,500.`; right after the cancel the band says Your refund of ₱3,500 is being processed with Refund pending and no "Refunded"; the page reaches Refunded by itself with `₱3,500 was refunded to your GCash.`; no Cancel booking and no retry text afterwards.
- `flow real-refunds` (real API, v1.3.0, fake provider, 2026-12-09, 17 of 17 checks): `GET /bookings/:ref` has `cancellable: true`, `cancelUntil`, `serverNow` and `refund: null`; the page's one `POST /bookings/:ref/cancel` (no body, `X-CSRF-Token`) is 200 `status: cancelled`, `refund { status: pending, amount == total, reason: buyer_cancel }`; the page shows Refunded only after a later `GET` answered `refunded`, without a reload, with `₱12,500 was refunded to your Card.`; a second cancel is 409 `not_cancellable`, `HHB-1` is 404, `POST /bookings/:ref/refund` is 404 (no buyer retry route), an event inside 24 h answers 409 `cancel_closed` and the page has no button, signed out is 401.
- `flow real-stripe` (Stripe test mode, 2026-12-09): the cancel is made through the page: 200 cancelled with the refund pending for the full amount, then the server reports `refunded` for the same amount and the page shows Refunded.
- `tests/refunds-real-api.test.js` (real transport, a throwing mock adapter asserted at 0 calls): refund pending/refunded/failed, nothing paid (`refund: null`), ineligible, 409 both codes, 404, 401, 403 CSRF retry, ambiguous cancels (network, 5xx before and after the commit), late reads, unmount and route change during a poll, Check again after 20 reads. A failed or forever-pending refund cannot be produced on the local stack (the fake provider settles at once); those are test-only.

## Gotchas

- Read lines from `booking.items`, never from the `tier` alias (the first line only).
- The QR code is on `GET /bookings/:ref` only (confirmed, owner). The list has none; a pending or cancelled booking shows none.
- A cancel with no clear answer (no response, timeout, 5xx) may have committed: the page reads the booking before it shows an error (`cancelOutcome` in `src/mods/refunds/lib/cancel.js`). The cancel answer is always `refund.status: pending`; `refunded` and `failed` only come from a GET.
- Another user's ref and a malformed ref are both 404 on the real API ("Booking not found").
- The ref is visually hidden in the list (Figma). Check `a[href$="/bookings/<ref>"]`, not the visible text.
