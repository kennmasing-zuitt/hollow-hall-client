// Checkout hold requests (hollow-hall-server holds module). Everything goes through the single
// API client. This file is transport only: the order of requests, retries and the current
// hold are owned by lib/holdSession.js.
import { api } from "../../api.js";

// Holds the tickets for a while. Send `lines: [{ tierId, qty }]` (or one `tierId` and `qty`).
// The server checks the tiers and the quantities (1 to 6 tickets in all), sets `expiresAt` and
// works out the total. `key` is the Idempotency-Key (1 to 100 characters): a repeated key from
// the same user answers 200 with the SAME hold, so a lost answer can be sent again safely.
// Resolves with the hold. Rejects with 404 (no event), 409 TICKETS_UNAVAILABLE, 422 (bad
// quantity: `errors.qty`, or `errors.lines` for more than 5 tiers; a bad key too); the body
// has a `message`.
export async function createHold({ eventId, tierId, qty, lines }, { key } = {}) {
    const body = lines ? { eventId, lines } : { eventId, tierId, qty };
    const { data } = await api.post(
        "/holds",
        body,
        key ? { headers: { "Idempotency-Key": key } } : {},
    );
    return data.hold;
}

// Changes the tickets on a hold. `lines` are the quantities wanted, not a change, so sending
// them again is safe. The total is worked out again; `expiresAt` never grows. An empty list is
// refused (422). Rejects with 404, 410 HOLD_ENDED (released, expired or paid), 409
// TICKETS_UNAVAILABLE or PAYMENT_IN_PROGRESS, or 422 HOLD_QUANTITY.
export async function updateHold(id, lines) {
    const { data } = await api.put(`/holds/${encodeURIComponent(id)}`, { lines });
    return data.hold;
}

// The hold as it stands now. `status` is "active", "released", "expired" or "paid"; an active
// hold past its deadline already reads "expired". `serverNow` is the server clock.
export async function fetchHold(id) {
    const { data } = await api.get(`/holds/${encodeURIComponent(id)}`);
    return data.hold;
}

// Gives the tickets back (204). Safe to repeat. An overdue hold ends as expired and its stock
// comes back at once.
export async function releaseHold(id) {
    await api.delete(`/holds/${encodeURIComponent(id)}`);
}
