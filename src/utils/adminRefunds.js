// Pure helpers for the organiser Refunds page (EBS-23): status filters, reason labels, whether
// a refund can be retried, and the list address.
//
// TODO(EBS-23): statuses, reason keys and the query names are guesses until the backend exists.
export const REFUND_STATUSES = ["pending", "refunded", "failed"];

export const STATUS_FILTERS = [
    { key: "", label: "All" },
    { key: "pending", label: "Pending" },
    { key: "refunded", label: "Refunded" },
    { key: "failed", label: "Failed" },
];

export const REASON_LABELS = {
    buyer_cancel: "Buyer cancel",
    event_cancelled: "Event cancelled",
    late_payment: "Late payment",
};

export function reasonLabel(reason) {
    return REASON_LABELS[reason] ?? "";
}

export function refundFilterLabel(status) {
    return STATUS_FILTERS.find((item) => item.key && item.key === status)?.label ?? "";
}

// Only a failed refund can be sent again, and never for more than was paid. The server checks
// the same thing: this only decides whether the button shows.
export function canRetry(refund) {
    if (!refund || refund.status !== "failed") return false;
    const amount = Number(refund.amount);
    const paid = Number(refund.paid);
    return Number.isFinite(amount) && Number.isFinite(paid) && amount <= paid;
}

const first = (value) => (Array.isArray(value) ? value[0] : value);

// ?status=&page= for the list. Junk values fall back to defaults.
export function parseRefundsQuery(query = {}) {
    const status = String(first(query.status) ?? "").trim();
    const page = Number(first(query.page));
    return {
        status: REFUND_STATUSES.includes(status) ? status : "",
        page: Number.isInteger(page) && page > 1 ? page : 1,
    };
}

export function toRefundsQuery(state = {}) {
    const clean = parseRefundsQuery(state);
    const query = {};
    if (clean.status) query.status = clean.status;
    if (clean.page > 1) query.page = String(clean.page);
    return query;
}
