// Pure helpers for the Events list. The mock "server" uses them today; the real
// API will do the same work later. Days are Manila (PHT) days.
import { dayFromIso, isCancelled, LATER_DAYS, manilaDay, WEEK_DAYS } from "./events.js";

export const PAGE_SIZE = 12;

// Lower case, no accents, single spaces: "Parañaque" matches "paranaque".
export function normalize(text) {
    return String(text ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

// True when the title or any act name contains the search text.
export function matchesQuery(event, q) {
    const needle = normalize(q);
    if (!needle) return true;
    return [event.title, ...(event.acts ?? [])].some((name) => normalize(name).includes(needle));
}

// when: "" (any day) | "today" | "week" (today + next 7 days) | "month" (today + 30 days)
// | "date" (the Manila day in `date`, "YYYY-MM-DD"). Dates in the past never match.
export function inWhen(event, when, date, now = new Date()) {
    if (!when) return true;
    const days = manilaDay(event.startsAt) - manilaDay(now);
    if (Number.isNaN(days)) return false;
    if (when === "today") return days === 0;
    if (when === "week") return days >= 0 && days <= WEEK_DAYS;
    if (when === "month") return days >= 0 && days <= LATER_DAYS;
    if (when === "date") {
        // No date chosen yet: do not filter.
        if (!date) return true;
        return manilaDay(event.startsAt) === dayFromIso(date);
    }
    return true;
}

const startTime = (event) => new Date(event.startsAt).getTime();

// Upcoming events that match every filter. Order: the pick first (when it matches),
// then soonest first, cancelled events last.
export function searchEvents(events, params = {}, now = new Date()) {
    const { q = "", when = "", date = "", venue = "" } = params;
    const from = new Date(now).getTime();
    const found = events.filter(
        (event) =>
            startTime(event) >= from &&
            matchesQuery(event, q) &&
            inWhen(event, when, date, now) &&
            (!venue || event.venue === venue),
    );
    const rank = (event) => (isCancelled(event) ? 2 : event.pick ? 0 : 1);
    return found.sort((a, b) => rank(a) - rank(b) || startTime(a) - startTime(b));
}

// One page of a list. The page is kept inside 1..totalPages.
export function paginate(list, page = 1, pageSize = PAGE_SIZE) {
    const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
    const current = Math.min(Math.max(1, Math.floor(Number(page)) || 1), totalPages);
    return {
        items: list.slice((current - 1) * pageSize, current * pageSize),
        page: current,
        pageSize,
        total: list.length,
        totalPages,
    };
}
