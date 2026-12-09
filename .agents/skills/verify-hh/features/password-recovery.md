# Password recovery

Tickets: EBS-104 (FE-056). Wired to the server v1.3.0 `POST /auth/forgot-password` and `POST /auth/reset-password` in both modes: mocks answer like the server.

Routes: `/forgot-password`, `/reset-password`

## Sub-features

- Forgot password: one email field (up to 254 characters), "Send reset link", "Back to sign in". A valid email, known or not, gives the same "We've sent a reset link." in place of the form. A 429 shows the server's "Too many requests. Try again later." above the button; a network or server error shows the usual "We could not reach Hollow Hall…" line. Nothing says the mail arrived.
- Set new password: opened from the emailed link `/reset-password#token=<43 characters>`. The page takes the token out of the address bar at once (`history.replaceState`), keeps it in a local variable and sends it only in the POST body. States: the form (hint "8–72 characters", counted in UTF-8 bytes, "Password is too long." over the limit), "Invalid reset link" (no token, or 400), "Link used or expired" (410), "Password not accepted" with "Try again" (422), "Password reset" (200: "Your password has changed. Sign in again.").
- A good reset ends every session of the user on the server and cancels the user's other open links. The page signs nobody in, clears the local user and CSRF token and moves the session epoch, so a poll or a private answer already on its way is dropped. Another tab or device learns it at its next private request (401, then sign-in with `?redirect=`).
- Mock links (user u_001, kenneth@example.com): `src/mocks/passwordReset.js` has four fixed 43-character tokens: open A, open B, used, expired. Any other well-formed token is 410, anything else 400. The 4th forgot-password request for one email is 429.
- Removed from the design (AGENTS.md): the line under the Forgot password title, "Choose a password of…", the "Prototype only" band and its Demo links. TODO(EBS-104): Kenneth confirms the recovery copy (the Figma success text adds "All sessions have ended").

## How to get to it (user POV)

- Sign in, enter a known email, then "Forgot password?" under the button.
- The link in the reset email.

## Driving it with verify-hh

```bash
npm run verify -- flow recovery --width 390,1440        # mocks on
npm run verify -- shot /forgot-password --width 390,1440
npm run verify -- up --mocks off                          # local server v1.3.0 + mail catcher
npm run verify -- flow real-recovery --width 390,1440    # real API
```

## What proves it works

- `flow recovery` (mocks on, 17 checks ok): the sign-in password step has "Forgot password?"; known and unknown email both show exactly "We've sent a reset link." and no form; opening an open link leaves `location.hash` empty with no token in storage, cookie, address, history state, resource list or page; the hint reads "8–72 characters" and never "bytes"; 37 × ñ reads exactly "Password is too long."; the used and expired links show "Link used or expired", a malformed token and no token show "Invalid reset link", each with "Request a new link"; a good reset shows "Password reset" with no sign-in and Sign in in the header, the other open link is then "Link used or expired", the old password is 401 and the new one signs in.
- `flow real-recovery` (mocks off, local server v1.3.0, 31 checks ok): forgot-password for a known and an unknown email are both 200 with the same body; 255 characters is 422 on `email`; no CSRF header is 403; 5 known and 5 unknown requests answered in 10.3 ms and 12.1 ms on average (gap 1.8 ms, limit 150 ms); the catcher holds one mail for the known address and none for the unknown one; planted links give 400 (malformed), 410 (unknown, expired, used), 422 (7 and 73 bytes, link kept) and 200; after a visitor's reset the other open link is 410, a second cookie jar gets 401 on `/auth/me` and the tab that was signed in lands on `/sign-in?redirect=/my-bookings` at its next private request; through the page, 36 × ñ (72 bytes) resets, the same link is then 410 and the header shows Sign in, with no token in the page, address, history state, web storage or resource list and `document.cookie` empty; the original and the visitor's password are 401 and the 72-byte one signs in.
- `tests/password-recovery-real-api.test.js` runs the pages and the store over the real transport against a test double and asserts the mock adapter handled nothing; `tests/password-recovery-mock-api.test.js` covers the mock handlers.

## Gotchas

- The reset flows plant links in the VERIFY database (the catcher keeps no mail text, so the emailed link cannot be read); they refuse any database that is not `hollow-hall-verify`.
- `go(page, "/reset-password#token=…")` pushes the fragment through the router like a link click; the page removes it again before it sends anything. Go to `/` first so the page mounts fresh.
- Display titles are upper-cased by CSS: compare `innerText` in lower case.
- A mock reset changes the demo password in page memory: a reload gives it back (the flow does this at the end).
- Not run anywhere: a live 429 (the verify stack sets the limits to 10000; the tests and the mock cover the page), the real emailed link, Atlas or any production URL.
