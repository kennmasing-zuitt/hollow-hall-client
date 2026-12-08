import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Real-API transport (VITE_USE_MOCKS=false) against a test double of the server's HTTP layer
// (hollow-hall-server v1.3.0, GET /events, /events/search, /events/pick, /events/:id). The mock
// adapter is replaced by one that counts and throws: every test ends by asserting it was never
// asked to handle a request.
const mocks = vi.hoisted(() => ({ calls: 0 }));
vi.mock("../src/mocks/adapter.js", () => ({
    mockAdapter: () => {
        mocks.calls += 1;
        throw new Error("The mock adapter handled a request in real-API mode.");
    },
    expireMockSession: () => {
        mocks.calls += 1;
    },
}));

const DAY = 24 * 60 * 60 * 1000;
const iso = (days, hour = 12) => {
    const day = new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
    return `${day}T${String(hour).padStart(2, "0")}:00:00.000Z`;
};
const hex = (n) => `65f0000000000000000000${String(n).padStart(2, "0")}`;

const gaTier = (price, extra = {}) => ({
    id: "t-ga",
    name: "General admission",
    type: "ga",
    vip: false,
    onRequest: false,
    price,
    remaining: 400,
    soldOut: false,
    sortOrder: 0,
    benefits: [],
    inclusions: ["Entry to the event"],
    summary: [],
    includesAdmission: true,
    waitlist: false,
    ...extra,
});
const skyTier = {
    id: "t-sky",
    name: "Skybox",
    type: "vip",
    vip: true,
    onRequest: true,
    price: null,
    remaining: null,
    soldOut: false,
    sortOrder: 1,
    benefits: [],
    inclusions: [],
    summary: [],
    includesAdmission: true,
    waitlist: false,
};

// A public event as the server sends it: no `fewLeft`, no `goodToKnow`, no photo object.
function serverEvent(n, over = {}) {
    return {
        id: hex(n),
        title: `Server Event ${n}`,
        acts: [],
        startsAt: iso(2 + n),
        doorsAt: iso(2 + n, 10),
        organiser: "Hollow Hall Live",
        organiserName: "Hollow Hall Live Inc.",
        venue: "Main Hall, Quezon City",
        venueName: "Main Hall",
        venueAddress: "1 Sample St",
        venueDetail: "Cubao, Quezon City · near the MRT",
        city: "Quezon City",
        category: "OPM",
        admission: "Standing",
        status: "scheduled",
        pick: false,
        featured: false,
        ageLimit: "All ages",
        lineup: undefined,
        faq: [],
        photoId: "ph-1",
        soldOut: false,
        tiers: [gaTier(1500)],
        ...over,
    };
}

const PICK = serverEvent(1, { title: "Wakas at Simula", pick: true, tiers: [gaTier(2500)] });
const FEATURED = serverEvent(2, { title: "The Featured Night", featured: true });
const LISTED = [PICK, FEATURED, ...[3, 4, 5].map((n) => serverEvent(n))];
const UNLISTED = serverEvent(20, { title: "Unlisted Preview" });
const CANCELLED = serverEvent(22, { title: "Called Off", status: "cancelled" });
const PAST = serverEvent(23, { title: "Last Year", status: "past", startsAt: iso(-30) });
const SOLD_OUT = serverEvent(24, {
    title: "Gone Already",
    soldOut: true,
    tiers: [gaTier(1500, { remaining: 0, soldOut: true })],
});
const FEW = serverEvent(25, {
    title: "Nearly Gone",
    tiers: [gaTier(900, { remaining: 12 }), skyTier],
});
const BY_LINK = [UNLISTED, CANCELLED, PAST, SOLD_OUT, FEW];

const NOT_FOUND = [404, { message: "Event not found." }];

function answer(config, status, data) {
    const response = { data, status, statusText: "", headers: {}, config, request: {} };
    if (status < 400) return response;
    throw new AxiosError(
        `Request failed with status code ${status}`,
        status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
        config,
        {},
        response,
    );
}

