// Mock "server" side of the organiser Refunds page (EBS-23). The refunds live on the bookings
// (mocks/bookings.js); this file lists, filters and pages them, and retries a failed one.
// Nothing here ever writes "refunded": only the mock provider clock does (settleRefund).
//
// TODO(EBS-23): paths, query names and shapes are guesses until the backend exists.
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

// GET /admin/refunds?status=&page=
export function listAdminRefunds(query = {}) {
    const status = REFUND_STATUSES.includes(query.status) ? query.status : "";
    const rows = allBookings()
        .filter((booking) => booking.refund)
        .map(toRefundRow)
        .sort(newestFirst);
    const counts = { all: rows.length };
    for (const name of REFUND_STATUSES) {
        counts[name] = rows.filter((row) => row.status === name).length;
    }
    const found = status ? rows.filter((row) => row.status === status) : rows;
    return [200, { ...paginate(found, query.page), counts }];
}

// POST /admin/refunds/:ref/retry. The body is not read.
export function retryAdminRefund(ref) {
    const [status, data] = retryRefund(ref);
    return status === 200 ? [200, { refund: toRefundRow(data.booking) }] : [status, data];
}
