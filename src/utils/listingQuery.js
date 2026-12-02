// The Events page keeps its whole state in the URL:
// ?q=&when=&date=&venue=&price=&category=&area=&sort=&page=
// This is the one place that turns the URL into state and back.
import { dayFromIso } from "./events.js";

// No `when` in the URL means "week" (THIS WEEK is on by default). "any" is every date.
export const DEFAULT_WHEN = "week";
export const DEFAULT_AREA = "metro-manila";
export const DEFAULT_SORT = "soonest";

export const WHEN_OPTIONS = [
    { value: "today", label: "Today" },
    { value: "week", label: "This week" },
    { value: "month", label: "This month" },
    { value: "date", label: "Pick a date" },
];

export const PRICE_OPTIONS = [
    { value: "", label: "Any price" },
    { value: "free", label: "Free" },
    { value: "under-1000", label: "Under ₱1,000" },
    { value: "1000-3000", label: "₱1,000 to ₱3,000" },
    { value: "3000-plus", label: "Over ₱3,000" },
];

// TODO(EBS-n): the backend has no areas yet, so Metro Manila is the only one.
export const AREA_OPTIONS = [
    { value: "any", label: "All areas" },
    { value: DEFAULT_AREA, label: "Metro Manila" },
];

export const SORT_OPTIONS = [
    { value: "soonest", label: "Soonest" },
    { value: "latest", label: "Latest" },
    { value: "price", label: "Price low to high" },
];

const WHEN_VALUES = new Set([...WHEN_OPTIONS.map((option) => option.value), "any"]);
const PRICE_VALUES = new Set(PRICE_OPTIONS.map((option) => option.value).filter(Boolean));
const AREA_VALUES = new Set(AREA_OPTIONS.map((option) => option.value));
const SORT_VALUES = new Set(SORT_OPTIONS.map((option) => option.value));
const MAX_TEXT = 100;

const first = (value) => (Array.isArray(value) ? value[0] : value);
const text = (value) =>
    typeof first(value) === "string" ? first(value).trim().slice(0, MAX_TEXT) : "";

// Read route.query. Junk values fall back to defaults.
export function parseListingQuery(query = {}) {
    const when = text(query.when);
    const date = text(query.date);
    const price = text(query.price);
    const area = text(query.area);
    const sort = text(query.sort);
    const page = Number(first(query.page));
    const wanted = WHEN_VALUES.has(when) ? when : DEFAULT_WHEN;
    return {
        q: text(query.q),
        when: wanted,
        date: wanted === "date" && !Number.isNaN(dayFromIso(date)) ? date : "",
        venue: text(query.venue),
        price: PRICE_VALUES.has(price) ? price : "",
        category: text(query.category),
        area: AREA_VALUES.has(area) ? area : DEFAULT_AREA,
        sort: SORT_VALUES.has(sort) ? sort : DEFAULT_SORT,
        page: Number.isInteger(page) && page > 1 ? page : 1,
    };
}

// Build a clean URL query object: defaults, empty values and page 1 are left out.
export function toListingQuery(state = {}) {
    const clean = parseListingQuery(state);
    const query = {};
    if (clean.q) query.q = clean.q;
    if (clean.when !== DEFAULT_WHEN) query.when = clean.when;
    if (clean.date) query.date = clean.date;
    if (clean.venue) query.venue = clean.venue;
    if (clean.price) query.price = clean.price;
    if (clean.category) query.category = clean.category;
    if (clean.area !== DEFAULT_AREA) query.area = clean.area;
    if (clean.sort !== DEFAULT_SORT) query.sort = clean.sort;
    if (clean.page > 1) query.page = String(clean.page);
    return query;
}

// What the page asks the API for: like the URL query, but `when` is always spelled out.
export function toSearchParams(state = {}) {
    const clean = parseListingQuery(state);
    return { when: clean.when, ...toListingQuery(clean) };
}

// How many filters are on (search text, sort and page do not count). THIS WEEK and
// the area are on by default.
export function activeFilterCount(state) {
    return (
        (state.when && state.when !== "any" ? 1 : 0) +
        (state.area && state.area !== "any" ? 1 : 0) +
        (state.venue ? 1 : 0) +
        (state.price ? 1 : 0) +
        (state.category ? 1 : 0)
    );
}
