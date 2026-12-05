# Admin: refunds

Tickets: EBS-23. Status: Post-MVP in the EBS TSD (FE-024). Built here on mock data.

Routes: `/admin/refunds`

## Sub-features

- Filter by status; retry a failed refund.

## How to get to it (user POV)

- Admin sidebar: Refunds.

## Driving it with verify-hh

```bash
npm run verify -- signin --as admin
npm run verify -- shot /admin/refunds --width 390,1440
```

## What proves it works

- h1 "REFUNDS"; the status chips show counts (today ALL · 9) and the list header repeats the total ("9 REFUNDS · NEWEST FIRST").

## Gotchas

- None known.
