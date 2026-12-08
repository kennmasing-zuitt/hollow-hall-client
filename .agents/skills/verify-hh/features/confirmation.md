# Booking confirmation

Tickets: EBS-11, EBS-41, EBS-91. Status: MVP. The page reads the booking from the server by its reference; nothing comes from the redirect.

Routes: `/bookings/:ref/confirmation`

## Sub-features

- "YOU'RE IN" title, one Tickets row per tier bought, ticket button, links, receipt line.
- An email line from `booking.confirmationEmail`: `sent` "We have emailed your confirmation to <toEmail>", `queued` "Your confirmation email is on its way.", `failed` "We could not send your confirmation email. Your booking is confirmed.". No field, no line.
- Download PDF is disabled (no PDF contract). Add to calendar is built in the browser.
- Pending and failed states while the payment is checked.

## How to get to it (user POV)

- The payment step redirects here.

## Driving it with verify-hh

```bash
npm run verify -- flow book   # step "confirmation"
npm run verify -- flow real-bookings --width 390,1440   # real API, step "confirmation"
```

## What proves it works

- `.confirmation-body--confirmed` is present; h1 "YOU'RE IN"; amount line "₱… PAID BY GCASH".
- `flow book` (mocks), step "confirmation": `lines` is 2 and `cells` is 6 (type, unit price, line total per tier); `email` reads "Your confirmation email is on its way." right after confirming and "We have emailed your confirmation to <email>" after the next poll.
- `flow real-bookings` (real API v1.3.0, run 2026-12-09): the server sends no `confirmationEmail`, so there is no email line and no "emailed" claim anywhere on the page (known gap, needs a server change); Download PDF is disabled; Tickets block has `items.length` lines and 3 cells per line.

## Gotchas

- It shows "PROCESSING" first; the mock confirms it a moment later.
- In mock mode the page keeps polling while the email is `queued`, so it settles on "sent" without a reload. If a later poll fails (e.g. 429) the confirmed booking stays on screen and polling stops (`tests/bookings-real-api.test.js`).
- Never say the email was sent from anything but `confirmationEmail.status === "sent"`.