// The server's validation of /events/search, written out (not shared with the client code).
function searchProblem(params = {}) {
    const has = (key) => params[key] !== undefined && params[key] !== "";
    if (has("when") && !["any", "today", "week", "month", "date"].includes(params.when)) {
        return { when: "Choose a valid time filter." };
    }
    if (has("date") && !/^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
        return { date: "Enter a real date as YYYY-MM-DD." };
    }
    if (has("price") && !["free", "under-1000", "1000-3000", "3000-plus"].includes(params.price)) {
        return { price: "Choose a valid price." };
    }
    if (has("sort") && !["soonest", "latest", "price"].includes(params.sort)) {
        return { sort: "Choose a valid sort." };
    }
    if (has("page") && !(Number.isInteger(Number(params.page)) && Number(params.page) >= 1)) {
        return { page: "Page must be 1 or more." };
    }
    return null;
}

function createServer() {
    const server = {
        listed: LISTED,
        log: [], // { key, params }
        force: {}, // "GET /path" -> [status, data] | "network"
        gates: {}, // "GET /path" -> promise the answer waits for (delivery delay)
        pick: PICK,
        count: (key) => server.log.filter((entry) => entry.key === key).length,
    };
    return server;
}

function handle(server, config) {
    const path = String(config.url).split("?")[0];
    const params = config.params ?? {};
    if (path === "/events") return answer(config, 200, server.listed);
    if (path === "/events/search") {
        const problem = searchProblem(params);
        if (problem)
            return answer(config, 422, {
                message: "Check the highlighted fields.",
                errors: problem,
            });
        const q = String(params.q ?? "").toLowerCase();
        const found = server.listed.filter((event) => event.title.toLowerCase().includes(q));
        const page = Number(params.page ?? 1);
        return answer(config, 200, {
            items: found.slice((page - 1) * 12, page * 12),
            page,
            pageSize: 12,
            total: found.length,
            totalPages: Math.max(1, Math.ceil(found.length / 12)),
            venues: ["Main Hall, Quezon City"],
            categories: ["OPM"],
        });
    }
    if (path === "/events/pick") return answer(config, 200, { event: server.pick });
    const match = /^\/events\/([^/]+)$/.exec(path);
    if (match) {
        const id = decodeURIComponent(match[1]);
        const event = [...server.listed, ...BY_LINK].find((e) => e.id === id);
        return event ? answer(config, 200, event) : answer(config, ...NOT_FOUND);
    }
    return answer(config, 404, { message: "Not found." });
}

let server;
let app;
let pages;
const mounted = [];

beforeEach(async () => {
    mocks.calls = 0;
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.resetModules();
    server = createServer();
    const [apiModule, eventsApi, pinia, routerModule, vueRouter, home, list, detail, utils] =
        await Promise.all([
            import("../src/api.js"),
            import("../src/mods/events/events.api.js"),
            import("pinia"),
            import("../src/router/index.js"),
            import("vue-router"),
            import("../src/pages/public/HomePage.vue"),
            import("../src/pages/public/EventsPage.vue"),
            import("../src/pages/public/EventDetailPage.vue"),
            import("../src/mods/events/lib/events.js"),
        ]);
    pinia.setActivePinia(pinia.createPinia());
    apiModule.api.defaults.adapter = async (config) => {
        const key = `${String(config.method).toUpperCase()} ${String(config.url).split("?")[0]}`;
        server.log.push({ key, params: config.params });
        const forced = server.force[key];
        if (forced === "network") throw new AxiosError("Network Error", "ERR_NETWORK", config);
        let result;
        let failure;
        try {
            result = forced ? answer(config, forced[0], forced[1]) : handle(server, config);
        } catch (e) {
            failure = e;
        }
        const held = server.gates[key];
        if (held) {
            if (held.once) delete server.gates[key];
            await held.promise;
        }
        if (failure) throw failure;
        return result;
    };
    app = { ...apiModule, eventsApi, utils, pinia: pinia.createPinia() };
    pages = { home: home.default, list: list.default, detail: detail.default };
    app.makeRouter = () =>
        vueRouter.createRouter({
            history: vueRouter.createMemoryHistory(),
            routes: routerModule.routes,
        });
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.unstubAllEnvs();
});

