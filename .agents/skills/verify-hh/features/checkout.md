# Checkout: review, hold and payment

Tickets: EBS-10, EBS-20, EBS-39, EBS-40, EBS-92, EBS-102. Status: MVP. Payment is simulated (mock provider).

Routes: `/events/:id/checkout`, `/events/:id/checkout/payment`

## Sub-features

- Step 01: ticket picker, hold countdown, sticky order summary. An order holds 1 to 6 tickets in all, tiers together (the server rule).
- Step 02: contact (name, email, and the stored mobile when the hold has one), pay methods (GCash, Maya, Card), card form, summary, Pay button.
- The hold session (`src/mods/checkout/lib/holdSession.js`) is the only writer of the current hold: one Idempotency-Key per intent, one PUT in flight (newest wish last), a GET before any second write after a lost answer, a GET (never a DELETE) when the countdown reaches 0, and a DELETE of the hold a new choice replaces.
- Times-up dialog when the hold runs out; failed payment state ("Demo: simulate a failed payment").

## How to get to it (user POV)

- Event page: choose tiers, then Book.

## Driving it with verify-hh

```bash
npm run verify -- flow book --width 1440,390   # whole journey, screenshots per step
npm run verify -- go "/events/1/checkout?lines=ga:2"   # step 01 with a fresh hold
npm run verify -- flow checkout-limit --width 390,1440   # 6 tickets across two tiers, every plus off, ?lines=ga:9 clamps to 6
npm run verify -- flow real-checkout --width 390,1440    # needs up --mocks off: 201/422 from the local server, PUT edit, the page with 6 held, hold contract, reload, release, step 02 mobile
```

## What proves it works

- Step 01 adds &hold=<id> to the address and shows "TICKETS HELD FOR" with a countdown.
- Paying with GCash ends on /bookings/<ref>/confirmation with "YOU'RE IN".
- Limit, mocks on (`flow checkout-limit`, ok): `?lines=vip:3,ga:3` reads "Max 6 tickets per order. VIP holders enter at Gate 1.", the summary shows 3 × VIP standing and 3 × General admission, every plus is off, a minus works; `?lines=ga:9` shows 6.
- Limit, real API (`flow real-checkout`, ok against the local v1.3.0 server): 1 and 6 tickets are 201, 0 and 7 are 422 with `errors.qty` "Choose between 1 and 6 tickets.", ga 3 + ga 4 is 422 (lines are added up), PUT 2 -> 6 is 200, 6 -> 7 is 422 and a GET still shows 6; the page for `?lines=ga:6` shows the note, every plus off, and the server total.

- Hold contract, real API (`flow real-checkout`, ok against the local v1.3.0 server, EBS-92): the same Idempotency-Key twice is 201 then 200 with the same hold, a 101-character key is 422, PUT keeps `expiresAt`, GET without a session is 401, PUT without a CSRF token is 403, GET `/holds/bad` is 404, DELETE twice is 204 and 204, GET then reads `released`, PUT after DELETE is 410.
- Page, real API (same flow): opening `?lines=ga:2` sends one POST `/holds`; a stepper plus gives 3 on the server with the same `expiresAt`; a full reload with `?hold` keeps the id, the countdown goes on and no POST is sent; a new `?lines` choice makes the old hold read `released` and a new one; after the profile mobile is saved as `0917-555-0142`, step 02 shows the `+639…` value the hold carries, equal to the server's. The profile is put back at the end.
- Lost answers, late answers, clock offsets and expiry (the real server needs 20 minutes to expire a hold) are proven on the test double: `tests/holds-real-api.test.js` and `tests/holdSession.test.js`.

## Gotchas

- The local server seed has one tier on sale per event and none with fewer than 6 left, so `real-checkout` skips the two-tier and stock cases there (the test double in `tests/holds-real-api.test.js` covers them).
- Card needs the card fields filled; use GCash or Maya in scripts.
- The payment settles after a short wait and the page polls every 2 s: wait for the confirmed state, do not read it at once.
- State is in page memory: a reload (`reset`) drops holds and new bookings.
