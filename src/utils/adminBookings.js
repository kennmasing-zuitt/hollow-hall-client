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

// ---- CSV export (EBS-21) -----------------------------------------------------------------

// The only columns an export may have. Buyers' passwords, tokens, user ids and payment details
// are never read: toBookingsCsv takes these fields one by one (an allow-list, not a copy).
export const CSV_COLUMNS = [
    "Booking",
    "Buyer name",
    "Buyer email",
    "Event",
    "Event date (PHT)",
    "Tier",
    "Quantity",
    "Total (PHP)",
    "Status",
    "Booked at (PHT)",
];

// "2026-12-02 14:05" in Manila time, or "" when there is no valid date.
function phtStamp(iso) {
    const time = Date.parse(iso ?? "");
    if (Number.isNaN(time)) return "";
    return new Date(time + PHT_OFFSET_MS).toISOString().slice(0, 16).replace("T", " ");
}

// One CSV cell (RFC 4180). A cell that starts with = + - @ (or a tab or return) would run as a
// formula in a spreadsheet, so it gets a ' in front. Quotes are needed for , " and line breaks.
function cell(value) {
    let text = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// Plain peso number: 2500 -> "2500", 2500.5 -> "2500.50".
const pesos = (amount) => {
    const number = Number(amount);
    if (!Number.isFinite(number)) return "";
    return Number.isInteger(number) ? String(number) : number.toFixed(2);
};

// The bookings as CSV text: a header row, then one row per booking, lines ended by CRLF.
export function toBookingsCsv(bookings = []) {
    const rows = bookings.map((booking) => [
        booking.ref,
        booking.name,
        booking.email,
        booking.event?.title,
        phtStamp(booking.event?.startsAt),
        booking.tier?.name,
        booking.qty,
        pesos(booking.total),
        statusLabel(booking.status) || booking.status,
        phtStamp(booking.createdAt),
    ]);
    return [CSV_COLUMNS, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

// "hollow-hall-bookings-2026-12-02.csv" (the Manila day).
export function bookingsCsvFilename(now = new Date()) {
    return `hollow-hall-bookings-${phtStamp(now.toISOString()).slice(0, 10)}.csv`;
}
