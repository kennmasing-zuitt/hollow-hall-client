# Event details and ticket tiers

Tickets: EBS-6, EBS-16, EBS-31, EBS-32, EBS-33, EBS-90. Status: MVP.

Routes: `/events/:id`

## Sub-features

- Sub-bar, hero, title, facts column.
- Ticket panel with a stepper per tier; mobile booking bar.
- Lineup, about, good to know, FAQ, getting here.

## How to get to it (user POV)

- Any event card on Home or the Events list.

## Driving it with verify-hh

```bash
npm run verify -- shot /events/1 --width 390,1440 --full
npm run verify -- text "[data-test=tier]"
# After up --mocks off (see Launch in ../SKILL.md):
npm run verify -- flow real-events --width 390,1440
```

## What proves it works

- h1 is the event title. Each tier shows a name and a whole-peso price.
- Real API (EBS-90, `real-events`): the Unlisted event `65f0...0020` is not in the list, search or pick but its link opens it ("VERIFY UNLISTED"); the draft `...0021` and `not-an-id` show "Event not found" with no retry; the sold-out `...0024` shows "Sold out"; the past `...0023` opens with "This event has ended" in the ticket panel and no stepper, total, Book button or phone bar (mock mode: `/events/past-1` the same, because the mock sends `status: "past"` like the server). Known event and tier photoIds resolve to bundled images and their credits through `src/lib/photos.js`; unknown ids retain the neutral placeholder. `real-events-mockup-photo` proves the seeded WAKAS AT SIMULA poster loads the SB19 image and credit at 390 and 1440.
- Book with tiers selected goes to /events/<id>/checkout?lines=<tier>:<n>.

## Gotchas

- The server never sends `goodToKnow`: real mode shows only the Age and Gates rows. Mock mode keeps the Weather, Photos, Policy and Access rows.
- Event 1 tiers: VIP standing (`vip`), General admission (`ga`), Gold (`gold`, sold out) and Skybox (`skybox`, enquiry only).