// Hold the answer to `key` until the returned function is called. With { once: true } only the
// next request is held; later ones are answered at once.
function gate(key, { once = false } = {}) {
    let open;
    const promise = new Promise((resolve) => {
        open = () => {
            if (server.gates[key]?.promise === promise) delete server.gates[key];
            resolve();
        };
    });
    server.gates[key] = { promise, once };
    return open;
}

async function mountPage(component, path) {
    const router = app.makeRouter();
    router.push(path);
    await router.isReady();
    const wrapper = mount(component, { global: { plugins: [app.pinia, router] } });
    mounted.push(wrapper);
    return { wrapper, router };
}
const open = async (component, path) => {
    const result = await mountPage(component, path);
    await flushPromises();
    return result;
};

describe("events over the real transport: the API calls", () => {
    it("uses the real adapter", () => {
        expect(app.useMocks).toBe(false);
    });

    it("sends the four calls with the server's paths and parameters", async () => {
        expect(await app.eventsApi.fetchUpcomingEvents()).toHaveLength(LISTED.length);
        expect(await app.eventsApi.fetchPickOfWeek()).toMatchObject({ title: "Wakas at Simula" });
        const page = await app.eventsApi.searchEvents({ when: "any", q: "event", page: "1" });
        expect(page).toMatchObject({ page: 1, pageSize: 12, total: 3, totalPages: 1 });
        expect(Object.keys(page).sort()).toEqual(
            ["categories", "items", "page", "pageSize", "total", "totalPages", "venues"].sort(),
        );
        expect((await app.eventsApi.fetchEvent(UNLISTED.id)).title).toBe("Unlisted Preview");
        expect(server.log.map((entry) => entry.key)).toEqual([
            "GET /events",
            "GET /events/pick",
            "GET /events/search",
            `GET /events/${UNLISTED.id}`,
        ]);
        expect(server.log[2].params).toEqual({ when: "any", q: "event", page: "1" });
    });

    it("reads { event: null } as no pick", async () => {
        server.pick = null;
        expect(await app.eventsApi.fetchPickOfWeek()).toBeNull();
    });

    it("an unknown, draft or malformed id is a 404 with a message", async () => {
        for (const id of [hex(21), "not-an-id"]) {
            await expect(app.eventsApi.fetchEvent(id)).rejects.toMatchObject({
                response: { status: 404, data: { message: "Event not found." } },
            });
        }
    });

    it("a bad search is a 422 with { message, errors } and no data", async () => {
        for (const params of [{ when: "soon" }, { date: "2026-02-30x" }, { page: "0" }]) {
            await expect(app.eventsApi.searchEvents(params)).rejects.toMatchObject({
                response: { status: 422, data: { errors: expect.any(Object) } },
            });
        }
    });
});

describe("Home over the real transport", () => {
    it("shows the featured event as the hero and the server's pick, from /events and /events/pick", async () => {
        const { wrapper } = await open(pages.home, "/");
        expect(wrapper.get("h1").text()).toContain("Featured");
        expect(wrapper.text()).toContain("Pick of the week");
        expect(wrapper.get(".pick").text()).toContain("Wakas at Simula");
        expect(wrapper.text()).not.toContain("Free");
        expect(server.log.map((entry) => entry.key)).toEqual(["GET /events", "GET /events/pick"]);
        // No photo URL from the server: the neutral placeholder, no broken image.
        expect(wrapper.find("img[src*='undefined']").exists()).toBe(false);
    });

    it("hides the pick block when the pick call fails, and keeps the events", async () => {
        server.force["GET /events/pick"] = [500, { message: "Something went wrong." }];
        const { wrapper } = await open(pages.home, "/");
        expect(wrapper.find(".pick").exists()).toBe(false);
        expect(wrapper.get("h1").text()).toContain("Featured");
    });

    it("shows the empty state for an empty list and no pick", async () => {
        server.listed = [];
        server.pick = null;
        const { wrapper } = await open(pages.home, "/");
        expect(wrapper.text()).toContain("Nothing on yet");
    });

    it("shows the loading state, then an error state with retry, never other data", async () => {
        server.force["GET /events"] = "network";
        const release = gate("GET /events");
        const { wrapper } = await mountPage(pages.home, "/");
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        release();
        await flushPromises();
        expect(wrapper.text()).toContain("Could not load events");
        expect(wrapper.find(".hero").exists()).toBe(false);

        delete server.force["GET /events"];
        await wrapper.get("button").trigger("click");
        await flushPromises();
        expect(wrapper.get("h1").text()).toContain("Featured");
    });

    it("a 500, a 401 and a 403 on the public read show the error state and no seeded events", async () => {
        for (const status of [500, 401, 403]) {
            server.force["GET /events"] = [status, { message: "No." }];
            const { wrapper } = await open(pages.home, "/");
            expect(wrapper.text()).toContain("Could not load events");
            expect(wrapper.find(".hero").exists()).toBe(false);
            expect(wrapper.find(".event-card").exists()).toBe(false);
        }
    });
});

