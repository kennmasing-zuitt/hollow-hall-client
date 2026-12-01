// Event requests for the pages. Everything goes through the single API client.
import { api } from "../api.js";

// Upcoming events, earliest first.
export async function fetchUpcomingEvents() {
    const { data } = await api.get("/events");
    return data;
}

// The team's Pick of the week, or null when nobody has set one.
export async function fetchPickOfWeek() {
    const { data } = await api.get("/events/pick");
    return data?.event ?? null;
}
