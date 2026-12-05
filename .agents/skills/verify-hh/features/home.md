# Home

Tickets: EBS-4, EBS-19, EBS-29. Status: MVP.

Routes: `/`

## Sub-features

- Hero (the Pick of the week or the first upcoming event), stat strip, category chips.
- Sections: Tonight, Pick of the week, This week, Later this month.

## How to get to it (user POV)

- Open the site address.

## Driving it with verify-hh

```bash
npm run verify -- shot / --width 390,1440 --full
npm run verify -- text main
```

## What proves it works

- h1 is the hero event title (today "WAKAS AT SIMULA").
- The section labels show and each card links to /events/<id>.

## Gotchas

- Mock dates are relative to today, so "Tonight" content changes late in the evening (PHT). Compare structure, not dates.
