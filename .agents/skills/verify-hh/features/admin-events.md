# Admin: events, editor and Pick of the week

Tickets: EBS-14, EBS-19, EBS-21, EBS-44, EBS-45, EBS-47, EBS-97. Status: MVP (events, tiers, publish, Pick); events, editor and cancel are wired to the real API. CSV, waitlist and Unlisted are archived in the EBS TSD. Reports and Settings are placeholders.

Routes: `/admin`, `/admin/events`, `/admin/events/new`, `/admin/events/:id/:step(details|tickets|publish)`, `/admin/reports`, `/admin/settings`

## Sub-features

- Admin shell: top bar, sidebar, mobile header.
- Events list.
- Editor steps Details, Tickets and VIP tiers, Publish; sticky editor bar.
- New event makes a draft and opens its Details step.
- Details has the flat venue fields only: Venue, City (needed to publish) and a fixed-list Category. Limits are the server's (`EVENT_LIMITS` in `lib/adminEvents.js`); the server checks again on every save and its 422 shows under the field (`lib/serverErrors.js`).
- Tickets: at most five tiers, "+ Add tier" turns off at five.
- Cancel event (on-sale events, in the title row) opens a dialog; the banner and the list row say refunds were _started_, and "Refunded" only when the server says so (`refundLabel`).

## How to get to it (user POV)

- Sign in as an organiser; /admin opens Events.

## Driving it with verify-hh

```bash
npm run verify -- flow admin --width 390,1440
npm run verify -- flow admin-events --width 390,1440        # mocks on: City/Category, 422 text, five tiers, cancel
npm run verify -- fit admin   # every admin page fits 390 px

npm run verify -- up --mocks off                            # local hollow-hall-server v1.3.0
npm run verify -- flow real-admin-events --width 390,1440   # real API: 51 checks, see below
```

## What proves it works

- /admin lands on /admin/events. /admin/events/new lands on /admin/events/<new id>/details.
- `fit admin` prints "6/6 pass".
- `flow admin-events` (mocks on) passes: an 81-character headliner is refused and the 422 text shows under the field; the fifth tier turns + Add tier off; the dialog reads "The system starts a refund for each of 9,800 bookings. You cannot undo this."; the banner reads "This event is cancelled. It cannot be changed. Refunds started for 9,800 bookings."; the SB19 row says "Refunds started" and the seeded settled event says "Refunded".
- `flow real-admin-events` (mocks off) passes, 51 checks, no mock adapter used:
    - Signed out (anonymous session and token) every admin events route is 401; a customer gets 403 on every route.
    - `POST /admin/events` 201; `PATCH` answers 422 `{ message: "Check the highlighted fields.", errors }` with the key for: 6 tiers (`tiers`), quantity 100,001 (`tiers.0.quantity`), tier name of 61 (`tiers.0.name`), title 121, 13 acts (`acts`), an act of 61 (`acts.3`), a category outside the list, a past start (`startsAt`), gates after the start (`gatesAt`), sales ending before they start and after the show start (`tiers.0.salesEndAt`), 11 FAQ entries (`faq`), and headliner, presentedBy, description, venue and city over their limits.
    - Publishing a draft without a city is 422 with `problems` containing "Add the city."; with it, publish is 200 and the public `GET /events/:id` shows the same title, city and prices.
    - Unlisted leaves `GET /events` and `/events/search`, keeps `GET /events/:id` at 200 and clears the pick; picking B replaces A; reversed tiers read back reversed; waitlist, `photoId` and `photoCredit` round-trip.
    - With one real booking (fake provider): a quantity below the tickets sold is 422 on `tiers.0.quantity`; removing that tier is 409.
    - The editor shows City and Category from the server, the server's 422 text under the headliner, five tiers with Add tier off, and cancels through the dialog; `refundedCount` is 1, a second cancel is 409 "This event is already cancelled.", edit and publish are 409, the public event says `cancelled`.
    - The fake provider confirms refunds at once, so the list row says "Refunded" because the server's `refunded` is true. The "Refunds started" case is proved by `flow admin-events`, `tests/AdminEventRow.test.js` and `tests/adminEvents-real-api.test.js`.

## Gotchas

- Sample events are a1 to a5. Each `new` adds a draft to page memory. Mock mode keeps an admin store and a public store apart (TODO(EBS-14)); the real API has one.
- The server refuses a start in the past, so a past event cannot be made through the API: tests move the clock instead.
- A write with no CSRF token is 403 before the sign-in check; the client always fetches a token first, so a signed-out write reaches 401.
- The client still asks for a cover photo before it enables Publish; the server does not need one.
