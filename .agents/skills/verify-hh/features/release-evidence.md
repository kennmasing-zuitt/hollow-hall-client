# Release evidence

Tickets: EBS-101 (FE-052). Not a screen: no route, no user-facing change. This is the regression run that comes before a release: one customer journey, the failure cases, the widths, the keyboard, and the four npm gates, all on the local real-API stack, with the results archived.

Routes: none (the flows open the routes of the other feature files)

## Sub-features

- `real-journey`: register through the page with padded names, search, a two-tier hold, a declined then a good card, confirmation, My bookings, the QR, a Skybox enquiry and the organiser's reply, the organiser's CSV, cancel and refund, a failed refund retried by the organiser, forgot-password, then the mail audit.
- `real-resilience`: a session ended from another device, an organiser's tab that became a customer's, ten parallel reads from two sessions, a browser clock 10 minutes fast and slow and 25 minutes fast, answers lost after the server committed (hold, cancel, reply, retry), CSRF and cookie rejections, and who may read what.
- `real-layout`: 11 screens at 390, 768, 1440, 1920, 2560 and 3840 with a sideways-scroll check at each, the keyboard (Tab, Shift+Tab, Enter, Escape) on sign-in, checkout, the cancel dialog and the organiser's reply form, deep links, reload, the sign-in return path, back and forward after paying.
- `real-release`: runs last. Every booking the run made ends cancelled with the refund refunded, the older module flows' leftovers on the seeded customer are closed (the customer cancels what the 24 h window allows; for the rest the organiser cancels the event, which refunds every booking on it, so the event stays cancelled on that local stack) and the check fails while any test payment is still unrefunded, the mail catcher holds only the three MVP emails to example.com addresses, and the saved evidence files hold no token, QR secret, cookie, CSRF value or key.
- `verify -- release`: the four gates (`format:check`, `lint`, `test`, `build`) with exact command, exit code, duration and test counts, saved as `release.json` with a `notRun` list. It refuses to run while an instance is up (the build gate replaces `dist/`).

## How to get to it (user POV)

Not reachable by a user. A release owner runs it before approving a release.

## Driving it with verify-hh

```bash
npm run verify -- up --mocks off --label EBS-101-real      # local server v1.3.0, own rs0, mail catcher, fake provider
npm run verify -- flow real-journey --width 390,1440
npm run verify -- flow real-resilience --width 390,1440
npm run verify -- flow real-layout --width 390,768,1440,1920,2560,3840
npm run verify -- flow real-recovery --width 390,1440     # password recovery, unchanged (EBS-104)
# ...every other real-* flow, then:
npm run verify -- flow real-release --width 390,1440      # last
npm run verify -- down
npm run verify -- up --mocks off --provider stripe        # Stripe test mode: key file read by `up` only
npm run verify -- flow real-stripe --width 390,1440       # decline, success, refund through the page
npm run verify -- down && npm run build                   # leave a dist/ without the key
npm run verify -- release --out <folder>                  # four gates -> release.json
npm run verify -- publish --pr N --label EBS-101-real --only layout-home,layout-event,layout-checkout,layout-my-bookings,layout-booking,layout-admin-refunds
```

`npm run verify -- flow --list` names every flow. The ledger of bookings a run made is `.verify/regression-ledger.json` (it belongs to one stack and is ignored after the next `up`).

## What proves it works

Every line below is from a run on this branch (see the PR's Verification).

- The staging stand-in: `up --mocks off` is the "approved non-production backend" of the card. It refuses a non-loopback API, mail goes to the local catcher, payments go to the fake provider (and `real-stripe` for Stripe test mode, where every succeeded test payment ends refunded).
- The server, not the plan, is the reference. Names are 1-50 characters (51 and blank are 422 on `firstName`), a mobile must be Philippine (`0917…` and `+63 917…` are stored as `+639…`; `+1 415…` and `123` are 422 with "Enter a Philippine mobile number, for example 0917 555 0142."), passwords count UTF-8 bytes (7 and 73 are 422, 8 and 72 are 201).
- Every `flow` (mock or real, all modules) hides every `[data-test=booking-qr]` before each screenshot (a style tag, removed after; `flow` in `scripts/verify/project.mjs` wraps the shot with `qrSafeShot`). The result carries `qrMasked: {shotsWithQr, visible}` and `ok` is false when a QR stayed visible; the regression flows also record a check per shot that had one. So no scannable `HHB1:` code reaches `.verify/evidence` or a published image. The generic `shot` command is not masked: do not use it on a booking page.
- The QR is owner-only: the customer's page shows the server's `qrCode`, another customer and the organiser get 404 "Booking not found." on `/bookings/:ref`, the organiser's view and the CSV carry no QR.
- The CSV: 12 columns, one row per tier, the booking total on the first line only (`csvProblems`).
- Mail: the catcher holds booking confirmation, enquiry reply and password reset, all to `@example.com`. The customer has no page for a reply: the mail is how they see it.
- Unit and double tests: `tests/regression-real-api.test.js` (stale identity, CSRF, ownership, lost answers, clock drift ±1 h and 25 minutes over the real transport, mock adapter asserted unused), `tests/regression-flows.test.js` (secret scrubber, mail classifier, CSV checker, widths, archive), `tests/verify-release-evidence.test.js` (the gates and the not-run list).

## Browser runner decision (AC6)

The verify CLI (headless Chrome over the DevTools protocol, already in the repo) does every check above: screenshots at any width up to 7680, real key events (`Input.dispatchKeyEvent`), a second DevTools connection that fails an answer after the server committed it (`Fetch.failRequest` at the response stage), fresh loads and `history.back()`. So no Playwright or Cypress was added, and Vitest was already installed. Hosting changes and release approval are separate. Not run: Safari, Firefox, real touch devices, a hosted staging host (none exists), a production deploy, the CI workflow, real payments or real mail, a load test.

## Gotchas

- Form fields show focus by turning the border signal red (DESIGN.md), not with an outline: the keyboard check accepts an outline, a shadow, or a border change against the same field unfocused. Wait for the transition (400 ms) before reading it.
- The server lower-cases emails: a database lookup for a user made by a flow needs the lower-case address.
- A password reset ends every session of the user, including the cookie jar the user registered with: sign in again before reading.
- The cancel window closes 24 hours before the event: a flow needs an event further away than that (WAKAS AT SIMULA is seeded about 2 days out; when it is not, the journey fails with that reason).
- Display titles and buttons are upper-cased by CSS: read `textContent`, compare case-insensitively.
- `fit admin` needs mocks on (it signs in as the mock admin); in real mode `real-layout` does the equivalent sideways check.