describe("Events page over the real transport", () => {
    const titles = (wrapper) => wrapper.findAll(".event-card-name").map((n) => n.text());

    it("asks /events/search with when and no area, and shows the server's list", async () => {
        const { wrapper } = await open(pages.list, "/events?when=any");
        expect(server.log.map((entry) => entry.key)).toEqual(["GET /events/search"]);
        expect(server.log[0].params).toEqual({ when: "any" });
        expect(wrapper.get("h1").text()).toBe("5 EVENTS IN METRO MANILA");
        expect(wrapper.get(".featured").text()).toContain("Wakas at Simula");
        expect(titles(wrapper)).toEqual([
            "The Featured Night",
            "Server Event 3",
            "Server Event 4",
            "Server Event 5",
        ]);
    });

    it("sends the chosen filters by name and keeps the order the server returned", async () => {
        await open(pages.list, "/events?when=any&q=event&price=under-1000&category=OPM&sort=price");
        expect(server.log[0].params).toEqual({
            when: "any",
            q: "event",
            price: "under-1000",
            category: "OPM",
            sort: "price",
        });
    });

    it("loops the pages: 12 a page, then the rest", async () => {
        server.listed = Array.from({ length: 18 }, (_, i) => serverEvent(30 + i));
        const { wrapper } = await open(pages.list, "/events?when=any");
        expect(server.log.map((entry) => entry.params.page)).toEqual([undefined, "2"]);
        expect(wrapper.findAll(".event-card")).toHaveLength(18);
        expect(wrapper.get("h1").text()).toBe("18 EVENTS IN METRO MANILA");
    });

    it("shows the empty state for an empty search", async () => {
        const { wrapper } = await open(pages.list, "/events?when=any&q=zzzz");
        expect(wrapper.text()).toContain("No events match");
        expect(wrapper.find(".event-card").exists()).toBe(false);
    });

    it("shows the loading state first", async () => {
        const release = gate("GET /events/search");
        const { wrapper } = await mountPage(pages.list, "/events?when=any");
        expect(wrapper.find(".events-body").attributes("aria-busy")).toBe("true");
        release();
        await flushPromises();
        expect(wrapper.find(".events-body").attributes("aria-busy")).toBe("false");
    });

    it("a 422, a 500, a network error, a 401 and a 403 show the error state and no events", async () => {
        const cases = [
            [
                422,
                {
                    message: "Check the highlighted fields.",
                    errors: { when: "Choose a valid time filter." },
                },
            ],
            [500, { message: "Something went wrong." }],
            [401, { message: "Sign in required." }],
            [403, { message: "Forbidden." }],
            "network",
        ];
        for (const forced of cases) {
            server.force["GET /events/search"] = forced;
            const { wrapper } = await open(pages.list, "/events?when=any");
            expect(wrapper.text()).toContain("Could not load events");
            expect(wrapper.find(".event-card").exists()).toBe(false);
            expect(wrapper.find(".featured").exists()).toBe(false);
        }
    });

    it("the latest search wins when an older answer arrives late", async () => {
        // The first search is held; the second one is answered at once, then the first arrives.
        const release = gate("GET /events/search", { once: true });
        const { wrapper, router } = await mountPage(pages.list, "/events?when=any&q=Featured");
        await router.replace({ path: "/events", query: { when: "any", q: "Event 5" } });
        await flushPromises();
        expect(titles(wrapper)).toEqual(["Server Event 5"]);
        release();
        await flushPromises();
        expect(titles(wrapper)).toEqual(["Server Event 5"]);
        expect(server.count("GET /events/search")).toBe(2);
    });
});

