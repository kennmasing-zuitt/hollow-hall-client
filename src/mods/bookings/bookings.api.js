// Booking requests. Everything goes through the single API client.
import { api } from "../../api.js";

// The booking as the server reports it now. `status` is "pending" (payment being checked),
// "confirmed", "failed" or "cancelled". `items` holds one line per tier bought. `qrCode`
// (HHB1:<ref>.<secret>) is on this read only, for the owner of a confirmed booking: it is drawn
// as it comes and never built here. Rejects with 404 when there is no such booking for this
// user (also for a malformed reference).
export async function fetchBooking(ref) {
    const { data } = await api.get(`/bookings/${encodeURIComponent(ref)}`);
    return data.booking;
}

// The signed-in user's bookings: confirmed and cancelled ones, newest first, only this user's.
// The server sends them in pages ({ bookings, page, pageSize, total, totalPages }); every page is
// read, up to MAX_PAGES. A row never has a `qrCode`.
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

export async function fetchMyBookings() {
    const bookings = [];
    let page = 1;
    let more = true;
    while (more) {
        const { data } = await api.get("/bookings", { params: { page, limit: PAGE_SIZE } });
        bookings.push(...(data.bookings ?? []));
        more = page < (Number(data.totalPages) || 1) && page < MAX_PAGES;
        page += 1;
    }
    return bookings;
}

// Cancels the whole booking and starts the refund. No body: there is no partial cancel, and the
// server reads none. Resolves with the booking as GET /bookings/:ref shows it at that moment:
// status "cancelled", `cancelledAt`, and `refund` { status: "pending", amount, reason, ... } or
// null when nothing was paid. The refund is never "refunded" in this answer: the provider
// settles it later, and only a later read says so. Rejects with 404 (not this user's booking, or
// a malformed reference), 409 ({ code: "cancel_closed" | "not_cancellable", message }) when it
// can no longer be cancelled, 401 (signed out). No answer at all (network, timeout, 5xx) means
// the cancel may or may not have happened: see cancelOutcome() in refunds/lib/cancel.js.
export async function cancelBooking(ref) {
    const { data } = await api.post(`/bookings/${encodeURIComponent(ref)}/cancel`);
    return data.booking;
}
