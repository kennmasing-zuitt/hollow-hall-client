// Organiser requests (EBS-14, wired in EBS-97). Everything goes through the single API client.
// Only administrators may call these: the server answers 401 when signed out and 403 to anyone
// else, before it does any work. Shapes are those of hollow-hall-server v1.3.0 (admin-events.routes.ts).
// Errors: 404 { message }, 409 { message }, 422 { message, errors: { field: text } }; publish 422
// is { message, problems: [text] }. See lib/serverErrors.js.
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

// Makes an empty draft (201 { event }) and returns the event.
export async function createEvent() {
    const { data } = await api.post("/admin/events");
    return data.event;
}

// Saves details and/or tiers (PATCH, only the fields sent change). Never changes the status.
// The venue is flat: `venue` (the label), `city`; at most 5 tiers. Returns the event as saved.
export async function saveEvent(id, payload) {
    const { data } = await api.patch(`/admin/events/${encodeURIComponent(id)}`, payload);
    return data.event;
}

// Puts the event on sale. A 422 carries { problems: [text] } when it is not ready.
export async function publishEvent(id) {
    const { data } = await api.post(`/admin/events/${encodeURIComponent(id)}/publish`);
    return data.event;
}

// Cancels the event and starts a refund for each booking. Returns { event, refundedCount }:
// refundedCount counts refunds STARTED; `event.refunded` is true only once the server has no
// confirmed booking or open refund left. A second cancel answers 409.
export async function cancelEvent(id) {
    const { data } = await api.post(`/admin/events/${encodeURIComponent(id)}/cancel`);
    return data;
}

// The event that has the Pick of the week now: { id, title }, or null when nobody has it.
export async function fetchAdminPick() {
    const { data } = await api.get("/admin/events/pick");
    return data.event ?? null;
}
