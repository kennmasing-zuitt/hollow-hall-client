// The Events page keeps its whole state in the URL: ?q=&when=&date=&venue=&page=
// This is the one place that turns the URL into state and back.
import { dayFromIso } from "./events.js";

export const WHEN_OPTIONS = [
    { value: "today", label: "Today" },
    { value: "week", label: "This week" },
    { value: "month", label: "This month" },
    { value: "date", label: "Pick a date" },
];

const WHEN_VALUES = new Set(WHEN_OPTIONS.map((option) => option.value));
const MAX_TEXT = 100;

const first = (value) => (Array.isArray(value) ? value[0] : value);
const text = (value) =>
    typeof first(value) === "string" ? first(value).trim().slice(0, MAX_TEXT) : "";

// Read route.query. Junk values fall back to defaults.
export function parseListingQuery(query = {}) {
    const when = text(query.when);
    const date = text(query.date);
    const page = Number(first(query.page));
    return {
        q: text(query.q),
        when: WHEN_VALUES.has(when) ? when : "",
        date: when === "date" && !Number.isNaN(dayFromIso(date)) ? date : "",
        venue: text(query.venue),
        page: Number.isInteger(page) && page > 1 ? page : 1,
    };
}

// Build a clean query object: empty values and page 1 are left out.
export function toListingQuery(state = {}) {
    const clean = parseListingQuery(state);
    const query = {};
    if (clean.q) query.q = clean.q;
    if (clean.when) query.when = clean.when;
    if (clean.date) query.date = clean.date;
    if (clean.venue) query.venue = clean.venue;
    if (clean.page > 1) query.page = String(clean.page);
    return query;
}

// How many filters are on (search text and page do not count).
export function activeFilterCount(state) {
    return (state.when ? 1 : 0) + (state.venue ? 1 : 0);
}
