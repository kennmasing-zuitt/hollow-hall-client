# Account and profile

Tickets: EBS-9, EBS-38, EBS-89. Status: profile and photo run on the real API (EBS-89) and on the mock, which answers like the server. Security, Payment methods and Notifications are placeholders.

Routes: `/account`, `/account/profile`, `/account/security`, `/account/payment-methods`, `/account/notifications`

## Sub-features

- Account menu (list rows).
- Profile: round avatar, photo drop zone (upload progress, refusals), four fields (first name, last name, mobile, city; the email is never shown or sent), unsaved-changes confirm.

## How to get to it (user POV)

- Header: the user's name.

## Driving it with verify-hh

```bash
npm run verify -- signin --as customer
npm run verify -- shot /account/profile --width 390,1440 --full
npm run verify -- up --mocks off && npm run verify -- flow real-account --width 390,1440   # local server stack
```

## What proves it works

- Profile fields hold the signed-in user's data (customer: firstName=Kenneth, lastName=Masing). Check input values with `eval`, not `text`: field values are not in innerText.
- Mock: the customer's mobile reads `+639175550142` (stored form, as the server sends it).
- Real API (`flow real-account`, seeded `user@example.com`, "Regular User"): the inputs equal `GET /account/profile`; saving `0917 555 0142` shows `+639175550142` and a fresh GET and a reload show the same; a 51-character name is a field error and, sent past the form, a 422 `errors.firstName`; an `email` key is a 422; a photo upload shows "Uploading photo N%" and leaves one `<32 hex>.png` in `HH_SERVER_DIR/.verify/photos` with the uploaded bytes, the next upload (JPG) replaces it; a 6 MB file and a text file show the server's wording; a dirty form asks before leaving; the admin signing in afterwards sees the admin's profile. The flow puts the seeded profile back at the end.

## Gotchas

- Signed-in only: the guard sends a signed-out user to sign-in.
- The server stores the photo but has no route that serves it and the profile has no photo field (server follow-up EBS-57): after a reload the avatar shows initials. The preview after an upload is the file just sent, shown after the 200. Proof of storage is the file on the server's disk.
- `ProfileForm` merges each change into the draft it was last given: set fields one evaluation at a time (a single loop keeps only the last field). Status text is upper-cased by CSS: read `textContent`.
