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

// { month: "APR", day: "09", weekday: "SAT" } in Manila time; empty strings for a bad date.
export function dateBadge(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return { month: "", day: "", weekday: "" };
    const parts = {};
    for (const { type, value: text } of badgeFormatter.formatToParts(date)) parts[type] = text;
    return {
        month: parts.month.toUpperCase(),
        day: parts.day.padStart(2, "0"),
        weekday: parts.weekday.toUpperCase(),
    };
}

// The tab named in the address, or "upcoming" when it is missing or not one of the three.
export function normalizeTab(value) {
    const tab = Array.isArray(value) ? value[0] : value;
    return TABS.includes(tab) ? tab : "upcoming";
}

const SMALL_WORDS = new Set(["a", "an", "and", "at", "for", "in", "of", "on", "or", "the", "to"]);

// The first act, then the event title: "SB19 · WAKAS AT SIMULA". The title is left alone when it
// already starts with the act. Capitals are the caller's job (the ticket card sets them in CSS).
export function bookingHeadline(event) {
    const title = String(event?.title ?? "");
    const lead = event?.acts?.[0];
    if (!lead || title.toLowerCase().startsWith(lead.toLowerCase())) return title;
    return `${lead} · ${title}`;
}

// The same in mixed case for the list: "SB19 · Wakas at Simula". A title that is all capitals
// ("WAKAS AT SIMULA") is set in title-style capitals, with the small words left low.
// TODO(EBS-42): the API should send the display title, so no guessing is needed here.
export function bookingTitle(event) {
    const title = String(event?.title ?? "");
    const mixed =
        title === title.toUpperCase() && title.includes(" ")
            ? title
                  .split(" ")
                  .map((word, i) => {
                      if (/\d/.test(word)) return word; // "SB19" stays as it is
                      const low = word.toLowerCase();
                      if (i > 0 && SMALL_WORDS.has(low)) return low;
                      return low.charAt(0).toUpperCase() + low.slice(1);
                  })
                  .join(" ")
            : title;
    return bookingHeadline({ ...event, title: mixed });
}
