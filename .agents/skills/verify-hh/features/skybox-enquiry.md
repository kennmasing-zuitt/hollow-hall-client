# Skybox enquiry form

Tickets: EBS-17, EBS-43, EBS-95. Status: wired to the real API (`POST /enquiries`, hollow-hall-server v1.3.0); mock mode follows the same contract.

Routes: `/events/:id/enquire/:tierId`

## Sub-features

- Enquiry form and summary panel.
- Sent screen: the reference the server made, the stored mobile (`+639…`), two next steps. An enquiry holds nothing and takes no payment; the organiser replies by email.

## How to get to it (user POV)

- Event VIP page: the Skybox block. Signed-in only.

## Driving it with verify-hh

```bash
npm run verify -- signin --as customer
npm run verify -- shot /events/1/enquire/skybox --width 390,1440
npm run verify -- flow enquiry --width 390,1440           # mock mode
npm run verify -- up --mocks off && npm run verify -- flow real-enquiry --width 390,1440   # local server
```

## What proves it works

- h1 "ENQUIRE ABOUT A SKYBOX"; the foot reads "Sending this does not reserve a box or take payment. The organiser replies to you by email."
- `flow enquiry` (mock): a bad mobile shows "Enter a Philippine mobile number, for example 0917 555 0142." and sends nothing; a good one shows `HHE-YYMMDD-NNNN` (YYMMDD = today in Asia/Manila), `MOBILE +639175550142` and two steps. 7 checks ok.
- `flow real-enquiry` (local server, fresh customer): POST /enquiries answers 201 with the server ref and the stored mobile; two submits and two clicks in one tick send one POST and make one row; 422 on an 81-character company and on a bad mobile; 409 on the GA tier; 401 signed out; the customer gets 403 on `/admin/enquiries`; as admin the list holds exactly the two refs with status `new`, and `GET /admin/enquiries/:ref` has `replies: []`. 18 checks ok.
- Not provable on the local server: the 429 (its verify stack sets `ENQUIRY_RATE_LIMIT_MAX` to 10000). `tests/enquiries-real-api.test.js` proves the page message against a double of the server.

## Gotchas

- Signed-in only.
- No idempotency key on create: two POSTs make two enquiries. The page sends one request per send (a lock set before the first await).
- A header search form is also a `form`: scope flow selectors to `main form`.
- Mock mode has no XHR: count requests with the unit tests, not the flow.
