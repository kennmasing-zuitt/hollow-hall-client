# Checkout: review, hold and payment

Tickets: EBS-10, EBS-20, EBS-39, EBS-40, EBS-92, EBS-93, EBS-102. Status: MVP. Payment is simulated with mocks on; with the real API it uses the server's provider (fake locally, Stripe test mode with `--provider stripe`).

Routes: `/events/:id/checkout`, `/events/:id/checkout/payment`

## Sub-features

- Step 01: ticket picker, hold countdown, sticky order summary. An order holds 1 to 6 tickets in all, tiers together (the server rule).
- Step 02: contact (name, email, and the stored mobile when the hold has one), pay methods (GCash, Maya, Card), card form, summary, Pay button.
- The hold session (`src/mods/checkout/lib/holdSession.js`) is the only writer of the current hold: one Idempotency-Key per intent, one PUT in flight (newest wish last), a GET before any second write after a lost answer, a GET (never a DELETE) when the countdown reaches 0, and a DELETE of the hold a new choice replaces.
- Step 02 shows GCash, Maya and Card always. A way the server does not list in `GET /holds/:id/payment-options` is off with "Coming soon" and turns on by itself when listed. The card form follows `options.provider`: Stripe.js Elements for `stripe`, the local stand-in for `fake` and mock mode, "Coming soon" for `paymongo` (no card form yet).
- The payment session (`src/mods/payments/lib/paymentSession.js`) is the only owner of a payment: one Idempotency-Key per attempt (a lost answer is sent again once with the same key), presses are ignored while a payment runs, an e-wallet `nextAction` sends the buyer to the provider and the way back reads the payment, polling every 2 s, "unknown" (never "you weren't charged") after 3 failed reads or 90 s. Only `GET /payments/:id` with `succeeded` and a `bookingRef` leads to the confirmation.
- Times-up dialog when the hold runs out; failed payment state ("Demo: simulate a failed payment").

## How to get to it (user POV)

- Event page: choose tiers, then Book.

## Driving it with verify-hh

```bash
npm run verify -- flow book --width 1440,390   # whole journey, screenshots per step
npm run verify -- go "/events/1/checkout?lines=ga:2"   # step 01 with a fresh hold
npm run verify -- flow checkout-limit --width 390,1440   # 6 tickets across two tiers, every plus off, ?lines=ga:9 clamps to 6
npm run verify -- flow real-checkout --width 390,1440    # needs up --mocks off: 201/422 from the local server, PUT edit, the page with 6 held, hold contract, reload, release, step 02 mobile
npm run verify -- flow pay --width 390,1440              # mocks on: methods, Maya Coming soon and back, declined card, two presses = one payment, GCash nextAction -> confirmation, pending card -> 409 notice
npm run verify -- up --mocks off && npm run verify -- flow real-payments --width 390,1440   # local server, fake provider
npm run verify -- up --mocks off --provider stripe && npm run verify -- flow real-stripe --width 390,1440   # Stripe test mode, needs ~/.config/hollow-hall/stripe-test.env
```

## What proves it works

- Step 01 adds &hold=<id> to the address and shows "TICKETS HELD FOR" with a countdown.
- Paying with GCash ends on /bookings/<ref>/confirmation with "YOU'RE IN".
- Limit, mocks on (`flow checkout-limit`, ok): `?lines=vip:3,ga:3` reads "Max 6 tickets per order. VIP holders enter at Gate 1.", the summary shows 3 × VIP standing and 3 × General admission, every plus is off, a minus works; `?lines=ga:9` shows 6.
- Limit, real API (`flow real-checkout`, ok against the local v1.3.0 server): 1 and 6 tickets are 201, 0 and 7 are 422 with `errors.qty` "Choose between 1 and 6 tickets.", ga 3 + ga 4 is 422 (lines are added up), PUT 2 -> 6 is 200, 6 -> 7 is 422 and a GET still shows 6; the page for `?lines=ga:6` shows the note, every plus off, and the server total.

