// Checkout hold requests. Everything goes through the single API client.
import { api } from "../api.js";

// Holds the tickets for a while. The server checks the tier and the quantity (1 to 6), sets
// `expiresAt` and works out the total. Rejects with 404 (no event), 409 (tier not available)
// or 422 (bad quantity); the body has a `message`.
// TODO(EBS-10): the paths and the hold shape are guesses until the backend exists.
export async function createHold({ eventId, tierId, qty }) {
    const { data } = await api.post("/holds", { eventId, tierId, qty });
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
