// Organiser requests for the Bookings page (EBS-15). Everything goes through the single API
// client. Only administrators may call these: the server answers 403 to anyone else.
// Contract: hollow-hall-server v1.3.0, src/mods/bookings/rest/v1 (admin-bookings.routes.ts).
import { api } from "../../api.js";

// One page of bookings (12 a page, newest first): { items, page, pageSize, total, totalPages,
// events: [{ id, title }], allTotal }. Params: { event, status, date, page }. `allTotal` is every
// booking ever made. The server has no text search: it ignores `q`.
export async function listAdminBookings(params = {}) {
    const { data } = await api.get("/admin/bookings", { params });
    return data;
}

export async function fetchAdminBooking(ref) {
    const { data } = await api.get(`/admin/bookings/${encodeURIComponent(ref)}`);
    return data.booking;
}

// Every booking that matches the filters { event, status, date } (not one page), as the server's
// CSV text (one row per order line).
export async function exportAdminBookings(params = {}) {
    const { data } = await api.get("/admin/bookings/export", { params, responseType: "text" });
    return data;
}
