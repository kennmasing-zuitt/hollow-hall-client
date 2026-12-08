# Checkout: review, hold and payment

Tickets: EBS-10, EBS-20, EBS-39, EBS-40, EBS-102. Status: MVP. Payment is simulated (mock provider).

Routes: `/events/:id/checkout`, `/events/:id/checkout/payment`

## Sub-features

- Step 01: ticket picker, hold countdown, sticky order summary. An order holds 1 to 6 tickets in all, tiers together (the server rule).
- Step 02: pay methods (GCash, Maya, Card), card form, summary, Pay button.
- Times-up dialog when the hold runs out; failed payment state ("Demo: simulate a failed payment").

## How to get to it (user POV)

- Event page: choose tiers, then Book.

## Driving it with verify-hh

```bash
npm run verify -- flow book --width 1440,390   # whole journey, screenshots per step
npm run verify -- go "/events/1/checkout?lines=ga:2"   # step 01 with a fresh hold
npm run verify -- flow checkout-limit --width 390,1440   # 6 tickets across two tiers, every plus off, ?lines=ga:9 clamps to 6
npm run verify -- flow real-checkout --width 390,1440    # needs up --mocks off: 201/422 from the local server, PUT edit, the page with 6 held
```

## What proves it works

- Step 01 adds &hold=<id> to the address and shows "TICKETS HELD FOR" with a countdown.
- Paying with GCash ends on /bookings/<ref>/confirmation with "YOU'RE IN".
- Limit, mocks on (`flow checkout-limit`, ok): `?lines=vip:3,ga:3` reads "Max 6 tickets per order. VIP holders enter at Gate 1.", the summary shows 3 × VIP standing and 3 × General admission, every plus is off, a minus works; `?lines=ga:9` shows 6.
- Limit, real API (`flow real-checkout`, ok against the local v1.3.0 server): 1 and 6 tickets are 201, 0 and 7 are 422 with `errors.qty` "Choose between 1 and 6 tickets.", ga 3 + ga 4 is 422 (lines are added up), PUT 2 -> 6 is 200, 6 -> 7 is 422 and a GET still shows 6; the page for `?lines=ga:6` shows the note, every plus off, and the server total.

## Gotchas

- The local server seed has one tier on sale per event and none with fewer than 6 left, so `real-checkout` skips the two-tier and stock cases there (the test double in `tests/holds-real-api.test.js` covers them).
- Card needs the card fields filled; use GCash or Maya in scripts.
- The payment settles after a short wait and the page polls every 2 s: wait for the confirmed state, do not read it at once.
- State is in page memory: a reload (`reset`) drops holds and new bookings.
