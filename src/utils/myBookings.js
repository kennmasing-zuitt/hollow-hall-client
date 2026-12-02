// Pure helpers for the My bookings page. Dates are read in Manila time (PHT), like the rest
// of the app, so a show tonight is still "upcoming" until the Manila day is over.
const TIME_ZONE = "Asia/Manila";

export const TABS = ["upcoming", "past", "cancelled"];

// "2026-04-18" for the Manila day of a moment.
const dayFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});
const badgeFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    month: "short",
    day: "numeric",
    weekday: "short",
});

const manilaDay = (value) => dayFormatter.format(new Date(value));
const startOf = (booking) => new Date(booking.event.startsAt).getTime();

// { upcoming, past, cancelled }. Cancelled is decided by status alone. Upcoming is soonest
// first, past is newest first.
export function groupBookings(bookings, now = new Date()) {
    const today = manilaDay(now);
    const groups = { upcoming: [], past: [], cancelled: [] };
    for (const booking of bookings ?? []) {
        if (booking.status === "cancelled") groups.cancelled.push(booking);
        else if (manilaDay(booking.event.startsAt) >= today) groups.upcoming.push(booking);
        else groups.past.push(booking);
    }
    groups.upcoming.sort((a, b) => startOf(a) - startOf(b));
    groups.past.sort((a, b) => startOf(b) - startOf(a));
    groups.cancelled.sort((a, b) => startOf(b) - startOf(a));
    return groups;
}

// { month: "APR", day: "18", weekday: "SAT" } in Manila time; empty strings for a bad date.
export function dateBadge(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return { month: "", day: "", weekday: "" };
    const parts = {};
    for (const { type, value: text } of badgeFormatter.formatToParts(date)) parts[type] = text;
    return {
        month: parts.month.toUpperCase(),
        day: parts.day,
        weekday: parts.weekday.toUpperCase(),
    };
}

// The tab named in the address, or "upcoming" when it is missing or not one of the three.
export function normalizeTab(value) {
    const tab = Array.isArray(value) ? value[0] : value;
    return TABS.includes(tab) ? tab : "upcoming";
}
