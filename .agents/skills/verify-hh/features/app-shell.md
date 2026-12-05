# App shell, placeholders and error pages

Tickets: EBS-1, EBS-3, EBS-25, EBS-26, EBS-28, EBS-49. Status: MVP shell. Venues, Artists, Gift cards and Cart are "coming soon" placeholders (not in the EBS MVP).

Routes: `/no-access`, `/:pathMatch(.*)*`, `/venues`, `/artists`, `/gift-cards`, `/cart`

## Sub-features

- Header: logo, nav links (What's on, Venues, Artists, Gift cards, VIP), Sign in or the user's name, My bookings, search icon.
- Home search band under the header on public pages (What / Where / When).
- Footer with columns and the newsletter bar.
- Placeholder page for links with no page yet.
- No access page (signed in, wrong role) and the 404 page for unknown paths.

## How to get to it (user POV)

- Every public page shows the header and footer.
- A header link with no page yet opens its placeholder, e.g. Venues.
- Any unknown address shows the 404 page.
- A customer who opens an organiser page lands on No access.

## Driving it with verify-hh

```bash
npm run verify -- shot / --width 390,1440 --full
npm run verify -- go /this-page-does-not-exist   # h1 is 404
npm run verify -- flow guards   # customer on /admin/events lands on /no-access
npm run verify -- fit wide   # content stays in the centred 1920 px column
```

## What proves it works

- Header and footer render at 390, 1440 and 1920 without sideways scroll (`fit wide` passes).
- Unknown path: h1 "404". Placeholder pages: h1 is the page name.

## Gotchas

- The header search is an `input` too. Scope form fields to `main` (the old admin check filled the search box by mistake).
- Text is uppercased with CSS: match button text with `textContent`, case-insensitive, not `innerText`.
