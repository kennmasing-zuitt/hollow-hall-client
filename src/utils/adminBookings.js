// Pure helpers for the organiser Bookings page (EBS-15): filters, the list address and labels.
// The mock "server" uses bookingDateRange today; the real API will do the same work later.
// All days are Manila days (PHT, UTC+8, no daylight saving).
import { manilaDay } from "./events.js";

export const STATUS_FILTERS = [
    { key: "", label: "All" },
    { key: "confirmed", label: "Confirmed" },
    { key: "pending", label: "Pending" },
    { key: "failed", label: "Failed" },
    { key: "cancelled", label: "Cancelled" },
];

export const DATE_FILTERS = [
    { key: "", label: "Any time" },
    { key: "today", label: "Today" },
    { key: "7d", label: "Last 7 days" },
    { key: "30d", label: "Last 30 days" },
];

const STATUS_KEYS = new Set(STATUS_FILTERS.map((item) => item.key).filter(Boolean));
const DATE_KEYS = new Set(DATE_FILTERS.map((item) => item.key).filter(Boolean));
const DAY_MS = 24 * 60 * 60 * 1000;
const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;
// "Last 7 days" and "Last 30 days" count today as one of the days.
const DAYS_BACK = { today: 1, "7d": 7, "30d": 30 };

export function statusLabel(status) {
    return STATUS_FILTERS.find((item) => item.key === status)?.label ?? "";
}

// "2 × VIP", "1 × GA". Other tiers keep their own name.
export function ticketsLabel(qty, tier) {
    const name = tier?.vip ? "VIP" : tier?.name === "General admission" ? "GA" : (tier?.name ?? "");
    return `${qty} × ${name}`.trim();
}

// The time range a date filter means, as { from, to } in milliseconds: `from` is included and
// `to` is not. It runs from midnight (PHT) of the first day to the end of today. null for
// "any time" or a key that does not exist.
export function bookingDateRange(key, now = new Date()) {
    const days = DAYS_BACK[key];
    if (!days) return null;
    const today = manilaDay(now);
    if (Number.isNaN(today)) return null;
    const midnight = (day) => day * DAY_MS - PHT_OFFSET_MS;
    return { from: midnight(today - (days - 1)), to: midnight(today + 1) };
}

const first = (value) => (Array.isArray(value) ? value[0] : value);
const text = (value, max) => {
    const item = first(value);
    return typeof item === "string" ? item.trim().slice(0, max) : "";
};

// ?q=&event=&date=&status=&page= for the Bookings list. Junk values fall back to defaults.
export function parseBookingsQuery(query = {}) {
    const date = text(query.date, 10);
    const status = text(query.status, 10);
    const page = Number(first(query.page));
    return {
        q: text(query.q, 100),
        event: text(query.event, 50),
        date: DATE_KEYS.has(date) ? date : "",
        status: STATUS_KEYS.has(status) ? status : "",
        page: Number.isInteger(page) && page > 1 ? page : 1,
    };
}

export function toBookingsQuery(state = {}) {
    const clean = parseBookingsQuery(state);
    const query = {};
    if (clean.q) query.q = clean.q;
    if (clean.event) query.event = clean.event;
    if (clean.date) query.date = clean.date;
    if (clean.status) query.status = clean.status;
    if (clean.page > 1) query.page = String(clean.page);
    return query;
}
