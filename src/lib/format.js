// Shared date, time and price formatting. All times are shown in Manila time (PHT).
import { manilaDay } from "../mods/events/lib/events.js";

const TIME_ZONE = "Asia/Manila";

const dateTimeFormatter = new Intl.DateTimeFormat("en-PH", {
    timeZone: TIME_ZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
});

function getParts(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const parts = {};
    for (const { type, value: text } of dateTimeFormatter.formatToParts(date)) {
        parts[type] = text;
    }
    return {
        date: `${parts.weekday}, ${parts.month} ${parts.day}`.toUpperCase(),
        mixed: `${parts.weekday}, ${parts.month} ${parts.day}`,
        mixedYear: `${parts.weekday}, ${parts.month} ${parts.day}, ${parts.year}`,
        short: `${parts.month} ${parts.day}`.toUpperCase(),
        monthDayMixed: `${parts.month} ${parts.day}`,
        monthDay: `${parts.month} ${parts.day.padStart(2, "0")}`.toUpperCase(),
        dotted: `${parts.weekday}. ${parts.month}. ${parts.day}`.toUpperCase(),
        time: `${parts.hour}:${parts.minute}`,
    };
}

// "SAT, APR 18"
export function formatDate(value) {
    return getParts(value)?.date ?? "";
}

// "Sat, Apr 18" (mixed case, for lines that are not set in capitals)
export function formatDateMixed(value) {
    return getParts(value)?.mixed ?? "";
}

// "Sat, Apr 18, 2026" (mixed case, with the year: the checkout date row and strip)
export function formatDateYear(value) {
    return getParts(value)?.mixedYear ?? "";
}

// "SAT. APR. 18" (the event page sub-bar)
export function formatSubBarDate(value) {
    return getParts(value)?.dotted ?? "";
}

// "15:00 PHT"
export function formatTime(value) {
    const parts = getParts(value);
    return parts ? `${parts.time} PHT` : "";
}

// "APR 18" (no weekday)
export function formatShortDate(value) {
    return getParts(value)?.short ?? "";
}

// "Apr 1" (mixed case, no weekday, no zero: the paid date on the booking details page)
export function formatPaidDate(value) {
    return getParts(value)?.monthDayMixed ?? "";
}

// "APR 17", "MAR 02" (no weekday, two-digit day)
export function formatMonthDay(value) {
    return getParts(value)?.monthDay ?? "";
}

// "15:00" (no zone)
export function formatClock(value) {
    return getParts(value)?.time ?? "";
}

// "SAT, APR 18 · 15:00 PHT", or "SAT, APR 18" with { withTime: false }
export function formatDateTime(value, { withTime = true } = {}) {
    const parts = getParts(value);
    if (!parts) return "";
    return withTime ? `${parts.date} · ${parts.time} PHT` : parts.date;
}

// "TODAY · 21:00 PHT", "TOMORROW · 20:00 PHT", otherwise the same as formatDateTime.
// Today and tomorrow are Manila days.
export function formatRelativeDateTime(value, now = new Date()) {
    const parts = getParts(value);
    if (!parts) return "";
    const days = manilaDay(value) - manilaDay(now);
    if (days === 0) return `TODAY · ${parts.time} PHT`;
    if (days === 1) return `TOMORROW · ${parts.time} PHT`;
    return `${parts.date} · ${parts.time} PHT`;
}

const wholeFormatter = new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
});

const centavoFormatter = new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

// 12500 -> "₱12,500"; 1250.5 -> "₱1,250.50"
export function formatPrice(amount) {
    const number = Number(amount);
    if (!Number.isFinite(number)) return "";
    return Number.isInteger(number)
        ? wholeFormatter.format(number)
        : centavoFormatter.format(number);
}
