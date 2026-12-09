// Pure helpers for the organiser Bookings page (EBS-15): filters, the list address and labels.
// The mock "server" uses bookingDateRange; the real server (v1.3.0) does the same work.
// All days are Manila days (PHT, UTC+8, no daylight saving).
import { manilaDay } from "../../events/lib/events.js";
import { formatPrice } from "../../../lib/format.js";

// The statuses the server filters by (pending | confirmed | failed | cancelled). Message and
// Enquiry are not booking statuses: enquiries live on the Enquiries pages. Order is the order of
// the Status chip menu.
export const STATUS_FILTERS = [
    { key: "", label: "All" },
    { key: "confirmed", label: "Confirmed" },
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

// "GA" for General admission, "VIP" for a VIP tier; other tiers keep their own name.
const shortTier = (name, vip) => (vip ? "VIP" : name === "General admission" ? "GA" : (name ?? ""));

// The list summary: one part per order line, "2× GA, 1× VIP". A booking without `items` falls
// back to its first tier and the total quantity.
// TODO(EBS-98): Kenneth confirms the spelling "2× GA" (card text) over "2 × GA" (Figma sample).
export function ticketsLabel(booking) {
    const lines = Array.isArray(booking?.items) ? booking.items : [];
    if (!lines.length) {
        return `${booking?.qty ?? 0}× ${shortTier(booking?.tier?.name, booking?.tier?.vip)}`.trim();
    }
    return lines
        .map((line) => `${line.qty}× ${shortTier(line.name, line.type === "vip")}`.trim())
        .join(", ");
}

// The details: one line per order line, "2 × General admission · ₱2,500 each · ₱5,000". A booking
// without `items` gets one line from its first tier.
export function ticketLines(booking) {
    const lines = Array.isArray(booking?.items) ? booking.items : [];
    if (!lines.length) return [`${booking?.qty ?? 0} × ${booking?.tier?.name ?? ""}`.trim()];
    return lines.map(
        (line) =>
            `${line.qty} × ${line.name} · ${formatPrice(line.unitPrice)} each · ${formatPrice(line.lineTotal)}`,
    );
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

// ?event=&date=&status=&page= for the Bookings list. Junk values fall back to defaults.
// A list address without `date` means the last 7 days.
export function parseBookingsQuery(query = {}) {
    const date = text(query.date, 10);
    const status = text(query.status, 10);
    const page = Number(first(query.page));
    return {
        event: text(query.event, 50),
        date: DATE_KEYS.has(date) ? date : DEFAULT_DATE,
        status: STATUS_KEYS.has(status) ? status : "",
        page: Number.isInteger(page) && page > 1 ? page : 1,
    };
}

export function toBookingsQuery(state = {}) {
    const clean = parseBookingsQuery(state);
    const query = {};
    if (clean.event) query.event = clean.event;
    if (clean.date !== DEFAULT_DATE) query.date = clean.date;
    if (clean.status) query.status = clean.status;
    if (clean.page > 1) query.page = String(clean.page);
    return query;
}

// What the list asks the API for: the address, plus the date always spelled out, so the server
// never has to know the page default.
export function toBookingsParams(state = {}) {
    const clean = parseBookingsQuery(state);
    return { ...toBookingsQuery(clean), date: clean.date };
}

// What the export asks the API for: the active filters only. The export is every match, not a page.
export function toExportParams(state = {}) {
    return toBookingsParams({ ...state, page: 1 });
}

// The sentence of a refused request (422): the server's own text for the first field that is
// wrong ("Choose a valid status."), else its `message`. "" when the server did not send one.
// The export asks for responseType "text", so axios leaves an error body as a JSON string: read it too.
export function refusalText(error) {
    let data = error?.response?.data;
    if (typeof data === "string") {
        try {
            data = JSON.parse(data);
        } catch {
            return "";
        }
    }
    const field = Object.values(data?.errors ?? {}).find((item) => typeof item === "string");
    if (field) return field;
    return typeof data?.message === "string" ? data.message : "";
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

// "7 OF 2,418 · NEWEST FIRST". `total` is every booking that matches the filters, `all` is every
// booking ever made.
export function countLabel(total, all) {
    return `${total.toLocaleString("en-US")} OF ${all.toLocaleString("en-US")} · NEWEST FIRST`;
}

// ---- CSV export (EBS-21) -----------------------------------------------------------------

// The columns of the server's export (hollow-hall-server v1.3.0, bookingsCsv.ts), in its order.
// Real mode downloads the server's file; this builds the same file for the mock. Buyers' passwords,
// tokens, user ids and payment details are never read: toBookingsCsv takes these fields one by
// one (an allow-list, not a copy).
export const CSV_COLUMNS = [
    "Booking",
    "Buyer name",
    "Buyer email",
    "Event",
    "Event date (PHT)",
    "Tier",
    "Qty",
    "Unit price (PHP)",
    "Line total (PHP)",
    "Booking total (PHP)",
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

// The bookings as CSV text: a header row, then one row per order line, lines ended by CRLF. The
// booking total is on the first line of each booking only.
export function toBookingsCsv(bookings = []) {
    const rows = bookings.flatMap((booking) => {
        const lines = booking.items?.length
            ? booking.items
            : [
                  {
                      name: booking.tier?.name,
                      qty: booking.qty,
                      unitPrice: booking.qty ? Number(booking.total) / booking.qty : booking.total,
                      lineTotal: booking.total,
                  },
              ];
        return lines.map((line, index) => [
            booking.ref,
            booking.name,
            booking.email,
            booking.event?.title,
            phtStamp(booking.event?.startsAt),
            line.name,
            line.qty,
            pesos(line.unitPrice),
            pesos(line.lineTotal),
            index === 0 ? pesos(booking.total) : "",
            statusLabel(booking.status) || booking.status,
            phtStamp(booking.createdAt),
        ]);
    });
    return [CSV_COLUMNS, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

// "hollow-hall-bookings-2026-12-02.csv" (the Manila day).
export function bookingsCsvFilename(now = new Date()) {
    return `hollow-hall-bookings-${phtStamp(now.toISOString()).slice(0, 10)}.csv`;
}
