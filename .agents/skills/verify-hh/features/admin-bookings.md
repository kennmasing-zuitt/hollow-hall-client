# Admin: bookings

Tickets: EBS-15, EBS-46. Status: MVP (list and details). CSV export is archived in the EBS TSD.

Routes: `/admin/bookings`, `/admin/bookings/:ref`

## Sub-features

- Toolbar, filter chips, table states, needs-a-reply note.
- Details: a drawer on wide screens, full screen on narrow ones.

## How to get to it (user POV)

- Admin sidebar: Bookings.

## Driving it with verify-hh

```bash
npm run verify -- signin --as admin
npm run verify -- shot /admin/bookings --width 390,1440
npm run verify -- go /admin/bookings/HHB-260418-0731
```

## What proves it works

- The details open for the ref in the address; the list query is kept.

## Gotchas

- Both routes use one page component.