- Hold contract, real API (`flow real-checkout`, ok against the local v1.3.0 server, EBS-92): the same Idempotency-Key twice is 201 then 200 with the same hold, a 101-character key is 422, PUT keeps `expiresAt`, GET without a session is 401, PUT without a CSRF token is 403, GET `/holds/bad` is 404, DELETE twice is 204 and 204, GET then reads `released`, PUT after DELETE is 410.
- Page, real API (same flow): opening `?lines=ga:2` sends one POST `/holds`; a stepper plus gives 3 on the server with the same `expiresAt`; a full reload with `?hold` keeps the id, the countdown goes on and no POST is sent; a new `?lines` choice makes the old hold read `released` and a new one; after the profile mobile is saved as `0917-555-0142`, step 02 shows the `+639…` value the hold carries, equal to the server's. The profile is put back at the end.
- Lost answers, late answers, clock offsets and expiry (the real server needs 20 minutes to expire a hold) are proven on the test double: `tests/holds-real-api.test.js` and `tests/holdSession.test.js`.

- Payments, mocks on (`flow pay`, ok): the three rows are on; with `hh-mock-payment-methods` set to `gcash,card` Maya reads "Coming soon" and is off, and it turns on after removing the key and reloading; `4000 0000 0000 0002` shows "Card declined by your bank"; two quick presses on Pay make one GCash payment (two payments in all with the declined one); GCash goes to `/events/1/checkout/payment?hold=…&return=pay_…` and ends on the confirmation with an `HHB-` ref; a pending card (`4000 0000 0000 0259`) then a ticket change shows "A payment for this hold is in progress.".
- Payments, real API with the fake provider (`flow real-payments`, ok against the local v1.3.0 server, EBS-93): options 200 `{provider: "fake", providerLabel: "Test payments", testMode: true, methods: ["card","gcash"]}`; Maya "Coming soon"; a declined card fails with `card_declined`; the retry uses a new Idempotency-Key and ends in `GET /payments/:id` 200 `succeeded` with an `HHP-` ref and the `HHB-` booking ref the page shows, and `GET /bookings/:ref` 200 `confirmed`; the same key again is 200 with the same payment, a second payment on the paid hold is 409 "These tickets are already paid for."; a pending card keeps "Processing payment", a ticket change shows and `PUT /holds/:id` answers 409 "A payment for this hold is in progress.", and coming back to the page finds the same payment (one POST); GCash goes to `https://fake-pay.invalid/approve/…`, the tab comes back to the payment page and the confirmation is a confirmed GCash booking. No `window.__mockCalls`, no `hh-mock-*` web storage.
- Payments, real API with Stripe test mode (`flow real-stripe`, ok): options 200 `{provider: "stripe", testMode: true, methods: ["card"]}`, GCash and Maya "Coming soon", the card number, expiry and security code are Stripe iframes (our only input is the name); `4000 0000 0000 0002` fails with `card_declined`; `4242 4242 4242 4242` ends in one confirmed booking; our POST body has only `method`, `token` (`pm_…`) and `newsOptIn`; no 13-19 digit run in anything our page sent or kept and no key in the output; `POST /bookings/:ref/cancel` then `GET /bookings/:ref` until `refund.status` is `refunded` for the full amount (the UI for refunds is EBS-96).
- Late answers, lost POST answers, 90 s unknown, 410 during a payment, unmount and return are proven on the test double: `tests/paymentSession.test.js`, `tests/payments-real-api.test.js`.

## Gotchas

- The local server seed has one tier on sale per event and none with fewer than 6 left, so `real-checkout` skips the two-tier and stock cases there (the test double in `tests/holds-real-api.test.js` covers them).
- Card needs the card fields filled; use GCash in scripts when the card is not the point. With the fake provider Maya is "Coming soon" (the server lists `card,gcash`).
- `innerText` is upper-cased by CSS on the payment rows and banner: read `textContent`.
- Stripe's fields are cross-origin iframes: the flow clicks into each one and sends the keys with `Input.insertText` through the DevTools client (`page.send`). Stripe's own iframe addresses carry the publishable key by design; scan only our markup. The key is in `dist/` after a Stripe build: run `npm run build` again to leave a clean `dist/`.
- The e-wallet return after a real provider page only works in the same tab (the pending payment id is in `sessionStorage`); a different tab relies on the server's reconcile.
- The payment settles after a short wait and the page polls every 2 s: wait for the confirmed state, do not read it at once.
- State is in page memory: a reload (`reset`) drops holds and new bookings.
