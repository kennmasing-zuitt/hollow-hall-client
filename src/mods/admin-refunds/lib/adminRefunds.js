// Pure helpers for the organiser Refunds page (EBS-23, EBS-100): status filters, reason labels,
// whether a refund can be retried, the list address and the words for a retry that did not work.
// Statuses, reason keys and query names are those of hollow-hall-server v1.3.0.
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

// What the server may or may not have done is unknown: no answer at all, or a 5xx.
export const UNKNOWN_RETRY_MESSAGE = "We could not confirm the retry. Checking the refund status.";
const FALLBACK_RETRY_MESSAGE = "We could not retry this refund. Try again.";

// The sentence under a row after a retry failed. 404 and 409 carry the server's own words; no
// response or a 5xx means the retry may still have been accepted, so it is never called failed.
export function retryMessage(error) {
    const response = error?.response;
    if (!response || response.status >= 500) return UNKNOWN_RETRY_MESSAGE;
    const text = response.data?.message;
    if ((response.status === 404 || response.status === 409) && typeof text === "string" && text) {
        return text;
    }
    return FALLBACK_RETRY_MESSAGE;
}
