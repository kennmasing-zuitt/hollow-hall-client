# Sign in and registration

Tickets: EBS-3, EBS-8, EBS-37. Status: MVP. Client still uses the cookie + CSRF assumption; the EBS TSD later chose token-only sign-in.

Routes: `/sign-in`

## Sub-features

- One page, three steps: email, then password (known email) or create account (new email).
- Return to the page that asked for sign-in (?redirect=).

## How to get to it (user POV)

- Header: Sign in.
- Opening any signed-in page while signed out.

## Driving it with verify-hh

```bash
npm run verify -- signin --as customer   # or --as admin
npm run verify -- signout
npm run verify -- shot /sign-in --width 390,1440
```

## What proves it works

- After sign-in the header shows the first name; `doctor` reports "signed in as".
- /my-bookings while signed out lands on /sign-in?redirect=/my-bookings (`flow guards`).

## Gotchas

- Both steps submit with a button labelled Continue.
- The mock adds 200 ms per call: wait for the password field, do not sleep.
- Demo users: kenneth@example.com (customer), admin@example.com (admin), password in src/mocks/users.js.
