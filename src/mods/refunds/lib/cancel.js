// Pure helpers for cancelling a booking and its refund (EBS-22). The server decides what can be
// cancelled (`cancellable`, `cancelUntil`, `serverNow`); the browser only keeps checking the
// cutoff while the page stays open. `offset` is from clockOffset() in hold.js.

const DAY_MS = 24 * 3600000;

// The moment cancel closes, as a time in ms: the server's `cancelUntil`, or 24 h before the start.
export function cancelCutoffMs(booking) {
    const until = Date.parse(booking?.cancelUntil);
    if (Number.isFinite(until)) return until;
    const start = Date.parse(booking?.event?.startsAt);
    return Number.isFinite(start) ? start - DAY_MS : NaN;
}

// True only for a confirmed booking, before the cutoff (server time).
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
    return REFUND_LABELS[status] ?? "";
}
