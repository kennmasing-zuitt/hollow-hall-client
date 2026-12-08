// Organiser requests for the Bookings page (EBS-15). Everything goes through the single API
// client. Only administrators may call these: the server answers 403 to anyone else.
// TODO(EBS-15): paths and shapes are guesses until the backend exists.
import { api } from "../../api.js";

// One page of bookings: { items, page, pageSize, total, totalPages, events: [{ id, title }],
// allTotal, needsReply: { message, enquiry } } (EBS-46). `allTotal` is every booking ever made;
// `needsReply` counts the messages and Skybox enquiries waiting for an answer.
export async function listAdminBookings(params = {}) {
    const { data } = await api.get("/admin/bookings", { params });
    return data;
}

export async function fetchAdminBooking(ref) {
    const { data } = await api.get(`/admin/bookings/${encodeURIComponent(ref)}`);
    return data.booking;
}

// Every booking that matches the search and filters (not one page), as CSV text.
// TODO(EBS-21): path and shape are guesses until the backend exists.
export async function exportAdminBookings(params = {}) {
    const { data } = await api.get("/admin/bookings/export", { params, responseType: "text" });
    return data;
}
