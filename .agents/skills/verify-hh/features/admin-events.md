# Admin: events, editor and Pick of the week

Tickets: EBS-14, EBS-19, EBS-21, EBS-44, EBS-45, EBS-47. Status: MVP (events, tiers, publish, Pick). CSV, waitlist and Unlisted are archived in the EBS TSD. Reports and Settings are placeholders.

Routes: `/admin`, `/admin/events`, `/admin/events/new`, `/admin/events/:id/:step(details|tickets|publish)`, `/admin/reports`, `/admin/settings`

## Sub-features

- Admin shell: top bar, sidebar, mobile header.
- Events list.
- Editor steps Details, Tickets and VIP tiers, Publish; sticky editor bar.
- New event makes a draft and opens its Details step.

## How to get to it (user POV)

- Sign in as an organiser; /admin opens Events.

## Driving it with verify-hh

```bash
npm run verify -- flow admin --width 390,1440
npm run verify -- fit admin   # every admin page fits 390 px
```

## What proves it works

- /admin lands on /admin/events. /admin/events/new lands on /admin/events/<new id>/details.
- `fit admin` prints "6/6 pass".

## Gotchas

- Sample events are a1 to a5. Each `new` adds a draft to page memory.
