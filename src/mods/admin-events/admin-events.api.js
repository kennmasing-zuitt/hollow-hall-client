// Organiser requests (EBS-14). Everything goes through the single API client.
// Only administrators may call these: the server answers 403 to anyone else.
// TODO(EBS-14): paths and shapes are guesses until the backend exists.
import { api } from "../../api.js";

// One page of events: { items, page, pageSize, total, totalPages, counts }.
export async function listAdminEvents(params = {}) {
    const { data } = await api.get("/admin/events", { params });
    return data;
}

export async function fetchAdminEvent(id) {
    const { data } = await api.get(`/admin/events/${encodeURIComponent(id)}`);
    return data.event;
}

// Makes an empty draft and returns it.
export async function createEvent() {
    const { data } = await api.post("/admin/events");
    return data.event;
}

// Saves details and/or tiers as a draft. Never changes the status.
export async function saveEvent(id, payload) {
    const { data } = await api.patch(`/admin/events/${encodeURIComponent(id)}`, payload);
    return data.event;
}

// Puts the event on sale. A 422 carries { problems: [text] } when it is not ready.
export async function publishEvent(id) {
    const { data } = await api.post(`/admin/events/${encodeURIComponent(id)}/publish`);
    return data.event;
}

// Cancels the event and refunds every booking. Returns { event, refundedCount }.
export async function cancelEvent(id) {
    const { data } = await api.post(`/admin/events/${encodeURIComponent(id)}/cancel`);
    return data;
}

// The event that has the Pick of the week now: { id, title }, or null when nobody has it.
// TODO(EBS-19): path and shape are guesses until the backend exists.
export async function fetchAdminPick() {
    const { data } = await api.get("/admin/events/pick");
    return data.event ?? null;
}
