# Event details and ticket tiers

Tickets: EBS-6, EBS-16, EBS-31, EBS-32, EBS-33. Status: MVP.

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
```

## What proves it works

- h1 is the event title. Each tier shows a name and a whole-peso price.
- Book with tiers selected goes to /events/<id>/checkout?lines=<tier>:<n>.

## Gotchas

- Event 1 tiers: VIP standing (`vip`), General admission (`ga`), Gold (`gold`, sold out) and Skybox (`skybox`, enquiry only).
