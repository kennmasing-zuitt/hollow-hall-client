// Event requests for the pages. Everything goes through the single API client.
import { api } from "../../api.js";

// Upcoming events, earliest first.
export async function fetchUpcomingEvents() {
    const { data } = await api.get("/events");
    return data;
}

// One event with its tiers and details. A missing event rejects with a 404 response.
// TODO(EBS-6): the detail fields (description, faq, goodToKnow, remaining, salesEndAt,
// onRequest) are guesses until the backend exists.
// TODO(EBS-16): so are the tier fields type ("ga" | "vip"), sortOrder and salesStartAt.
export async function fetchEvent(id) {
    const { data } = await api.get(`/events/${encodeURIComponent(id)}`);
    return data;
}

// The team's Pick of the week, or null when nobody has set one.
export async function fetchPickOfWeek() {
    const { data } = await api.get("/events/pick");
    return data?.event ?? null;
}

// One page of the Events list. `params` is { q, when, date, venue, price, category, area, sort,
// page }; empty values are fine. `when` is "today" | "week" | "month" | "date" | "any";
// `price` is a band ("free", "under-1000", "1000-3000", "3000-plus"); `sort` is "soonest" |
// "latest" | "price". Returns { items, page, pageSize, total, totalPages, venues, categories }.
// TODO(EBS-5): the endpoint and the response shape are guesses until the backend exists.
export async function searchEvents(params = {}) {
    const { data } = await api.get("/events/search", { params });
    return data;
}
