// Mock "server" for the API client. It is an axios adapter, so the request and
// response interceptors in api.js still run: headers, CSRF and 401 handling use
// the same code path as the real API. Turn it off with VITE_USE_MOCKS=false.
//
// TODO(EBS-3): endpoint paths, the CSRF header name and response shapes are
// guesses until the backend exists. Update here and in api.js together.
import { AxiosError } from "axios";
import { mockEvents } from "./events.js";
import { paginate, searchEvents } from "../utils/eventSearch.js";
import { getPhoto } from "./photos.js";
import { mockUsers, toPublicUser } from "./users.js";

const DELAY_MS = import.meta.env.MODE === "test" ? 0 : 200;
const MUTATING = new Set(["post", "put", "patch", "delete"]);

// The "server" memory: one session (cookie) and its CSRF token.
const server = { userId: null, csrf: null };

function randomToken() {
    return globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
}

// Test and dev helpers.
export function resetMockServer() {
    server.userId = null;
    server.csrf = null;
}

// Pretend the session cookie ran out. The next protected call answers 401.
export function expireMockSession() {
    server.userId = null;
    server.csrf = null;
}

// The real API will send the photo with the event; the mock joins it by photoId.
// VIP story steps (EBS-7) get their photo the same way.
const withPhoto = (event) => ({
    ...event,
    photo: getPhoto(event.photoId),
    ...(event.vipStory
        ? { vipStory: event.vipStory.map((step) => ({ ...step, photo: getPhoto(step.photoId) })) }
        : {}),
});

const upcomingEvents = () =>
    mockEvents
        .filter((event) => new Date(event.startsAt).getTime() >= Date.now())
        .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));

const currentUser = () => mockUsers.find((user) => user.id === server.userId) ?? null;

// Each route returns [status, data]. `auth: true` means a session is required.
const routes = [
    {
        method: "get",
        path: /^\/auth\/csrf$/,
        handle: () => {
            server.csrf ??= randomToken();
            return [200, { token: server.csrf }];
        },
    },
    {
        method: "get",
        path: /^\/auth\/me$/,
        auth: true,
        handle: () => [200, { user: toPublicUser(currentUser()) }],
    },
    {
        method: "post",
        path: /^\/auth\/sign-in$/,
        handle: ({ body }) => {
            const email = String(body?.email ?? "")
                .trim()
                .toLowerCase();
            const user = mockUsers.find((u) => u.email === email);
            if (!user || user.password !== body?.password) {
                return [401, { message: "Wrong email or password." }];
            }
            // A new session gets a new CSRF token.
            server.userId = user.id;
            server.csrf = randomToken();
            return [200, { user: toPublicUser(user) }];
        },
    },
    {
        method: "post",
        path: /^\/auth\/sign-out$/,
        handle: () => {
            resetMockServer();
            return [200, { ok: true }];
        },
    },
    // Stand-in for "my bookings": any call that needs a session.
    { method: "get", path: /^\/bookings$/, auth: true, handle: () => [200, []] },
    // Upcoming events, earliest first. Paged /events (12 per page) is the Events list ticket.
    { method: "get", path: /^\/events$/, handle: () => [200, upcomingEvents().map(withPhoto)] },
    // Search, filters and paging for the Events list (12 per page). Must stay before /events/:id.
    // TODO(EBS-5): the path, the query names and the envelope are guesses until the backend exists.
    {
        method: "get",
        path: /^\/events\/search$/,
        handle: ({ query }) => {
            const result = paginate(searchEvents(mockEvents, query, new Date()), query.page);
            const venues = [...new Set(upcomingEvents().map((event) => event.venue))].sort();
            return [200, { ...result, items: result.items.map(withPhoto), venues }];
        },
    },
    // Must stay before /events/:id. { event: null } when nobody is picked.
    {
        method: "get",
        path: /^\/events\/pick$/,
        handle: () => {
            const event = upcomingEvents().find((e) => e.pick && e.status !== "cancelled");
            return [200, { event: event ? withPhoto(event) : null }];
        },
    },
    {
        method: "get",
        path: /^\/events\/([^/]+)$/,
        handle: ({ params }) => {
            const event = mockEvents.find((e) => e.id === decodeURIComponent(params[0]));
            return event ? [200, withPhoto(event)] : [404, { message: "Event not found." }];
        },
    },
];

function parseBody(data) {
    if (typeof data !== "string") return data ?? null;
    try {
        return JSON.parse(data);
    } catch {
        return null;
    }
}

function answer(config, status, data) {
    const response = { data, status, statusText: "", headers: {}, config, request: {} };
    if (!config.validateStatus || config.validateStatus(status)) return response;
    throw new AxiosError(
        `Request failed with status code ${status}`,
        status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
        config,
        response.request,
        response,
    );
}

export async function mockAdapter(config) {
    if (DELAY_MS > 0) await new Promise((resolve) => setTimeout(resolve, DELAY_MS));

    const method = (config.method ?? "get").toLowerCase();
    const path = String(config.url ?? "").split("?")[0];

    for (const route of routes) {
        if (route.method !== method) continue;
        const match = route.path.exec(path);
        if (!match) continue;

        if (route.auth && !currentUser()) {
            return answer(config, 401, { message: "Sign in required." });
        }
        if (MUTATING.has(method)) {
            const sent = config.headers?.get?.("X-CSRF-Token");
            if (!server.csrf || sent !== server.csrf) {
                return answer(config, 403, { message: "Invalid CSRF token." });
            }
        }
        const [status, data] = route.handle({
            body: parseBody(config.data),
            params: match.slice(1),
            query: config.params ?? {},
        });
        return answer(config, status, data);
    }
    return answer(config, 404, { message: "Not found." });
}
