// Pure helpers for the organiser Bookings page (EBS-15): filters, the list address and labels.
// The mock "server" uses bookingDateRange today; the real API will do the same work later.
// All days are Manila days (PHT, UTC+8, no daylight saving).
import { manilaDay } from "../mods/events/lib/events.js";

// Figma (EBS-46) lists Message and Enquiry next to the booking statuses: they are things that
// need a reply, shown in the same list. Order is the order of the Status chip menu.
export const STATUS_FILTERS = [
    { key: "", label: "All" },
    { key: "message", label: "Message" },
    { key: "confirmed", label: "Confirmed" },
    { key: "enquiry", label: "Enquiry" },
    { key: "pending", label: "Pending" },
    { key: "failed", label: "Failed" },
    { key: "cancelled", label: "Cancelled" },
];

// "Last 7 days" is the page default (Figma shows it active). "all" means any time.
export const DEFAULT_DATE = "7d";
export const DATE_FILTERS = [
    { key: "all", label: "Any time" },
    { key: "today", label: "Today" },
    { key: "7d", label: "Last 7 days" },
    { key: "30d", label: "Last 30 days" },
];

const STATUS_KEYS = new Set(STATUS_FILTERS.map((item) => item.key).filter(Boolean));
const DATE_KEYS = new Set(DATE_FILTERS.map((item) => item.key));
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
// A list address without `date` means the last 7 days.
export function parseBookingsQuery(query = {}) {
    const date = text(query.date, 10);
    const status = text(query.status, 10);
    const page = Number(first(query.page));
    return {
        q: text(query.q, 100),
        event: text(query.event, 50),
        date: DATE_KEYS.has(date) ? date : DEFAULT_DATE,
        status: STATUS_KEYS.has(status) ? status : "",
        page: Number.isInteger(page) && page > 1 ? page : 1,
    };
}

export function toBookingsQuery(state = {}) {
    const clean = parseBookingsQuery(state);
    const query = {};
    if (clean.q) query.q = clean.q;
    if (clean.event) query.event = clean.event;
    if (clean.date !== DEFAULT_DATE) query.date = clean.date;
    if (clean.status) query.status = clean.status;
    if (clean.page > 1) query.page = String(clean.page);
    return query;
}

// What the list asks the API for: the address, plus the date always spelled out, so the server
// never has to know the page default. There is no page: the list shows the first page only.
export function toBookingsParams(state = {}) {
    const clean = parseBookingsQuery({ ...state, page: 1 });
    return { ...toBookingsQuery(clean), date: clean.date };
}

// "APR 1 · 21:04" in Manila time (Figma 80-2463).
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
export function bookedLabel(iso) {
    const time = Date.parse(iso ?? "");
    if (Number.isNaN(time)) return "";
    const pht = new Date(time + PHT_OFFSET_MS);
    const clock = pht.toISOString().slice(11, 16);
    return `${MONTHS[pht.getUTCMonth()]} ${pht.getUTCDate()} · ${clock}`;
}

// "7 OF 2,418 · NEWEST FIRST". `all` is every booking ever made, not only the ones matching.
export function countLabel(shown, all) {
    return `${shown.toLocaleString("en-US")} OF ${all.toLocaleString("en-US")} · NEWEST FIRST`;
}

// "NEEDS A REPLY: 1 MESSAGE · 1 SKYBOX ENQUIRY". Empty when nothing waits for a reply.
export function needsReplyNote({ message = 0, enquiry = 0 } = {}) {
    const parts = [];
    if (message > 0) parts.push(`${message} ${message === 1 ? "MESSAGE" : "MESSAGES"}`);
    if (enquiry > 0) parts.push(`${enquiry} SKYBOX ${enquiry === 1 ? "ENQUIRY" : "ENQUIRIES"}`);
    return parts.length ? `NEEDS A REPLY: ${parts.join(" · ")}` : "";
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
