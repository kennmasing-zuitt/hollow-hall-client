# VIP experiences

Tickets: EBS-7, EBS-34, EBS-35, EBS-36, EBS-94. Status: MVP (VIP discovery). Skybox backend is Post-MVP in the EBS TSD.

Routes: `/vip`, `/events/:id/vip`, `/events/:id/vip/tickets`

## Sub-features

- VIP index.
- Event VIP page: hero, intro, price block, VIP night perks, "Three ways in" table, Skybox block.
- VIP tickets: group size, wristband perks, summary panel (tickets, free e-ticket, total).
- Data: only `GET /events` and `GET /events/:id` (public). The Skybox (`vip: true`, `onRequest`, price null) is a block, never a VIP ticket tier. "TIER n" is the tier's `sortOrder` when it is 1 or more, else its list position. No buyer waitlist and no merchandise field exist on the server, so the page has neither.

## How to get to it (user POV)

- Header: VIP.
- Event page: the VIP block.

## Driving it with verify-hh

```bash
npm run verify -- shot /events/1/vip --width 390,1440 --full
npm run verify -- shot /events/1/vip/tickets --width 390,1440
npm run verify -- flow vip --width 390,1440              # mock mode: events 1 and 6
npm run verify -- up --mocks off && npm run verify -- flow real-vip --width 390,1440   # local server
```

## What proves it works

- /events/1/vip h1 "VIP EXPERIENCES"; /events/1/vip/tickets h1 "HOW MANY IN YOUR GROUP?".
- Brass is the VIP-only colour (DESIGN.md).
- `flow vip` (mock): event 1 says TIER 1 in the hero, its row and on the tickets page; event 6 says TIER 2; the hold line says 30 min; the summary has two lines (tickets, e-ticket); no "waitlist" text; the Skybox pitch is the tier description and the party is "up to 6".
- `flow real-vip` (local server v1.3.0): the seeded WAKAS VIP tier has `sortOrder` 1 and price 12500; `/vip` lists it from 12500 (never 0); hero, row and tickets page all say TIER 1 (the API value); the Skybox arrives as `vip: true, onRequest: true, price: null` and shows its API description; `GET /events/<draft id>` and `/events/not-an-id` are 404 `{ message }` and the page says "Event not found" with no Try again; the three screens send no write; `POST /holds` for 1 VIP ticket is 201 `holdMinutes: 30`, `DELETE` is 204; Continue sends exactly one write (`POST /holds`).
- Not proven against real data: the "The VIP night" story (the verify seed cannot write `vipStory`) and a sold-out VIP row (the seed cannot set sold counters). Both are covered by `tests/vip-real-api.test.js` with server-shaped data.

## Gotchas

- VIP tickets has no footer (route meta noFooter).
- A VIP tier's own `benefits` may still mention merchandise (the admin wrote it); only the fixed "Merch pack" summary line was removed.
- Two tiers saved with the same admin order would show the same number (the server never sends that).
