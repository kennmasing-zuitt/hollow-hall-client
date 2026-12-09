# Admin: Skybox enquiry inbox

Tickets: EBS-18, EBS-99. Status: wired to the real API (hollow-hall-server v1.3.0); mock mode follows the same contract.

Routes: `/admin/enquiries`, `/admin/enquiries/:ref`

## Sub-features

- Inbox list: 12 a page, newest first, status chips (All / New / Replied) with the server's counts, page links. A page past the end shows the last page the server sends.
- Details: a drawer on wide screens, full screen on narrow ones: the request, the buyer's notes, every reply and the reply box.
- A reply shows its delivery state (Queued / Sent / Failed), the address it went to and, only when it is Sent, the date the mail server took it. "Sent" means the mail server accepted the email, not that the buyer read it. The enquiry is Replied only after one reply is Sent.
- Reply box: 1 to 2000 characters after trimming. The box clears only when the reply is saved; a Failed send, a 409, a 422 or an unknown outcome keeps the text.
- States: loading, empty, no match, error with Try again; a 403 shows the server's sentence with no retry.

## How to get to it (user POV)

- Admin sidebar: Enquiries.

## Driving it with verify-hh

```bash
npm run verify -- flow admin-enquiries --width 390,1440        # mocks on: list, page 2, details, reply sent, 422, counts
npm run verify -- up --mocks off                                # local hollow-hall-server v1.3.0 + mail catcher
npm run verify -- flow real-admin-enquiries --width 390,1440    # real API, see below
```

## What proves it works

- `flow admin-enquiries` (mocks on) passes: the list shows up to 12 HHE- rows with the matching count, page 2 has other rows, a New enquiry opens as New, an empty reply shows "Write a reply before you send it." and sends nothing, a reply shows Sent, a PHT date, the buyer's address and the text, the status is Replied, the box is empty, the toast says "Reply sent", and the row and the counts moved one from New to Replied.
- `flow real-admin-enquiries` (mocks off, mail catcher) passes, no mock adapter used:
    - Signed out, the three routes are 401; as the seeded customer they are 403.
    - Admin `GET /admin/enquiries` is 200 (12 a page, counts add up, newest first); `?status=new` is 200; `?status=bogus` is 422; `?page=2` is page 2; `?page=9999` is the last page. An unknown ref is 404 "Enquiry not found."; a real ref is 200 with `replies: []`. A reply of "" or 2001 characters is 422 with `errors.message` and nothing is saved.
    - The screen equals direct API calls: rows, count and chips, `?status=new`, page 2 (pager says 2) and `?page=9999` (the address becomes the last page).
    - A reply through the page: the catcher got one message to the enquiry's email with a subject; `replies[]` has `deliveryStatus: "sent"`, `toEmail` and a `sentAt`; the page shows Sent with that date, the enquiry is Replied.
    - With the catcher refusing, the reply is a 502: the page says "The reply is saved but the email was not sent. Try again.", keeps the text, shows Failed with no date; the API has the reply `failed` with `sentAt: null`, the enquiry is still `new`, nothing was caught. With the catcher back, the same text goes out on the same entry: one reply, `sent`, one caught message, enquiry Replied.
    - A double click (two submits and two clicks in one tick) leaves one reply and one caught message.
    - After the three replies the rows are Replied and the counts equal the API.
- Not proved on the real server: a reply left Queued (the server finishes the send before it answers; `tests/adminEnquiries-real-api.test.js` covers the page with a 201 that has a queued reply) and a lost answer (same test file).

## Gotchas

- Enquiry refs are generated; read one from the list (`flow tour` does).
- A new buyer enquiry (EBS-95) shows up here as New with no reply. `flow real-enquiry` reads the list and detail as admin and finds the ref.
- The server sends no id for a reply: the page finds the reply it just sent by its text, the key the server uses too.
- The delivery and status labels are uppercased by CSS: match on `textContent`.
- Going between 390 and 1440 swaps the full screen for the drawer and rebuilds the reply box, so unsent text is lost. A flow that takes shots at both widths types the text again.
- Mock mode has a test hook, `setMockReplyOutcome("sent" | "failed" | "queued")` in `src/mocks/enquiries.js`, for tests only. A browser flow cannot reach it, so the failed and queued states are proved by `tests/AdminEnquiriesPage.test.js` and by the real flow.
