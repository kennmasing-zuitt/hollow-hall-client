// Mock "server" side of the organiser Refunds page (EBS-23). The refunds live on the bookings
// (mocks/bookings.js); this file lists, filters and pages them, and retries a failed one.
// Nothing here ever writes "refunded": only the mock provider clock does (settleRefund).
//
// Answers like hollow-hall-server v1.3.0 (src/mods/refunds, EBS-100): 12 a page, newest first, a
// page past the end is the last page, an empty filter means "not set", and a bad status or page
// is a 422 with `errors`. `counts` ignore the filter.
import { REFUND_STATUSES } from "../mods/admin-refunds/lib/adminRefunds.js";
import { paginate } from "../mods/events/lib/eventSearch.js";
import { allBookings, retryRefund } from "./bookings.js";

const updatedAt = (row) => Date.parse(row.updatedAt);

// Newest first. The reference breaks a tie so the order never jumps between requests.
const newestFirst = (a, b) => updatedAt(b) - updatedAt(a) || b.ref.localeCompare(a.ref);

function toRefundRow(booking) {
    const { refund } = booking;
    return {
        ref: booking.ref,
        name: booking.name,
        event: { id: booking.event.id, title: booking.event.title },
        amount: refund.amount,
        paid: booking.total,
        reason: refund.reason ?? "buyer_cancel",
        status: refund.status,
        updatedAt: refund.updatedAt,
        attempts: refund.attempts ?? 1,
    };
}

const unset = (value) => value === undefined || value === null || value === "";

// The server's query rules, as { errors } (field -> sentence) for status and page.
function queryProblems(query) {
    const errors = {};
    if (!unset(query.status) && !REFUND_STATUSES.includes(query.status)) {
        errors.status = "Choose a valid status.";
    }
    if (!unset(query.page)) {
        const number = Number(query.page);
        if (!Number.isInteger(number)) errors.page = "Page must be a whole number.";
        else if (number < 1) errors.page = "Page must be 1 or more.";
        else if (number > 100_000) errors.page = "Page is too large.";
    }
    return errors;
}

// GET /admin/refunds?status=&page=
export function listAdminRefunds(query = {}) {
    const errors = queryProblems(query);
    if (Object.keys(errors).length)
        return [422, { message: "Check the highlighted fields.", errors }];
    const status = unset(query.status) ? "" : query.status;
    const rows = allBookings()
        .filter((booking) => booking.refund)
        .map(toRefundRow)
        .sort(newestFirst);
    const counts = { all: rows.length };
    for (const name of REFUND_STATUSES) {
        counts[name] = rows.filter((row) => row.status === name).length;
    }
    const found = status ? rows.filter((row) => row.status === status) : rows;
    return [200, { ...paginate(found, unset(query.page) ? 1 : query.page), counts }];
}

// POST /admin/refunds/:ref/retry. The body is not read.
export function retryAdminRefund(ref) {
    const [status, data] = retryRefund(ref);
    return status === 200 ? [200, { refund: toRefundRow(data.booking) }] : [status, data];
}