describe("Event detail over the real transport", () => {
    it("shows the server's venue and organiser values, and asks /events/:id", async () => {
        const { wrapper } = await open(pages.detail, `/events/${FEATURED.id}`);
        expect(server.log.map((entry) => entry.key)).toEqual([`GET /events/${FEATURED.id}`]);
        const text = wrapper.text();
        expect(wrapper.get("h1").text()).toBe("The Featured Night");
        expect(wrapper.get(".poster-organiser").text()).toBe("Hollow Hall Live");
        expect(text).toContain("Main Hall, Quezon City");
        expect(text).toContain("Main Hall");
        expect(text).toContain("Cubao, Quezon City · near the MRT");
        expect(text).toContain("All ages");
        // The server never sends goodToKnow: only Age and Gates.
        expect(text).not.toContain("Weather");
        expect(text).not.toContain("Policy");
    });

    it("opens an Unlisted event by its link though no list, search or pick holds it", async () => {
        const listed = await app.eventsApi.fetchUpcomingEvents();
        const found = await app.eventsApi.searchEvents({ when: "any" });
        expect(listed.map((e) => e.id)).not.toContain(UNLISTED.id);
        expect(found.items.map((e) => e.id)).not.toContain(UNLISTED.id);
        expect((await app.eventsApi.fetchPickOfWeek()).id).not.toBe(UNLISTED.id);
        const { wrapper } = await open(pages.detail, `/events/${UNLISTED.id}`);
        expect(wrapper.get("h1").text()).toBe("Unlisted Preview");
    });

    it("a draft or an unknown id shows the not-found state with no retry", async () => {
        for (const id of [hex(21), "not-an-id"]) {
            const { wrapper } = await open(pages.detail, `/events/${id}`);
            expect(wrapper.text()).toContain("Event not found");
            expect(wrapper.find("h1").exists()).toBe(false);
            expect(wrapper.text()).not.toContain("Try again");
            expect(wrapper.text()).toContain("All events");
        }
    });

    it("a 500, a network error, a 401 and a 403 show the error state with retry", async () => {
        for (const forced of [
            [500, { message: "Something went wrong." }],
            [401, {}],
            [403, {}],
            "network",
        ]) {
            server.force[`GET /events/${FEATURED.id}`] = forced;
            const { wrapper } = await open(pages.detail, `/events/${FEATURED.id}`);
            expect(wrapper.text()).toContain("Could not load this event");
            expect(wrapper.text()).toContain("Try again");
            expect(wrapper.find("h1").exists()).toBe(false);
        }
    });

    it("shows the loading state first", async () => {
        const release = gate(`GET /events/${FEATURED.id}`);
        const { wrapper } = await mountPage(pages.detail, `/events/${FEATURED.id}`);
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        release();
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(false);
    });

    it("the latest event wins when an older id answers late", async () => {
        const release = gate(`GET /events/${FEATURED.id}`, { once: true });
        const { wrapper, router } = await mountPage(pages.detail, `/events/${FEATURED.id}`);
        await router.push(`/events/${UNLISTED.id}`);
        await flushPromises();
        expect(wrapper.get("h1").text()).toBe("Unlisted Preview");
        release();
        await flushPromises();
        expect(wrapper.get("h1").text()).toBe("Unlisted Preview");
    });

    it("a late answer after the page is left changes nothing and raises no error", async () => {
        const release = gate(`GET /events/${FEATURED.id}`);
        const { wrapper } = await mountPage(pages.detail, `/events/${FEATURED.id}`);
        wrapper.unmount();
        mounted.pop();
        release();
        await flushPromises();
        expect(mocks.calls).toBe(0);
    });

    it("a late pick after Home is left changes nothing", async () => {
        const release = gate("GET /events/pick");
        const { wrapper } = await mountPage(pages.home, "/");
        await flushPromises();
        wrapper.unmount();
        mounted.pop();
        release();
        await flushPromises();
        expect(mocks.calls).toBe(0);
    });

    it("a past event opens by its link and cannot be booked", async () => {
        const { wrapper, router } = await open(pages.detail, `/events/${PAST.id}`);
        expect(wrapper.get("h1").text()).toBe("Last Year");
        await router.isReady();
        const book = wrapper.findAll("button").filter((b) => /book tickets/i.test(b.text()));
        expect(book.length).toBeGreaterThan(0);
        // The panel's own Book button is off too.
        expect(book.every((button) => button.attributes("disabled") !== undefined)).toBe(true);
        for (const button of book) await button.trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).not.toBe("Checkout");
        // The pinned phone bar is disabled for a past event.
        const bar = wrapper.get(".bookbar button");
        expect(bar.attributes("disabled")).toBeDefined();
    });

    it("a cancelled event shows the cancelled state with no booking panel", async () => {
        const { wrapper } = await open(pages.detail, `/events/${CANCELLED.id}`);
        expect(wrapper.text()).toContain("This event was cancelled");
        expect(wrapper.findAll("button").some((b) => /book tickets/i.test(b.text()))).toBe(false);
    });

    it("a sold-out event says Sold out and cannot be booked", async () => {
        const { wrapper, router } = await open(pages.detail, `/events/${SOLD_OUT.id}`);
        const labels = wrapper.findAll("button").map((b) => b.text());
        expect(labels.some((label) => /sold out/i.test(label))).toBe(true);
        expect(labels.some((label) => /book tickets/i.test(label))).toBe(false);
        expect(router.currentRoute.value.name).toBe("EventDetail");
    });

    it("shows tier stock from `remaining`, a price only for a priced tier, and Enquire for an enquiry tier", async () => {
        const { wrapper } = await open(pages.detail, `/events/${FEW.id}`);
        const rows = wrapper.findAll(".tier");
        expect(rows).toHaveLength(2);
        expect(rows[0].text()).toContain("12 LEFT");
        expect(rows[0].text()).toContain("₱900");
        expect(rows[1].text()).toContain("On request");
        expect(rows[1].text()).not.toContain("₱");
        expect(wrapper.text()).not.toContain("Free");
    });

    it("a photo the server does not send shows the placeholder, not a broken image", async () => {
        const { wrapper } = await open(pages.detail, `/events/${FEATURED.id}`);
        expect(wrapper.find(".poster img[src]").exists()).toBe(false);
        expect(wrapper.find(".poster").exists()).toBe(true);
    });
});

