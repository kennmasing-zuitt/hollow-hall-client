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

const salesNotStarted = (tier, now) =>
    Boolean(tier.salesStartAt) && new Date(tier.salesStartAt).getTime() > new Date(now).getTime();

// "vip" when the tier is a VIP tier (`type: "vip"` from the admin, or the older `vip` flag), else "ga".
export const tierType = (tier) => (tier?.type === "vip" || tier?.vip ? "vip" : "ga");

export const tierTypeLabel = (tier) => (tierType(tier) === "vip" ? "VIP" : "General admission");

// Tiers in the order the administrator set (`sortOrder`, lowest first). Tiers without a
// `sortOrder` come after, in their array order. Returns a new array.
export function orderedTiers(tiers) {
    const key = (tier) => (Number.isFinite(tier.sortOrder) ? tier.sortOrder : Infinity);
    return (tiers ?? [])
        .map((tier, index) => ({ tier, index }))
        .sort((a, b) => {
            const diff = key(a.tier) - key(b.tier);
            return diff === 0 || Number.isNaN(diff) ? a.index - b.index : diff;
        })
        .map((item) => item.tier);
}

// "before" sales open, "open", or "after" sales end.
export function salesWindow(tier, now = new Date()) {
    if (salesNotStarted(tier, now)) return "before";
    if (salesEnded(tier, now)) return "after";
    return "open";
}

const noneLeft = (tier) => Number.isFinite(tier.remaining) && tier.remaining <= 0;

// A tier a visitor can pick: on sale, not sold out, has tickets left, and not "on request".
export function isSelectable(tier, now = new Date()) {
    return !tier.soldOut && !tier.onRequest && !noneLeft(tier) && salesWindow(tier, now) === "open";
}

export function selectableTiers(event, now = new Date()) {
    return orderedTiers(event?.tiers).filter((tier) => isSelectable(tier, now));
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

// The availability line under a tier: "42 left · Sales end SAT, DEC 5", "Sales open SAT, DEC 5",
// "Sales ended MAR 02", "Sold out", "On request".
export function tierAvailability(tier, now = new Date()) {
    if (tier.onRequest) return "On request";
    if (tier.soldOut || noneLeft(tier)) return "Sold out";
    const window = salesWindow(tier, now);
    if (window === "before") return `Sales open ${formatDate(tier.salesStartAt)}`;
    if (window === "after") return `Sales ended ${formatDate(tier.salesEndAt)}`;
    const parts = [];
    if (Number.isFinite(tier.remaining)) parts.push(`${tier.remaining} left`);
    if (tier.salesEndAt) parts.push(`Sales end ${formatDate(tier.salesEndAt)}`);
    return parts.length ? parts.join(" · ") : "Available";
}
