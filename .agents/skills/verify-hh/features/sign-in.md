# Sign in and registration

Tickets: EBS-3, EBS-8, EBS-37, EBS-88, EBS-104. Status: wired to the server v1.3.0 `/auth/*` contract (cookie session + CSRF header) in both modes: mocks answer like the server.

Routes: `/sign-in`

## Sub-features

- One page, three steps: email, then password (known email) or create account (new email).
- Return to the page that asked for sign-in (?redirect=).
- Create account asks for First name and Last name (1 to 50 characters each, trimmed) and a password of 8–72 characters, counted in UTF-8 bytes (the server limit). A password over the limit reads "Password is too long."; nothing is cut silently.
- Sign out clears the screen only after the server ended the session; if the call fails the user stays signed in and a message says so.
- The password step has a "Forgot password?" link to `/forgot-password` (see `password-recovery.md`).
- The "Demo:" lines (sign-in, payment, admin bookings) show in mock mode only.

## How to get to it (user POV)

- Header: Sign in.
- Opening any signed-in page while signed out.

## Driving it with verify-hh

```bash
npm run verify -- signin --as customer   # or --as admin
npm run verify -- signout
npm run verify -- shot /sign-in --width 390,1440
# real API (up --mocks off): registration, reload, sign-out, wrong password, CSRF, no demo links
npm run verify -- flow real-auth --width 390,1440
```

## What proves it works

- After sign-in the header shows the first name; `doctor` reports "signed in as".
- /my-bookings while signed out lands on /sign-in?redirect=/my-bookings (`flow guards`).
- Real API, `flow real-auth` (local server v1.3.0, 19 checks ok): `GET /auth/csrf` is 200 with a token; `POST /auth/sign-out` without `X-CSRF-Token` is 403 "Invalid CSRF token."; a 73-byte password to `/auth/register` is 422 on `password`.
- Real API: new email `Verify.Auth+<ts>@Example.com` with First "Ana", Last "Reyes", password "pässwörd-ñ1" signs up; the header shows "Ana"; `/auth/me` answers `name` "Ana Reyes" and the email in lower case; `document.cookie` is empty (httpOnly session) and web storage has no keys.
- Real API: 37 × "ñ" shows exactly "Password is too long." under the field with the hint "8–72 characters", and the page never says "bytes".
- Real API: a full reload keeps the session; Sign out makes `/auth/me` 401 and the header shows Sign in; the same password signs in again; a wrong password shows "Wrong password. Check it and try again." under the field, stays on /sign-in and adds no history entry.
- Real API: no `.signin-demo` on /sign-in and no "Demo:" text on /admin/bookings as admin. Mock `flow tour` still shows the demo lines.

- `flow recovery` (mocks) opens the password step and finds the "Forgot password?" link, then follows it to the Forgot password screen.

## Gotchas

- Both steps submit with a button labelled Continue. The register form submits with Create account.
- `real-auth` goes to `/` before signing in as someone else: `go` to /sign-in while on it runs no guard and no remount.
- The mock adds 200 ms per call: wait for the password field, do not sleep.
- Demo users: kenneth@example.com (customer), admin@example.com (admin), password in src/mocks/users.js.
