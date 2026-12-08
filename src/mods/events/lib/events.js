// Pure helpers for event data. Days are Manila (PHT) days, like every date on the site.
import { formatPrice } from "../../../lib/format.js";

const TIME_ZONE = "Asia/Manila";
const DAY_MS = 24 * 60 * 60 * 1000;

// "This week" is the next 7 days after today; "later" runs to 30 days from today.
export const WEEK_DAYS = 7;
export const LATER_DAYS = 30;

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

// Whole days since 1970-01-01 for the Manila calendar day of `value`. NaN if invalid.
export function manilaDay(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return NaN;
    const parts = {};
    for (const { type, value: text } of dayFormatter.formatToParts(date)) parts[type] = text;
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / DAY_MS;
}

// Manila day number for a "YYYY-MM-DD" string. NaN if it is not a real date.
export function dayFromIso(text) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text ?? ""));
    if (!match) return NaN;
    const [year, month, day] = match.slice(1).map(Number);
    const ms = Date.UTC(year, month - 1, day);
    const check = new Date(ms);
    if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return NaN;
    return ms / DAY_MS;
}

const startTime = (event) => new Date(event.startsAt).getTime();

// Upcoming events (not started yet), earliest first. Does not change the input.
function upcoming(events, now) {
    const from = new Date(now).getTime();
    return events
        .filter((event) => startTime(event) >= from)
        .sort((a, b) => startTime(a) - startTime(b));
}

// The lowest ticket price, or null when the event has no tiers.
export function lowestPrice(event) {
    const prices = (event.tiers ?? []).map((tier) => tier.price).filter(Number.isFinite);
    return prices.length ? Math.min(...prices) : null;
}

export function isSoldOut(event) {
    if (event.soldOut) return true;
    const tiers = event.tiers ?? [];
    return tiers.length > 0 && tiers.every((tier) => tier.soldOut);
}

export function isCancelled(event) {
    return event.status === "cancelled";
}

// A tier with this many tickets left or fewer counts as "few left".
// TODO(EBS-27): the threshold (50) is a guess until the API sends a few-left flag.
export const FEW_LEFT_THRESHOLD = 50;

// True when an open event is nearly gone: the few-left flag, or the cheapest open tier is at or
// under the threshold. False for cancelled, sold out, or an event with no open priced tier.
export function isFewLeft(event) {
    if (isCancelled(event) || isSoldOut(event)) return false;
    const cheapest = cheapestOpenTier(event);
    if (!cheapest) return false;
    return Boolean(event.fewLeft) || (cheapest.remaining ?? Infinity) <= FEW_LEFT_THRESHOLD;
}

function cheapestOpenTier(event) {
    const open = (event.tiers ?? []).filter((tier) => !tier.soldOut && Number.isFinite(tier.price));
    return open.length ? open.reduce((a, b) => (b.price < a.price ? b : a)) : null;
}

// The one chip on an event card image: { kind, label } or null when there is nothing to say.
// Priority: cancelled, sold out, few left, price.
export function cardChip(event) {
    if (isCancelled(event)) return { kind: "cancelled", label: "CANCELLED" };
    if (isSoldOut(event)) return { kind: "soldOut", label: "SOLD OUT · WAITLIST" };
    const cheapest = cheapestOpenTier(event);
    if (!cheapest) return null;
    if (isFewLeft(event)) {
        return { kind: "fewLeft", label: `FEW LEFT · ${formatPrice(cheapest.price)}` };
    }
    const price = lowestPrice(event);
    if (price === 0) return { kind: "price", label: "FREE" };
    return { kind: "price", label: `FROM ${formatPrice(price)}` };
}

// The hero: the team's featured event when one is open, otherwise the first upcoming
// event that is not cancelled. A sold-out event is only used when nothing else is left.
// Null when there is none.
// TODO(EBS-29): `featured` is a guess until the API says which event is the Home hero.
export function pickHero(events, now = new Date()) {
    const open = upcoming(events, now).filter((event) => !isCancelled(event));
    const bookable = open.filter((event) => !isSoldOut(event));
    return bookable.find((event) => event.featured) ?? bookable[0] ?? open[0] ?? null;
}

// Split upcoming events by Manila day: today, the next 7 days, then up to 30 days out.
export function groupByWhen(events, now = new Date()) {
    const today = manilaDay(now);
    const groups = { tonight: [], thisWeek: [], laterThisMonth: [] };
    for (const event of upcoming(events, now)) {
        const days = manilaDay(event.startsAt) - today;
        if (days === 0) groups.tonight.push(event);
        else if (days <= WEEK_DAYS) groups.thisWeek.push(event);
        else if (days <= LATER_DAYS) groups.laterThisMonth.push(event);
    }
    return groups;
}