describe("derived fields over the real transport", () => {
    it("few left comes from the tier `remaining` only, never a flag", async () => {
        const few = await app.eventsApi.fetchEvent(FEW.id);
        const plenty = await app.eventsApi.fetchEvent(FEATURED.id);
        expect(app.utils.isFewLeft(few)).toBe(true);
        expect(app.utils.cardChip(few)).toEqual({ kind: "fewLeft", label: "FEW LEFT · ₱900" });
        expect(app.utils.isFewLeft(plenty)).toBe(false);
        expect(app.utils.isFewLeft({ ...plenty, fewLeft: true })).toBe(false);
    });

    it("the hero is the `featured` event; the card chip is a price, never FREE", async () => {
        const events = await app.eventsApi.fetchUpcomingEvents();
        expect(app.utils.pickHero(events)?.id).toBe(FEATURED.id);
        expect(events.map((event) => app.utils.cardChip(event)?.label)).not.toContain("FREE");
    });

    it("sold out, cancelled and past come from the server's own fields", async () => {
        expect(app.utils.isSoldOut(await app.eventsApi.fetchEvent(SOLD_OUT.id))).toBe(true);
        expect(app.utils.isCancelled(await app.eventsApi.fetchEvent(CANCELLED.id))).toBe(true);
        expect((await app.eventsApi.fetchEvent(PAST.id)).status).toBe("past");
    });
});
