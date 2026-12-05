# Events list and search

Tickets: EBS-5, EBS-30. Status: MVP.

Routes: `/events`

## Sub-features

- Title row with the result count, sort, filters (date chips, filter sheet), featured pick, cancelled block.
- Page-number pagination, 12 per page; filters live in the query string.

## How to get to it (user POV)

- Header: What's on.
- Home search band: Search.

## Driving it with verify-hh

```bash
npm run verify -- shot /events --width 390,1440 --full
npm run verify -- go "/events?q=bini"
npm run verify -- text h1   # e.g. "7 EVENTS IN METRO MANILA"
```

## What proves it works

- h1 states the count. A query in the address filters the list and survives back/forward.
- An empty search shows the empty state with "Clear filters".

## Gotchas

- Submitting the header search from another page moves you here with filters applied.
