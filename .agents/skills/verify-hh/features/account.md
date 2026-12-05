# Account and profile

Tickets: EBS-9, EBS-38. Status: MVP (profile). Security, Payment methods and Notifications are placeholders.

Routes: `/account`, `/account/profile`, `/account/security`, `/account/payment-methods`, `/account/notifications`

## Sub-features

- Account menu (list rows).
- Profile: round avatar, photo drop zone, fields.

## How to get to it (user POV)

- Header: the user's name.

## Driving it with verify-hh

```bash
npm run verify -- signin --as customer
npm run verify -- shot /account/profile --width 390,1440 --full
```

## What proves it works

- Profile fields hold the signed-in user's data (customer: firstName=Kenneth, lastName=Masing). Check input values with `eval`, not `text`: field values are not in innerText.

## Gotchas

- Signed-in only: the guard sends a signed-out user to sign-in.
