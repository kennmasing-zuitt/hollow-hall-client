// Mock "server" side of the organiser Bookings page (EBS-15): every booking of every buyer.
// The bookings themselves live in mocks/bookings.js; this file searches, filters and pages them.
//
// TODO(EBS-15): paths, query names and shapes are guesses until the backend exists.
import { bookingDateRange, toBookingsCsv } from "../utils/adminBookings.js";
import { normalize, paginate } from "../utils/eventSearch.js";
import { allBookings } from "./bookings.js";

const createdAt = (booking) => Date.parse(booking.createdAt);

// The booking as the organiser list shows it (no QR code, no ticket inclusions).
function toAdminBooking(booking) {
    const { ref, status, name, email, event, tier, qty, total, payment } = booking;
    return {
        ref,
        status,
        name,
        email,
        event: { id: event.id, title: event.title, startsAt: event.startsAt, venue: event.venue },
        tier: { name: tier.name, vip: tier.vip },
        qty,
        total,
        payment,
        createdAt: booking.createdAt,
    };
}

// Newest first. The reference breaks a tie so the order never jumps between requests.
const newestFirst = (a, b) => createdAt(b) - createdAt(a) || b.ref.localeCompare(a.ref);

function matches(booking, { q, event, status }, range) {
    if (status && booking.status !== status) return false;
    if (event && booking.event.id !== event) return false;
    if (range && !(createdAt(booking) >= range.from && createdAt(booking) < range.to)) {
        return false;
    }
    const needle = normalize(q);
    if (!needle) return true;
    return [booking.ref, booking.email, booking.name].some((field) =>
        normalize(field).includes(needle),
    );
}

// GET /admin/bookings?q=&event=&date=&status=&page=
export function listAdminBookings(query = {}) {
    const all = allBookings();
    const range = bookingDateRange(query.date, new Date());
    const found = all.filter((booking) => matches(booking, query, range)).sort(newestFirst);

    // The Event filter lists every event that has a booking, even when nothing else matches.
    const events = [...new Map(all.map((b) => [b.event.id, b.event.title]))]
        .map(([id, title]) => ({ id, title }))
        .sort((a, b) => a.title.localeCompare(b.title));

    const result = paginate(found, query.page);
    return [200, { ...result, items: result.items.map(toAdminBooking), events }];
}

// GET /admin/bookings/:ref
export function getAdminBooking(ref) {
    const booking = allBookings().find((b) => b.ref === ref);
    return booking
        ? [200, { booking: toAdminBooking(booking) }]
        : [404, { message: "Booking not found." }];
}

// GET /admin/bookings/export?q=&event=&date=&status=: the CSV of ALL matches, not one page.
// TODO(EBS-21): path and shape are guesses until the backend exists.
export function exportAdminBookings(query = {}) {
    const range = bookingDateRange(query.date, new Date());
    const found = allBookings()
        .filter((booking) => matches(booking, query, range))
        .sort(newestFirst);
    return [200, toBookingsCsv(found)];
}
