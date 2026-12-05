# VIP experiences

Tickets: EBS-7, EBS-34, EBS-35, EBS-36. Status: MVP (VIP discovery). Skybox backend is Post-MVP in the EBS TSD.

Routes: `/vip`, `/events/:id/vip`, `/events/:id/vip/tickets`

## Sub-features

- VIP index.
- Event VIP page: hero, intro, price block, VIP night perks, "Three ways in" table, Skybox block.
- VIP tickets: group size, wristband perks, summary panel.

## How to get to it (user POV)

- Header: VIP.
- Event page: the VIP block.

## Driving it with verify-hh

```bash
npm run verify -- shot /events/1/vip --width 390,1440 --full
npm run verify -- shot /events/1/vip/tickets --width 390,1440
```

## What proves it works

- /events/1/vip h1 "VIP EXPERIENCES"; /events/1/vip/tickets h1 "HOW MANY IN YOUR GROUP?".
- Brass is the VIP-only colour (DESIGN.md).

## Gotchas

- VIP tickets has no footer (route meta noFooter).
