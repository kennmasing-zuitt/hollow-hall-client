# My bookings, booking details and cancellation

Tickets: EBS-12, EBS-13, EBS-22, EBS-42. Status: MVP. Refund status is Post-MVP in the EBS TSD (cancellation stays).

Routes: `/my-bookings`, `/bookings/:ref`

## Sub-features

- Tabs Upcoming / Past / Cancelled with counts.
- Booking details with the QR and cancel.

## How to get to it (user POV)

- Header: My bookings.

## Driving it with verify-hh

```bash
npm run verify -- signin --as customer
npm run verify -- shot /my-bookings --width 390,1440
npm run verify -- flow book   # the new ref must appear here
```

## What proves it works

- A booking just paid appears as a row linking to /bookings/<ref>.

## Gotchas

- The ref is visually hidden in the list (Figma). Check `a[href$="/bookings/<ref>"]`, not the visible text.
