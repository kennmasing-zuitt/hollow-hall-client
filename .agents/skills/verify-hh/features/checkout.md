# Checkout: review, hold and payment

Tickets: EBS-10, EBS-20, EBS-39, EBS-40. Status: MVP. Payment is simulated (mock provider).

Routes: `/events/:id/checkout`, `/events/:id/checkout/payment`

## Sub-features

- Step 01: ticket picker, hold countdown, sticky order summary.
- Step 02: pay methods (GCash, Maya, Card), card form, summary, Pay button.
- Times-up dialog when the hold runs out; failed payment state ("Demo: simulate a failed payment").

## How to get to it (user POV)

- Event page: choose tiers, then Book.

## Driving it with verify-hh

```bash
npm run verify -- flow book --width 1440,390   # whole journey, screenshots per step
npm run verify -- go "/events/1/checkout?lines=ga:2"   # step 01 with a fresh hold
```

## What proves it works

- Step 01 adds &hold=<id> to the address and shows "TICKETS HELD FOR" with a countdown.
- Paying with GCash ends on /bookings/<ref>/confirmation with "YOU'RE IN".

## Gotchas

- Card needs the card fields filled; use GCash or Maya in scripts.
- The payment settles after a short wait and the page polls every 2 s: wait for the confirmed state, do not read it at once.
- State is in page memory: a reload (`reset`) drops holds and new bookings.
