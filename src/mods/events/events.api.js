// Event requests for the pages. Everything goes through the single API client.
// The shapes below are the hollow-hall-server v1.3.0 contract. A failed call throws: the pages
// show their error state, never other data. Event ids are 24-character strings.
import { api } from "../../api.js";
import { withBundledPhotos } from "../../lib/photos.js";

// Upcoming listed events (at most 100), earliest first. Returns an array.
export async function fetchUpcomingEvents() {
    const { data } = await api.get("/events");
    return data.map(withBundledPhotos);
}

// One event with its tiers and details. A draft, an unknown or a malformed id rejects with a
// 404 `{ message }`. An Unlisted event and a past event open by their link.
export async function fetchEvent(id) {
    const { data } = await api.get(`/events/${encodeURIComponent(id)}`);
    return withBundledPhotos(data);
}

// The team's Pick of the week, or null when nobody has set one (`{ event: null }`).
export async function fetchPickOfWeek() {
    const { data } = await api.get("/events/pick");
    return withBundledPhotos(data?.event ?? null);
}

// One page of the Events list. `params` is { q, when, date, venue, price, category, area, sort,
// page }; empty values are fine and the server ignores `area`. `when` is "today" | "week" |
// "month" | "date" | "any"; `price` is a band ("under-1000", "1000-3000", "3000-plus"); `sort`
// is "soonest" | "latest" | "price". A value outside these, or a text over its limit, is a 422
// `{ message, errors }`. Returns { items, page, pageSize, total, totalPages, venues, categories }.
export async function searchEvents(params = {}) {
    const { data } = await api.get("/events/search", { params });
    return { ...data, items: data.items.map(withBundledPhotos) };
}
