# Home

Tickets: EBS-4, EBS-19, EBS-29, EBS-90. Status: MVP.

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
# After up --mocks off (see Launch in ../SKILL.md):
npm run verify -- flow real-events --width 390,1440
```

## What proves it works

- h1 is the hero event title (today "WAKAS AT SIMULA").
- The section labels show and each card links to /events/<id>.
- Real API (EBS-90, `real-events`): Home reads `GET /events` and `GET /events/pick`. The pick block shows "Wakas at Simula" (the server's pick), the hero is "Parañaque Nights" (the first open event after the pick), the text has no "Free" and the category chips end at Festivals. A failed pick call hides the block; a failed events call shows "Could not load events" (covered by `tests/events-real-api.test.js`, not by the flow).

## Gotchas

- Mock dates are relative to today, so "Tonight" content changes late in the evening (PHT). Compare structure, not dates.
