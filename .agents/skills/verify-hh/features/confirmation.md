# Booking confirmation

Tickets: EBS-11, EBS-41. Status: MVP. Email and downloads are not in the EBS MVP.

Routes: `/bookings/:ref/confirmation`

## Sub-features

- "YOU'RE IN" title, ticket button, links, receipt line.
- Pending and failed states while the payment is checked.

## How to get to it (user POV)

- The payment step redirects here.

## Driving it with verify-hh

```bash
npm run verify -- flow book   # step "confirmation"
```

## What proves it works

- `.confirmation-body--confirmed` is present; h1 "YOU'RE IN"; amount line "₱… PAID BY GCASH".

## Gotchas

- It shows "PROCESSING" first; the mock confirms it a moment later.
