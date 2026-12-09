# Admin: bookings

Tickets: EBS-15, EBS-46, EBS-98. Status: wired to the real API (hollow-hall-server v1.3.0); mock mode follows the same contract. Search, Message and Enquiry rows, and the needs-a-reply note are gone (the server has none of them); Attendees is off.

Routes: `/admin/bookings`, `/admin/bookings/:ref`

## Sub-features

- Toolbar: Buyers / Attendees (Attendees disabled until the server has an attendees list), Export CSV, and the Event, date and Status chips with the count "N OF <all time> · NEWEST FIRST" (N is every booking that matches, not the rows shown).
- Table: 12 rows a page, newest first, page links under it (`ListPagination`). A page past the end shows the last page the server sends. The Tickets cell is one part per order line: "2× GA, 1× VIP".
- Details: a drawer on wide screens, full screen on narrow ones; Tickets is one line per tier: "2 × General admission · ₱2,500 each · ₱5,000".
- States: loading, empty ("No bookings yet" when the server has none at all), no match, error with Try again; a 422 or 403 on the list shows the server's sentence with no retry.
- Export CSV: the server builds the file (12 columns, one row per tier line, booking total on the first line only); the client sends only `event`, `status` and `date`. A 422 (more than 10,000 bookings) shows the server's sentence in the toast. The mock builds the same file with `toBookingsCsv`.

## How to get to it (user POV)

- Admin sidebar: Bookings.

## Driving it with verify-hh

```bash
npm run verify -- flow admin-bookings --width 390,1440        # mocks on: two-tier booking, list, page 2, details, no match, export
npm run verify -- go /admin/bookings/HHB-260418-0731          # mocks on: a seeded booking
npm run verify -- up --mocks off                              # local hollow-hall-server v1.3.0
npm run verify -- flow real-admin-bookings --width 390,1440   # real API, see below
```

## What proves it works

- `flow admin-bookings` (mocks on) passes: a customer books 2 GA + 1 VIP, the admin list shows 12 rows with the matching count and page links, the new row reads "2× GA, 1× VIP", the details show two lines, page 2 has other rows, an event nobody has says "No bookings found" with "0 OF n", and the Export CSV file has the 12 columns, two rows for that booking and its total on the first only. No demo text, demo link, needs-a-reply note or search box is on the page and Attendees is disabled.
- `flow real-admin-bookings` (mocks off) passes, no mock adapter used:
    - Signed out, `GET /admin/bookings`, `/admin/bookings/<ref>` and `/admin/bookings/export` are 401; as the seeded customer they are 403.
    - Admin `GET /admin/bookings` is 200 with `items <= 12`, `pageSize` 12, `total <= allTotal`, `events`, and no `needsReply`. `?page=2` is page 2, `?page=999` is the last page. `?status=nope`, `?date=x`, `?page=0` and `?event=zzz` are 422 with a sentence under the field; the export with `status=nope` is 422. `HHB-1` and an unknown valid ref are 404 "Booking not found.".
    - A customer's two-tier booking (fake provider) is in the list with two items (2 and 1), reads "2× GA, 1× VIP", and the details show two lines equal to the server's `items`. The ref in the details is the list's ref, unchanged on a second read; refs match `^HHB-\d{6}-\d{4,}$`.
    - The screen equals direct API calls: rows and order of page 1, the count text from `total` and `allTotal`, page 2 (rows, current page, count).
    - Export through the button downloads the server's text unchanged; 12 headers in the server's order, rows equal the sum of tier lines, the total only on the first line of each booking, no `qr` or `HHB1:` text. With `status=confirmed` every row is Confirmed.
- Not proved on the real server: a buyer name that starts with `=`, `+`, `-` or `@` (needs a profile edit); the escaping is checked by `tests/adminBookings-utils.test.js` with the same inputs as the server's `cell()`. An export above 10,000 bookings is checked in `tests/adminBookings-real-api.test.js` against a double.

## Gotchas

- Both routes use one page component.
- Mock bookings are dated "days ago" from the moment the page loads, so the counts in mock mode change with the day; the flow reads them from the page.
- The real flow makes single-ticket bookings first (up to 12, on a fresh stack) so there is a page 2, then the two-tier booking, so that one is the newest and on page 1.
- The CSV is caught by wrapping `URL.createObjectURL` before the click; no file is written to disk.
