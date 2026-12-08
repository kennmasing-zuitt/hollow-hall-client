// Pure helpers for choosing tickets on the event page.
import { formatDate, formatMonthDay } from "../../../lib/format.js";

export const MIN_QTY = 1;
export const MAX_QTY = 6;
// Checkout takes at most 4 tickets per order, all tiers together (Figma 42-827 footnote).
export const ORDER_MAX = 4;

// A whole number from `min` (1 unless told otherwise) to `max`. Anything that is not a number
// becomes `min`.
export function clampQty(value, max = MAX_QTY, min = MIN_QTY) {
    const number = Math.floor(Number(value));
    if (!Number.isFinite(number)) return min;
    return Math.min(Math.max(number, min), Math.max(min, max));
}

const salesEnded = (tier, now) =>
    Boolean(tier.salesEndAt) && new Date(tier.salesEndAt).getTime() < new Date(now).getTime();

const salesNotStarted = (tier, now) =>
    Boolean(tier.salesStartAt) && new Date(tier.salesStartAt).getTime() > new Date(now).getTime();

// "vip" when the tier is a VIP tier (`type: "vip"` from the admin, or the older `vip` flag), else "ga".
export const tierType = (tier) => (tier?.type === "vip" || tier?.vip ? "vip" : "ga");

export const tierTypeLabel = (tier) => (tierType(tier) === "vip" ? "VIP" : "General admission");

// The short tier name used in stat values: "GA", "VIP", or the tier's own name (Gold, Skybox).
export function tierShortLabel(tier) {
    if (tierType(tier) === "vip") return "VIP";
    const isGa = tier?.id === "ga" || /^general admission$/i.test(tier?.name ?? "");
    return isGa ? "GA" : (tier?.name ?? "");
}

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

// The meta line under a tier name on the event page: "TIER 1 · 38 LEFT",
// "TIER 2 · SALES END APR 17", "ENDED MAR 02", "TOP TIER · LIMITED" (on-request tiers).
// `index` is the tier's place in the admin order, from 0.
export function tierMeta(tier, index = 0, now = new Date()) {
    if (tier.onRequest) return "TOP TIER · LIMITED";
    const window = salesWindow(tier, now);
    if (window === "after") return `ENDED ${formatMonthDay(tier.salesEndAt)}`;
    const parts = [`TIER ${index + 1}`];
    if (window === "before") {
        parts.push(`SALES OPEN ${formatMonthDay(tier.salesStartAt)}`);
    } else if (tier.soldOut || noneLeft(tier)) {
        parts.push("SOLD OUT");
    } else {
        if (Number.isFinite(tier.remaining)) parts.push(`${tier.remaining} LEFT`);
        if (tier.salesEndAt) parts.push(`SALES END ${formatMonthDay(tier.salesEndAt)}`);
    }
    return parts.join(" · ");
}

// Quantities per tier, `{ tierId: n }`: the cheapest tier on sale starts at 1, the rest at 0.
// Every tier has a key.
export function defaultQuantities(event, now = new Date()) {
    const quantities = Object.fromEntries((event?.tiers ?? []).map((tier) => [tier.id, 0]));
    const cheapest = selectableTiers(event, now)
        .filter((tier) => Number.isFinite(tier.price))
        .sort((a, b) => a.price - b.price)[0];
    if (cheapest) quantities[cheapest.id] = 1;
    return quantities;
}

// How many tickets all the quantities hold together.
export function ticketCount(quantities) {
    return Object.values(quantities ?? {}).reduce(
        (sum, n) => sum + (Number(n) > 0 ? Number(n) : 0),
        0,
    );
}

// Price of all the chosen tickets together.
export function totalForQuantities(event, quantities) {
    return (event?.tiers ?? []).reduce((sum, tier) => {
        const qty = Math.max(0, Math.floor(Number(quantities?.[tier.id]) || 0));
        return Number.isFinite(tier.price) ? sum + tier.price * qty : sum;
    }, 0);
}

// The most one tier's stepper may reach: the tickets left in the tier, and `cap` tickets per
// order (6 on the event page, 4 at checkout) minus those already chosen in the other tiers.
export function lineMax(tier, quantities, cap = MAX_QTY) {
    const others = ticketCount(quantities) - Math.max(0, Number(quantities?.[tier.id]) || 0);
    const room = Math.max(0, cap - others);
    const left = Number(tier?.remaining);
    return Number.isFinite(left) && left >= 0 ? Math.min(left, room) : room;
}

// Reads "vip:1,ga:2" (the checkout link) into [{ tierId, qty }]. Bad parts are dropped.
export function parseLines(value) {
    return String(value ?? "")
        .split(",")
        .map((part) => part.split(":"))
        .map(([tierId, qty]) => ({ tierId: (tierId ?? "").trim(), qty: Math.floor(Number(qty)) }))
        .filter((line) => line.tierId && Number.isFinite(line.qty) && line.qty > 0);
}

// Keeps the first `cap` tickets, in the order given (the admin tier order on the event page).
// Lines with nothing left are dropped. Returns a new array.
export function clampLines(lines, cap = ORDER_MAX) {
    let room = cap;
    const kept = [];
    for (const line of lines ?? []) {
        const qty = Math.min(Math.max(0, Math.floor(Number(line.qty) || 0)), room);
        if (qty <= 0) continue;
        kept.push({ ...line, qty });
        room -= qty;
    }
    return kept;
}

// The tiers with at least one ticket chosen, in the admin order: [{ tier, qty }].
export function chosenLines(event, quantities) {
    return orderedTiers(event?.tiers)
        .map((tier) => ({ tier, qty: Math.floor(Number(quantities?.[tier.id]) || 0) }))
        .filter((line) => line.qty > 0);
}
