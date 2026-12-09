// Pure helpers for the payment step (EBS-20).
import { formatPrice } from "../../../lib/format.js";

// How often the page asks the server if the payment is finished.
export const PAYMENT_POLL_MS = 2000;
// A payment still `processing` after this long is shown as "unknown": the buyer is told to check
// and not to pay twice (the server's own reconcile scan settles it later).
export const PAYMENT_UNKNOWN_MS = 90_000;

export const METHOD_LABELS = {
    gcash: "GCash",
    maya: "Maya",
    card: "Credit or debit card",
};

// Short names for buttons and the failure banner.
const SHORT_LABELS = { gcash: "GCash", maya: "Maya", card: "card" };

// The row names on a phone (Figma 43-1036): the card row is just "Card".
export const METHOD_SHORT_NAMES = { gcash: "GCash", maya: "Maya", card: "Card" };

export const METHOD_HINTS = {
    gcash: { long: "Opens the GCash app", short: "App" },
    maya: { long: "Opens the Maya app", short: "App" },
    card: { long: "Visa · Mastercard · JCB", short: "Visa · MC · JCB" },
};

// The rows of the payment step, in this order, always all three.
export const METHOD_ORDER = ["gcash", "maya", "card"];
export const COMING_SOON = "Coming soon";

// The methods the buyer can pick now: listed by the server (payment-options) and, for a card,
// with a card form this build can show.
export function usableMethods(listed, cardReady = true) {
    return METHOD_ORDER.filter(
        (method) => listed.includes(method) && (method !== "card" || cardReady),
    );
}

export const methodLabel = (method) => METHOD_LABELS[method] ?? String(method ?? "");
export const methodShortLabel = (method) => SHORT_LABELS[method] ?? String(method ?? "");

// "Pay ₱2,500 with GCash", "Pay ₱2,500 by card", "Try GCash again".
export function payButtonText(method, total, { retry = false } = {}) {
    const name = methodShortLabel(method);
    if (!method) return `Pay ${formatPrice(total)}`;
    if (retry) return `Try ${name} again`;
    const price = formatPrice(total);
    return method === "card" ? `Pay ${price} by card` : `Pay ${price} with ${name}`;
}

const FAILURE_REASONS = {
    card_declined: "Card declined by your bank",
    cancelled: "Cancelled in app",
    cancelled_in_app: "Cancelled in app",
    insufficient_funds: "Insufficient funds",
    network_error: "We could not reach the payment service",
};

export function failureReasonText(code) {
    return FAILURE_REASONS[code] ?? "The payment did not go through";
}
