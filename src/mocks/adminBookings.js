// Mock "server" side of the organiser Bookings page: every booking of every buyer. The bookings
// themselves live in mocks/bookings.js; this file filters and pages them.
//
// Shapes and rules follow hollow-hall-server v1.3.0 (src/mods/bookings/rest/v1, service/reads.ts):
// 12 a page, newest first, a page past the end is the last page, `allTotal` counts every booking,
// there is no text search (`q` is ignored), bad status/date/page is a 422, and the export is the
// server's 12-column CSV, one row per order line.
import {
    DATE_FILTERS,
    STATUS_FILTERS,
    bookingDateRange,
    toBookingsCsv,
} from "../mods/admin-bookings/lib/adminBookings.js";
import { paginate } from "../mods/events/lib/eventSearch.js";
import { allBookings } from "./bookings.js";

export const ADMIN_BOOKINGS_PAGE_SIZE = 12;
// The server refuses an export of more bookings than this.
export const EXPORT_MAX_BOOKINGS = 10_000;

const STATUSES = new Set(STATUS_FILTERS.map((item) => item.key).filter(Boolean));
const DATES = new Set(DATE_FILTERS.map((item) => item.key));
const VALIDATION_MESSAGE = "Check the highlighted fields.";
// The reference format of a booking: HHB-YYMMDD-NNNN (4 digits or more).
const REF = /^HHB-\d{6}-\d{4,}$/;

const createdAt = (booking) => Date.parse(booking.createdAt);

// The booking as the organiser list shows it (no QR code): the server's row, with every tier line.
function toAdminBooking(booking) {
    const { ref, status, name, email, event, tier, items, qty, total, payment } = booking;
    return {
        ref,
        status,
        name,
        email,
        event: { id: event.id, title: event.title, startsAt: event.startsAt, venue: event.venue },
        tier: { name: tier.name, vip: tier.vip },
        items: items.map((line) => ({ ...line, inclusions: [...(line.inclusions ?? [])] })),
        qty,
        total,
        payment,
        createdAt: booking.createdAt,
    };
}

// Newest first. The reference breaks a tie so the order never jumps between requests.
const newestFirst = (a, b) => createdAt(b) - createdAt(a) || b.ref.localeCompare(a.ref);

const unset = (value) => value === undefined || value === null || value === "";

// The server's query rules for the filters, as { errors } or { filter }. An empty value means "not
// set". The mock's event ids are not 24-hex, so the event is not checked here (a bad one is only a
// 422 on the real server).
function readFilter(query) {
    const errors = {};
    const status = unset(query.status) ? "" : String(query.status);
    if (status && !STATUSES.has(status)) errors.status = "Choose a valid status.";
    const date = unset(query.date) ? "all" : String(query.date);
    if (!DATES.has(date)) errors.date = "Choose a valid date range.";
    const event = unset(query.event) ? "" : String(query.event);
    return { errors, filter: { event, status, date } };
}

function readPage(value, errors) {
    if (unset(value)) return 1;
    const number = Number(value);
    if (!Number.isInteger(number)) errors.page = "Page must be a whole number.";
    else if (number < 1) errors.page = "Page must be 1 or more.";
    else if (number > 100_000) errors.page = "Page is too large.";
    return number;
}

const refuse = (errors, message = VALIDATION_MESSAGE) => [422, { message, errors }];

function matches(booking, { event, status }, range) {
    if (status && booking.status !== status) return false;
    if (event && booking.event.id !== event) return false;
    return !range || (createdAt(booking) >= range.from && createdAt(booking) < range.to);
}

const found = (filter) => {
    const range = bookingDateRange(filter.date, new Date());
    return allBookings()
        .map(toAdminBooking)
        .filter((booking) => matches(booking, filter, range))
        .sort(newestFirst);
};

// GET /admin/bookings?event=&status=&date=&page=
// Also: `events` (every event that has a booking) and `allTotal` (every booking ever made), whatever
// the filters are. `q` is not a filter: it is ignored, as on the server.
// TODO(EBS-98): there is no attendees list on the server, so no `mode` here.
export function listAdminBookings(query = {}) {
    const { errors, filter } = readFilter(query);
    const page = readPage(query.page, errors);
    if (Object.keys(errors).length) return refuse(errors);

    const all = allBookings();
    const events = [...new Map(all.map((b) => [b.event.id, b.event.title]))]
        .map(([id, title]) => ({ id, title }))
        .sort((a, b) => a.title.localeCompare(b.title));
    const result = paginate(found(filter), page, ADMIN_BOOKINGS_PAGE_SIZE);
    return [200, { ...result, events, allTotal: all.length }];
}

// GET /admin/bookings/:ref. A malformed reference is a 404, like an unknown one.
export function getAdminBooking(ref) {
    const booking = REF.test(ref) ? allBookings().find((b) => b.ref === ref) : null;
    if (!booking) return [404, { message: "Booking not found." }];
    return [200, { booking: { ...toAdminBooking(booking), refund: booking.refund ?? null } }];
}

// GET /admin/bookings/export?event=&status=&date=: the CSV of ALL matches, not one page.
// `max` is for tests.
export function exportAdminBookings(query = {}, max = EXPORT_MAX_BOOKINGS) {
    const { errors, filter } = readFilter(query);
    if (Object.keys(errors).length) return refuse(errors);
    const rows = found(filter);
    if (rows.length > max) {
        const message = "Too many bookings to export. Narrow the filters.";
        return refuse({ _: message }, message);
    }
    return [200, toBookingsCsv(rows)];
}
