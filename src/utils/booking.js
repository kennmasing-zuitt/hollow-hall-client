// Pure helpers for choosing tickets on the event page.
import { formatDate } from "./format.js";

export const MIN_QTY = 1;
export const MAX_QTY = 6;

// A whole number from `min` to `max`. Anything that is not a number becomes `min`.
export function clampQty(value, max = MAX_QTY) {
    const number = Math.floor(Number(value));
    if (!Number.isFinite(number)) return MIN_QTY;
    return Math.min(Math.max(number, MIN_QTY), Math.max(MIN_QTY, max));
}

const salesEnded = (tier, now) =>
    Boolean(tier.salesEndAt) && new Date(tier.salesEndAt).getTime() < new Date(now).getTime();

const noneLeft = (tier) => Number.isFinite(tier.remaining) && tier.remaining <= 0;

// A tier a visitor can pick: on sale, not sold out, has tickets left, and not "on request".
export function isSelectable(tier, now = new Date()) {
    return !tier.soldOut && !tier.onRequest && !noneLeft(tier) && !salesEnded(tier, now);
}

export function selectableTiers(event, now = new Date()) {
    return (event?.tiers ?? []).filter((tier) => isSelectable(tier, now));
}

// The tier chosen when the page opens: the first one on sale. "" when there is none.
export function defaultTierId(event, now = new Date()) {
    return selectableTiers(event, now)[0]?.id ?? "";
}

// The most tickets one order may hold for this tier: 6, or fewer when fewer are left.
export function maxQtyFor(tier) {
    const left = Number(tier?.remaining);
    return Number.isFinite(left) && left >= 0
        ? Math.min(MAX_QTY, Math.max(MIN_QTY, left))
        : MAX_QTY;
}

// Price for `qty` tickets of one tier. 0 when no tier is chosen.
export function totalFor(tier, qty) {
    if (!tier || !Number.isFinite(tier.price)) return 0;
    return tier.price * clampQty(qty, maxQtyFor(tier));
}

// The availability line under a tier: "42 left", "Sales end SAT, DEC 5", "Sold out", "On request".
export function tierAvailability(tier, now = new Date()) {
    if (tier.onRequest) return "On request";
    if (tier.soldOut || noneLeft(tier)) return "Sold out";
    if (salesEnded(tier, now)) return "Sales ended";
    const parts = [];
    if (Number.isFinite(tier.remaining)) parts.push(`${tier.remaining} left`);
    if (tier.salesEndAt) parts.push(`Sales end ${formatDate(tier.salesEndAt)}`);
    return parts.length ? parts.join(" · ") : "Available";
}
