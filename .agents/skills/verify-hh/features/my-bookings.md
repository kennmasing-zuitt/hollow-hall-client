# My bookings, booking details and cancellation

Tickets: EBS-12, EBS-13, EBS-22, EBS-42, EBS-91. Status: MVP. Refund status is Post-MVP in the EBS TSD (cancellation stays).

Routes: `/my-bookings`, `/bookings/:ref`

## Sub-features

- Tabs Upcoming / Past / Cancelled with counts.
- Booking details with the QR and cancel. One row per tier bought (`items`: type, qty × name, unit price, line total) and the booking total once in the Paid row.
- The Download ticket (PDF) button is disabled: the server has no PDF ticket. Add to calendar is built in the browser.

## How to get to it (user POV)

- Header: My bookings.

## Driving it with verify-hh

```bash
npm run verify -- signin --as customer
npm run verify -- shot /my-bookings --width 390,1440
npm run verify -- flow book   # the new ref must appear here, with two ticket rows and one total
```

Real API (`up --mocks off`):

```bash
npm run verify -- flow real-bookings --width 390,1440
```

## What proves it works

- A booking just paid appears as a row linking to /bookings/<ref>.
- `flow book` (mocks): the confirmation Tickets block and the My bookings row each have 2 `[data-test=booking-line]` with a type, a unit price and a line total each (6 cells), the details have 2 order lines and one `[data-test=booking-amount]`, and the QR `data-payload` matches `^HHB1:HHB-\d{6}-\d{4,}\.[2-9A-HJKMNP-TV-Z]{6}$`.
- `flow real-bookings` (real API, v1.3.0, run 2026-12-09, 26 of 26 checks): `GET /bookings` is a page (`page`, `pageSize`, `total`, `totalPages`) with the new ref and no `qrCode`; `GET /bookings/:ref` has `qrCode` equal to the QR `data-payload`; detail line count equals `items.length`; the confirmation block and the My bookings row show type, unit price and line total for every item; signed out 401, `HHB-1` 404, `limit=0` 422; the admin account gets 404 and "Booking not found" for the customer's ref. The seed has only single-tier events, so the real run had one line; two lines are covered by `tests/bookings-real-api.test.js`.

## Gotchas

- Read lines from `booking.items`, never from the `tier` alias (the first line only).
- The QR code is on `GET /bookings/:ref` only (confirmed, owner). The list has none; a pending or cancelled booking shows none.
- Another user's ref and a malformed ref are both 404 on the real API ("Booking not found").
- The ref is visually hidden in the list (Figma). Check `a[href$="/bookings/<ref>"]`, not the visible text.
