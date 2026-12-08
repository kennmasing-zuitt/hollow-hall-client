// Checkout hold requests. Everything goes through the single API client.
import { api } from "../../api.js";

// Holds the tickets for a while. Send `lines: [{ tierId, qty }]` (or one `tierId` and `qty`).
// The server checks the tiers and the quantities (4 tickets per order), sets `expiresAt` and
// works out the total. Rejects with 404 (no event), 409 (tier not available) or 422 (bad
// quantity); the body has a `message`.
// TODO(EBS-10): the paths and the hold shape are guesses until the backend exists.
export async function createHold({ eventId, tierId, qty, lines }) {
    const body = lines ? { eventId, lines } : { eventId, tierId, qty };
    const { data } = await api.post("/holds", body);
    return data.hold;
}

// Changes the tickets on a hold. The total is worked out again; the deadline does not move.
// An empty list is allowed. Rejects with 404, 409, 410 (the hold has ended) or 422.
// TODO(EBS-39): path and shape are guesses until the backend exists.
export async function updateHold(id, lines) {
    const { data } = await api.put(`/holds/${encodeURIComponent(id)}`, { lines });
    return data.hold;
}

// The hold as it stands now. `status` is "active", "released" or "expired".
export async function fetchHold(id) {
    const { data } = await api.get(`/holds/${encodeURIComponent(id)}`);
    return data.hold;
}

// Gives the tickets back.
export async function releaseHold(id) {
    await api.delete(`/holds/${encodeURIComponent(id)}`);
}
