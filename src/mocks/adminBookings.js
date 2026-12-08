// Mock "server" side of the organiser Bookings page (EBS-15): every booking of every buyer.
// The bookings themselves live in mocks/bookings.js; this file searches, filters and pages them.
//
// EBS-46 (Figma 80-2463): the list also carries a fixed Figma sample (DEMO_ROWS below), the
// message and Skybox enquiry rows that need a reply, and an all-time total.
//
// TODO(EBS-15): paths, query names and shapes are guesses until the backend exists.
import { bookingDateRange, toBookingsCsv } from "../mods/admin-bookings/lib/adminBookings.js";
import { normalize, paginate } from "../mods/events/lib/eventSearch.js";
import { allBookings } from "./bookings.js";

const createdAt = (booking) => Date.parse(booking.createdAt);

// TODO(EBS-46): the Figma rows are dated Apr 1 2026, so the date filter reads "now" as Apr 2 2026
// (PHT) here. The real API uses the real clock; bookingDateRange(key, now) already does.
export const DEMO_NOW = new Date("2026-04-02T12:00:00+08:00");
// TODO(EBS-46): a mock constant until the API returns the all-time number of bookings.
export const ALL_TOTAL = 2418;

const demoPayment = (ref, verified) => ({
    method: "GCash",
    ref,
    verifiedAt: verified ? "2026-04-01T21:05:00+08:00" : null,
});
const SB19 = {
    id: "7",
    title: "SB19 · Wakas at Simula",
    startsAt: "2026-04-18T18:00:00+08:00",
    venue: "SMDC Festival Grounds, Parañaque",
};
const GA = { name: "General admission", vip: false };
const VIP = { name: "VIP", vip: true };

// The Figma sample, newest first. Fixed dates (PHT). A row here replaces a seed with the same
// reference. "message" and "enquiry" are not booking statuses: they are things waiting for a reply.
// TODO(EBS-46): the enquiry row links to an enquiry the mock inbox does not hold.
const DEMO_ROWS = [
    {
        ref: "HB-260418-0731",
        status: "message",
        name: "Kenneth Masing",
        email: "kenneth@example.com",
        event: SB19,
        tier: GA,
        qty: 1,
        total: 2500,
        payment: demoPayment("7731 0418", true),
        createdAt: "2026-04-01T21:04:00+08:00",
    },
    {
        ref: "HB-260418-0730",
        status: "confirmed",
        name: "Andrea Santos",
        email: "andrea.s@example.com",
        event: SB19,
        tier: VIP,
        qty: 2,
        total: 25000,
        payment: demoPayment("7730 0418", true),
        createdAt: "2026-04-01T20:58:00+08:00",
    },
    {
        ref: "ENQ-260418-0093",
        status: "enquiry",
        name: "Kenneth Masing",
        email: "kenneth@example.com",
        event: { ...SB19, id: "7-skybox", title: "SB19 · Skybox" },
        tier: { name: "Skybox", vip: true },
        qty: 6,
        total: 0,
        payment: demoPayment("", false),
        createdAt: "2026-04-01T20:41:00+08:00",
    },
    {
        ref: "HB-260419-1188",
        status: "confirmed",
        name: "Miguel Reyes",
        email: "mreyes@example.com",
        event: {
            id: "2",
            title: "BINI",
            startsAt: "2026-04-19T18:00:00+08:00",
            venue: "Philippine Arena, Bulacan",
        },
        tier: GA,
        qty: 4,
        total: 14000,
        payment: demoPayment("1188 0419", true),
        createdAt: "2026-04-01T20:12:00+08:00",
    },
    {
        ref: "HB-260430-0042",
        status: "confirmed",
        name: "Bea Cruz",
        email: "bea.cruz@example.com",
        event: {
            id: "10",
            title: "Comedy Manila: Big Room",
            startsAt: "2026-04-30T19:30:00+08:00",
            venue: "Main Hall",
        },
        tier: { name: "Seated", vip: false },
        qty: 2,
        total: 2400,
        payment: demoPayment("0042 0430", true),
        createdAt: "2026-04-01T19:55:00+08:00",
    },
    {
        ref: "HB-260418-0712",
        status: "pending",
        name: "Paolo Lim",
        email: "paolo.lim@example.com",
        event: SB19,
        tier: GA,
        qty: 1,
        total: 2500,
        payment: demoPayment("0712 0418", false),
        createdAt: "2026-04-01T19:30:00+08:00",
    },
    {
        ref: "HB-260509-0112",
        status: "cancelled",
        name: "Kenneth Masing",
        email: "kenneth@example.com",
        event: {
            id: "extra-1",
            title: "Hollow Sessions: Open Mic",
            startsAt: "2026-05-09T20:00:00+08:00",
            venue: "Hollow Hall · Lounge, Makati",
        },
        tier: { name: "Free", vip: false },
        qty: 2,
        total: 0,
        payment: demoPayment("0112 0509", false),
        createdAt: "2026-03-30T11:20:00+08:00",
    },
];

// Every row the organiser can see: the seeded bookings, with the Figma sample on top.
function everyRow() {
    const demoRefs = new Set(DEMO_ROWS.map((row) => row.ref));
    return [
        ...DEMO_ROWS.map((row) => ({ ...row })),
        ...allBookings()
            .filter((booking) => !demoRefs.has(booking.ref))
            .map(toAdminBooking),
    ];
}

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
// Also: allTotal (every booking ever) and needsReply ({ message, enquiry }, whatever the filters).
// TODO(EBS-46): there is no attendees list yet, so the Buyers/Attendees toggle has no `mode` here.
export function listAdminBookings(query = {}) {
    const all = everyRow();
    const range = bookingDateRange(query.date, DEMO_NOW);
    const found = all.filter((booking) => matches(booking, query, range)).sort(newestFirst);

    // The Event filter lists every event that has a booking, even when nothing else matches.
    const events = [...new Map(all.map((b) => [b.event.id, b.event.title]))]
        .map(([id, title]) => ({ id, title }))
        .sort((a, b) => a.title.localeCompare(b.title));

    const needsReply = {
        message: all.filter((b) => b.status === "message").length,
        enquiry: all.filter((b) => b.status === "enquiry").length,
    };
    const result = paginate(found, query.page);
    return [200, { ...result, events, allTotal: ALL_TOTAL, needsReply }];
}

// GET /admin/bookings/:ref
export function getAdminBooking(ref) {
    const booking = everyRow().find((b) => b.ref === ref);
    return booking ? [200, { booking }] : [404, { message: "Booking not found." }];
}

// GET /admin/bookings/export?q=&event=&date=&status=: the CSV of ALL matches, not one page.
// TODO(EBS-21): path and shape are guesses until the backend exists.
export function exportAdminBookings(query = {}) {
    const range = bookingDateRange(query.date, DEMO_NOW);
    const found = everyRow()
        .filter((booking) => matches(booking, query, range))
        .sort(newestFirst);
    return [200, toBookingsCsv(found)];
}
