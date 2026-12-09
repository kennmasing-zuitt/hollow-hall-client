// Pure helpers for cancelling a booking and its refund (EBS-22, EBS-96). The server decides what
// can be cancelled (`cancellable`, `cancelUntil`, `serverNow`) and where the refund is
// (`refund.status`); the browser only keeps checking the cutoff while the page stays open.
// `offset` is from clockOffset() in hold.js.

import { formatPrice } from "../../../lib/format.js";

const DAY_MS = 24 * 3600000;

// The moment cancel closes, as a time in ms: the server's `cancelUntil`, or 24 h before the start.
export function cancelCutoffMs(booking) {
    const until = Date.parse(booking?.cancelUntil);
    if (Number.isFinite(until)) return until;
    const start = Date.parse(booking?.event?.startsAt);
    return Number.isFinite(start) ? start - DAY_MS : NaN;
}

// True only for a confirmed booking the server allows to cancel, before the cutoff (server time).
// What was paid does not matter: the server cancels paid and free bookings alike.
export function canCancel(booking, now = Date.now(), offset = 0) {
    if (!booking || booking.status !== "confirmed" || booking.cancellable === false) return false;
    const cutoff = cancelCutoffMs(booking);
    return Number.isFinite(cutoff) && now + offset < cutoff;
}

// "available" (button), "closed" (24 h or less to go), "cancelled" (what happened), "none".
export function cancelState(booking, now = Date.now(), offset = 0) {
    if (!booking) return "none";
    if (booking.status === "cancelled") return "cancelled";
    if (booking.status !== "confirmed") return "none";
    return canCancel(booking, now, offset) ? "available" : "closed";
}

const REFUND_LABELS = {
    pending: "Refund pending",
    refunded: "Refunded",
    failed: "Refund failed",
};

export function refundLabel(status) {
    return Object.hasOwn(REFUND_LABELS, status) ? REFUND_LABELS[status] : "";
}

// What to do after POST /bookings/:ref/cancel failed. The answer is about what the server knows:
//   "refresh": 409 (not_cancellable, cancel_closed): the booking changed, read it again.
//   "gone":    404: not this user's booking (or a malformed reference): read it again, the page
//              then says "Booking not found".
//   "session": 401: api.js already sends the user to sign in; nothing to show here.
//   "unknown": no answer, a timeout, a 5xx or anything else. The server may or may not have
//              committed the cancel, so the page must read the booking before it says anything.
export function cancelOutcome(error) {
    const status = error?.response?.status;
    if (status === 409) return "refresh";
    if (status === 404) return "gone";
    if (status === 401) return "session";
    return "unknown";
}

// True when the server refused because the cutoff has passed (409 cancel_closed).
export function cancelClosed(error) {
    return error?.response?.status === 409 && error.response.data?.code === "cancel_closed";
}

// How the refund reads for a cancelled booking, from `refund.status` only: the cancel answer is
// always "pending"; "refunded" shows only once a read says so. Returns { status, line } or null
// when there is no refund (nothing was paid) or the status is not one the server sends.
export function refundView(booking) {
    const refund = booking?.refund;
    if (!refund || !Object.hasOwn(REFUND_LABELS, refund.status)) return null;
    const amount = formatPrice(refund.amount);
    let line;
    if (refund.status === "pending") line = `Your refund of ${amount} is being processed.`;
    else if (refund.status === "refunded") {
        const method = booking.payment?.method;
        line = method ? `${amount} was refunded to your ${method}.` : `${amount} was refunded.`;
    } else line = `The refund of ${amount} did not go through.`;
    return { status: refund.status, label: REFUND_LABELS[refund.status], line };
}
