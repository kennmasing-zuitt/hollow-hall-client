import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The three VIP pages over the real-API transport (VITE_USE_MOCKS=false) against a test double of
// the server's public HTTP layer (hollow-hall-server v1.3.0: GET /events, GET /events/:id; there is
// no other call on these pages). The mock adapter is replaced by one that counts and throws: every
// test ends by asserting it was never asked to handle a request.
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

// A tier as the server sends it (publicEvent.dto.ts): every field present, sortOrder 0 when the
// admin never saved the tier list.
const tier = (over = {}) => ({
    id: "t-ga",
    name: "General admission",
    type: "ga",
    vip: false,
    onRequest: false,
    price: 2500,
    remaining: 400,
    soldOut: false,
    sortOrder: 0,
    benefits: [],
    inclusions: ["Entry to the event"],
    summary: [],
    description: "",
    includesAdmission: true,
    waitlist: false,
    maxParty: null,
    ...over,
});
const vipTier = (over = {}) =>
    tier({
        id: "t-vip",
        name: "VIP standing",
        type: "vip",
        vip: true,
        price: 6500,
        remaining: 38,
        benefits: ["Own VIP entrance", "Front pit standing"],
        ...over,
    });
const skybox = (over = {}) =>
    tier({
        id: "t-sky",
        name: "Skybox",
        type: "vip",
        vip: true,
        onRequest: true,
        price: null,
        remaining: null,
        description: "A private box with a host and a bar.",
        maxParty: 6,
        ...over,
    });

function serverEvent(n, over = {}) {
    return {
        id: hex(n),
        title: `Server Event ${n}`,
        acts: ["SB19"],
        startsAt: iso(2 + n),
        doorsAt: iso(2 + n, 10),
        organiser: "Hollow Hall Live",
        venue: "Main Hall, Quezon City",
        city: "Quezon City",
        category: "P-Pop",
        status: "scheduled",
        pick: false,
        featured: false,
        photoId: "ph-1",
        soldOut: false,
        vipHeadline: "",
        vipNotIncluded: [],
        vipStory: [],
        tiers: [tier()],
        ...over,
    };
}

// The seeded Wakas event: GA, VIP and the Skybox, none of them saved by the admin (sortOrder 0).
const WAKAS = serverEvent(1, {
    title: "Wakas at Simula",
    vipNotIncluded: ["Meet and greet", "A seat"],
    tiers: [tier(), vipTier(), skybox()],
});
// Saved by the admin: VIP is number 1 though it is listed after GA.
const ORDERED = serverEvent(2, {
    title: "Ordered Night",
    tiers: [
        tier({ sortOrder: 2 }),
        vipTier({ sortOrder: 1 }),
        vipTier({ id: "t-lounge", name: "VIP lounge", price: 9500, sortOrder: 3, soldOut: true }),
    ],
});
const GA_ONLY = serverEvent(3, { title: "General Night" });
const SKYBOX_ONLY = serverEvent(4, { title: "Box Night", tiers: [tier(), skybox()] });
const CANCELLED = serverEvent(5, {
    title: "Called Off",
    status: "cancelled",
    tiers: [tier(), vipTier()],
});
const CHEAP = serverEvent(6, {
    title: "Two VIP Tiers",
    tiers: [
        tier(),
        vipTier({ id: "t-v2", name: "VIP plus", price: 9000, sortOrder: 0 }),
        vipTier({ id: "t-v1", name: "VIP floor", price: 4200, sortOrder: 0 }),
        skybox(),
    ],
});
const SOLD_OUT = serverEvent(7, {
    title: "All Gone",
    tiers: [tier(), vipTier({ remaining: 0, soldOut: true })],
});
const LISTED = [WAKAS, ORDERED, GA_ONLY, SKYBOX_ONLY, CANCELLED, CHEAP, SOLD_OUT];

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

function createServer() {
    const server = {
        listed: LISTED,
        log: [], // { key, params }
        force: {}, // "GET /path" -> [status, data] | "network"
        gates: {}, // "GET /path" -> promise the answer waits for (delivery delay)
        count: (key) => server.log.filter((entry) => entry.key === key).length,
        // Anything that is not a GET: the VIP pages must never send one while you look at them.
        writes: () => server.log.filter((entry) => !entry.key.startsWith("GET ")),
    };
    return server;
}

function handle(server, config) {
    const path = String(config.url).split("?")[0];
    if (path === "/events") return answer(config, 200, server.listed);
    const match = /^\/events\/([^/]+)$/.exec(path);
    if (match) {
        const id = decodeURIComponent(match[1]);
        const event = server.listed.find((e) => e.id === id);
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
    const [apiModule, pinia, routerModule, vueRouter, index, vipPage, tickets, vipLib] =
        await Promise.all([
            import("../src/api.js"),
            import("pinia"),
            import("../src/router/index.js"),
            import("vue-router"),
            import("../src/pages/public/VipIndexPage.vue"),
            import("../src/pages/public/VipPage.vue"),
            import("../src/pages/public/VipTicketsPage.vue"),
            import("../src/mods/vip/lib/vip.js"),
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
    app = { ...apiModule, vipLib, pinia: pinia.createPinia() };
    pages = { index: index.default, vip: vipPage.default, tickets: tickets.default };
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
const openIndex = () => open(pages.index, "/vip");
const openVip = (id = WAKAS.id) => open(pages.vip, `/events/${id}/vip`);
const openTickets = (id = WAKAS.id, query = "") =>
    open(pages.tickets, `/events/${id}/vip/tickets${query}`);
const tierLine = (wrapper) => wrapper.get("[data-test=vip-tier-line]").text();
const rowMetas = (wrapper) => wrapper.findAll(".vip-row-meta").map((r) => r.text());
const rowNames = (wrapper) => wrapper.findAll(".vip-row-name").map((r) => r.text());

describe("VIP over the real transport: the API calls", () => {
    it("uses the real adapter", () => {
        expect(app.useMocks).toBe(false);
    });

    it("the index asks GET /events once and nothing else", async () => {
        await openIndex();
        expect(server.log.map((e) => e.key)).toEqual(["GET /events"]);
    });

    it("the VIP page and the tickets page ask GET /events/:id once, with no write", async () => {
        await openVip();
        await openTickets();
        expect(server.log.map((e) => e.key)).toEqual([
            `GET /events/${WAKAS.id}`,
            `GET /events/${WAKAS.id}`,
        ]);
        expect(server.writes()).toEqual([]);
    });
});

describe("VipIndexPage over the real transport", () => {
    it("lists events that sell a VIP ticket, each from its lowest VIP price", async () => {
        const { wrapper } = await openIndex();
        const links = wrapper.findAll("a.event-row").map((a) => a.attributes("href"));
        expect(links).toEqual([
            `/events/${WAKAS.id}/vip`,
            `/events/${ORDERED.id}/vip`,
            `/events/${CHEAP.id}/vip`,
            `/events/${SOLD_OUT.id}/vip`,
        ]);
        const text = (event) => wrapper.get(`a[href='/events/${event.id}/vip']`).text();
        expect(text(WAKAS)).toContain("6,500");
        expect(text(CHEAP)).toContain("4,200");
        expect(text(ORDERED)).toContain("6,500");
        for (const row of wrapper.findAll("a.event-row")) expect(row.text()).not.toMatch(/₱\s*0\b/);
    });

    it("leaves out a general-only event, a Skybox-only event and a cancelled one", async () => {
        const { wrapper } = await openIndex();
        const html = wrapper.html();
        for (const event of [GA_ONLY, SKYBOX_ONLY, CANCELLED]) {
            expect(html).not.toContain(`/events/${event.id}/vip`);
        }
    });

    it("shows the empty state when no event sells VIP", async () => {
        server.listed = [GA_ONLY, SKYBOX_ONLY, CANCELLED];
        const { wrapper } = await openIndex();
        expect(wrapper.text()).toContain("No VIP events right now");
        expect(wrapper.find("a.event-row").exists()).toBe(false);
    });

    it("shows the empty state for an empty list", async () => {
        server.listed = [];
        const { wrapper } = await openIndex();
        expect(wrapper.text()).toContain("No VIP events right now");
    });

    it("shows loading until the answer comes", async () => {
        const release = gate("GET /events");
        const { wrapper } = await mountPage(pages.index, "/vip");
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        expect(wrapper.find("a.event-row").exists()).toBe(false);
        release();
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(false);
        expect(wrapper.find("a.event-row").exists()).toBe(true);
    });

    it.each([
        ["500", [500, { message: "Something went wrong." }]],
        ["a network error", "network"],
        ["401", [401, { message: "Sign in." }]],
        ["403", [403, { message: "Forbidden." }]],
    ])("shows the error state for %s, with no stale data", async (_name, forced) => {
        server.force["GET /events"] = forced;
        const { wrapper } = await openIndex();
        expect(wrapper.find(".state-error").exists()).toBe(true);
        expect(wrapper.text()).toContain("Could not load VIP events");
        expect(wrapper.find("a.event-row").exists()).toBe(false);
    });

    it("Try again asks again and then shows the list", async () => {
        server.force["GET /events"] = [500, { message: "Something went wrong." }];
        const { wrapper } = await openIndex();
        delete server.force["GET /events"];
        await wrapper.get(".state-error button").trigger("click");
        await flushPromises();
        expect(server.count("GET /events")).toBe(2);
        expect(wrapper.find(".state-error").exists()).toBe(false);
        expect(wrapper.find("a.event-row").exists()).toBe(true);
    });

    it("an answer that comes after the page is gone changes nothing and throws nothing", async () => {
        const release = gate("GET /events");
        const { wrapper } = await mountPage(pages.index, "/vip");
        wrapper.unmount();
        mounted.pop();
        release();
        await flushPromises();
        expect(server.count("GET /events")).toBe(1);
    });

    it("a retry answered before the first request wins: the page shows the latest only", async () => {
        server.force["GET /events"] = [500, { message: "Something went wrong." }];
        const { wrapper } = await openIndex();
        // Retry 1 is held, retry 2 answers at once with an empty list; then retry 1 comes late.
        server.force["GET /events"] = undefined;
        const release = gate("GET /events", { once: true });
        const button = wrapper.get(".state-error button");
        await button.trigger("click");
        server.listed = [];
        wrapper.vm.$.setupState.load();
        await flushPromises();
        expect(wrapper.text()).toContain("No VIP events right now");
        release();
        await flushPromises();
        expect(wrapper.text()).toContain("No VIP events right now");
        expect(wrapper.find("a.event-row").exists()).toBe(false);
    });
});

describe("VipPage over the real transport", () => {
    it("shows the VIP tier with its number, price and benefits from the server", async () => {
        const { wrapper } = await openVip();
        expect(wrapper.get("h1").text()).toBe("VIP experiences");
        // sortOrder is 0 on every tier: the numbers are the list positions, never TIER 0.
        expect(tierLine(wrapper)).toBe("VIP STANDING · TIER 2 · 38 LEFT");
        expect(wrapper.get(".vip-panel-price").text()).toContain("6,500");
        expect(wrapper.get("[data-test=vip-book]").attributes("disabled")).toBeUndefined();
        expect(wrapper.findAll("[data-test=vip-included]").map((li) => li.text())).toEqual([
            "Own VIP entrance",
            "Front pit standing",
        ]);
        expect(wrapper.findAll("[data-test=vip-not-included]").map((li) => li.text())).toEqual([
            "Meet and greet",
            "A seat",
        ]);
    });

    it("the hero label and the row show the same number as the API sortOrder", async () => {
        const { wrapper } = await openVip(ORDERED.id);
        expect(tierLine(wrapper)).toContain("TIER 1");
        expect(rowNames(wrapper)).toEqual(["General admission", "VIP standing", "VIP lounge"]);
        expect(rowMetas(wrapper)).toEqual(["TIER 2 · 400 LEFT", "TIER 1 · 38 LEFT", "SOLD OUT"]);
        expect(wrapper.get(".vip-row.is-selected .vip-row-meta").text()).toContain("TIER 1");
    });

    it("never prints TIER 0, and the Skybox is a block, not a row or the default tier", async () => {
        const { wrapper } = await openVip(CHEAP.id);
        expect(wrapper.text()).not.toContain("TIER 0");
        expect(rowNames(wrapper)).toEqual(["General admission", "VIP plus", "VIP floor"]);
        expect(rowMetas(wrapper)).toEqual([
            "TIER 1 · 400 LEFT",
            "TIER 2 · 38 LEFT",
            "TIER 3 · 38 LEFT",
        ]);
        // The first VIP tier on sale in list order is picked; the Skybox (price null) is not.
        expect(tierLine(wrapper)).toContain("VIP PLUS · TIER 2");
        const box = wrapper.get("[data-test=vip-skybox]");
        expect(box.get("h3").text()).toBe("A room above it all, for up to 6");
        expect(box.get(".vip-skybox-copy").text()).toBe("A private box with a host and a bar.");
        expect(box.get("a.btn-outline").attributes("href")).toBe(
            `/events/${CHEAP.id}/enquire/t-sky`,
        );
    });

    it("hides the Skybox pitch when the server sends no description", async () => {
        server.listed = [
            serverEvent(1, { tiers: [tier(), vipTier(), skybox({ description: "" })] }),
        ];
        const { wrapper } = await openVip(hex(1));
        expect(wrapper.find("[data-test=vip-skybox]").exists()).toBe(true);
        expect(wrapper.find(".vip-skybox-copy").exists()).toBe(false);
    });

    it("hides the benefit and not-included lists when the server sends []", async () => {
        server.listed = [serverEvent(1, { tiers: [tier(), vipTier({ benefits: [] })] })];
        const { wrapper } = await openVip(hex(1));
        expect(wrapper.find(".vip-lists").exists()).toBe(false);
        expect(wrapper.find("[data-test=vip-included]").exists()).toBe(false);
    });

    it("a sold-out row says SOLD OUT only: no waitlist link, no request", async () => {
        const { wrapper } = await openVip(ORDERED.id);
        const lounge = wrapper.findAll(".vip-row")[2];
        expect(lounge.get(".vip-row-meta").text()).toBe("SOLD OUT");
        expect(lounge.find("a, button").exists()).toBe(false);
        expect(wrapper.text()).not.toMatch(/waitlist/i);
        expect(server.writes()).toEqual([]);
    });

    it("an event whose VIP tier is sold out has Book VIP disabled", async () => {
        const { wrapper } = await openVip(SOLD_OUT.id);
        expect(wrapper.get("[data-test=vip-book]").text()).toBe("Sold out");
        expect(wrapper.get("[data-test=vip-book]").attributes("disabled")).toBeDefined();
    });

    it("an event with only a Skybox has no VIP page", async () => {
        const { wrapper } = await openVip(SKYBOX_ONLY.id);
        expect(wrapper.find("[data-test=vip-book]").exists()).toBe(false);
        expect(wrapper.find("[data-test=vip-tier-line]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("TIER");
    });

    it("an event without VIP shows the empty state", async () => {
        const { wrapper } = await openVip(GA_ONLY.id);
        expect(wrapper.find("[data-test=vip-book]").exists()).toBe(false);
        expect(wrapper.find(".state-block").exists()).toBe(true);
    });

    it("a cancelled event says so and has no Book VIP", async () => {
        const { wrapper } = await openVip(CANCELLED.id);
        expect(wrapper.text()).toContain("This event was cancelled");
        expect(wrapper.find("[data-test=vip-book]").exists()).toBe(false);
    });

    it("shows loading until the answer comes", async () => {
        const release = gate(`GET /events/${WAKAS.id}`);
        const { wrapper } = await mountPage(pages.vip, `/events/${WAKAS.id}/vip`);
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        expect(wrapper.find("[data-test=vip-book]").exists()).toBe(false);
        release();
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(false);
        expect(wrapper.find("[data-test=vip-book]").exists()).toBe(true);
    });

    it.each([
        ["500", [500, { message: "Something went wrong." }]],
        ["a network error", "network"],
        ["401", [401, { message: "Sign in." }]],
        ["403", [403, { message: "Forbidden." }]],
    ])("shows the retryable error state for %s, with no stale data", async (_name, forced) => {
        server.force[`GET /events/${WAKAS.id}`] = forced;
        const { wrapper } = await openVip();
        expect(wrapper.text()).toContain("Could not load this event");
        expect(wrapper.text()).not.toContain("Event not found");
        expect(wrapper.find("[data-test=vip-book]").exists()).toBe(false);
        expect(wrapper.find("[data-test=vip-tier-line]").exists()).toBe(false);
        expect(wrapper.find(".state-error button").exists()).toBe(true);
    });

    it("Try again asks again and then shows the page", async () => {
        server.force[`GET /events/${WAKAS.id}`] = "network";
        const { wrapper } = await openVip();
        delete server.force[`GET /events/${WAKAS.id}`];
        await wrapper.get(".state-error button").trigger("click");
        await flushPromises();
        expect(server.count(`GET /events/${WAKAS.id}`)).toBe(2);
        expect(tierLine(wrapper)).toContain("TIER 2");
    });

    it("an unknown id is a 404: Event not found, and no Try again", async () => {
        const { wrapper } = await openVip(hex(99));
        expect(wrapper.text()).toContain("Event not found");
        expect(wrapper.find(".state-error button").exists()).toBe(false);
        expect(wrapper.find("a[href='/events']").exists()).toBe(true);
    });

    it("a malformed id is a 404 too", async () => {
        const { wrapper } = await openVip("not-an-id");
        expect(server.count("GET /events/not-an-id")).toBe(1);
        expect(wrapper.text()).toContain("Event not found");
        expect(wrapper.find(".state-error button").exists()).toBe(false);
    });

    it("the older id answered after the newer one: the page shows the newer only", async () => {
        const releaseOld = gate(`GET /events/${WAKAS.id}`);
        const { wrapper, router } = await mountPage(pages.vip, `/events/${WAKAS.id}/vip`);
        await flushPromises();
        await router.push(`/events/${ORDERED.id}/vip`);
        await flushPromises();
        expect(tierLine(wrapper)).toContain("TIER 1");
        releaseOld();
        await flushPromises();
        expect(tierLine(wrapper)).toContain("TIER 1");
        expect(wrapper.text()).toContain("Ordered Night".toUpperCase());
        expect(wrapper.text()).not.toContain("WAKAS AT SIMULA");
    });

    it("an answer after the page is gone changes nothing and throws nothing", async () => {
        const release = gate(`GET /events/${WAKAS.id}`);
        const { wrapper } = await mountPage(pages.vip, `/events/${WAKAS.id}/vip`);
        wrapper.unmount();
        mounted.pop();
        release();
        await flushPromises();
        expect(server.count(`GET /events/${WAKAS.id}`)).toBe(1);
    });

    it("a retry that is answered before the first request wins: the page shows the latest only", async () => {
        server.force[`GET /events/${WAKAS.id}`] = [500, { message: "Something went wrong." }];
        const { wrapper } = await openVip();
        delete server.force[`GET /events/${WAKAS.id}`];
        // The next request (the retry) is held back; a second retry is answered at once.
        const release = gate(`GET /events/${WAKAS.id}`, { once: true });
        await wrapper.get(".state-error button").trigger("click");
        wrapper.vm.$.setupState.load();
        await flushPromises();
        expect(tierLine(wrapper)).toContain("TIER 2");
        release();
        await flushPromises();
        expect(tierLine(wrapper)).toContain("TIER 2");
        expect(wrapper.find(".state-loading").exists()).toBe(false);
    });
});

describe("VipTicketsPage over the real transport", () => {
    it("shows the tier, the same number as the VIP page, and the hold time of 30 minutes", async () => {
        const { wrapper } = await openTickets(ORDERED.id);
        const row = wrapper.get("[data-test=vip-tier-row]").text();
        expect(row).toContain("VIP standing");
        expect(row).toContain("Tier 1");
        expect(row).toContain("Max 6");
        expect(wrapper.get(".vip-tickets-held").text()).toBe("Your spot is held for 30 min");
        const sortOrderZero = await openTickets(WAKAS.id);
        expect(sortOrderZero.wrapper.get("[data-test=vip-tier-row]").text()).toContain("Tier 2");
        expect(sortOrderZero.wrapper.text()).not.toContain("Tier 0");
    });

    it("the summary has the tickets, the e-ticket and the total, with no merch pack", async () => {
        const { wrapper } = await openTickets(WAKAS.id, "?tier=t-vip&qty=2");
        const lines = wrapper.findAll(".vip-summary-line").map((l) => l.text());
        expect(lines).toHaveLength(2);
        expect(lines[0]).toContain("2 × VIP standing");
        expect(lines[1]).toContain("Delivery · e-ticket");
        expect(wrapper.get("[data-test=vip-total]").text()).toContain("13,000");
        expect(wrapper.text()).not.toMatch(/merch/i);
    });

    it.each([
        ["0", "1"],
        ["9", "6"],
        ["abc", "1"],
        ["-3", "1"],
        ["3", "3"],
    ])("?qty=%s is clamped to %s", async (qty, shown) => {
        const { wrapper } = await openTickets(WAKAS.id, `?tier=t-vip&qty=${qty}`);
        expect(wrapper.get("output").text()).toBe(shown);
    });

    it("the quantity stops at what is left", async () => {
        server.listed = [serverEvent(1, { tiers: [tier(), vipTier({ remaining: 3 })] })];
        const { wrapper } = await openTickets(hex(1), "?tier=t-vip&qty=9");
        expect(wrapper.get("output").text()).toBe("3");
        expect(wrapper.get("[data-test=vip-tier-row]").text()).toContain("Max 3");
    });

    it("a bad ?tier falls back to the first VIP tier on sale; the Skybox is never chosen", async () => {
        for (const wanted of ["nope", "t-ga", "t-sky"]) {
            const { wrapper } = await openTickets(WAKAS.id, `?tier=${wanted}`);
            expect(wrapper.get("[data-test=vip-tier-row]").text()).toContain("VIP standing");
        }
    });

    it("an event with only a Skybox has no VIP tickets", async () => {
        const { wrapper } = await openTickets(SKYBOX_ONLY.id);
        expect(wrapper.find("[data-test=vip-tier-row]").exists()).toBe(false);
        expect(wrapper.find("[data-test=vip-continue]").exists()).toBe(false);
    });

    it("a sold-out VIP tier shows Sold out and no hold line", async () => {
        const { wrapper } = await openTickets(SOLD_OUT.id);
        expect(wrapper.text()).toContain("Every VIP tier for this event is sold out.");
        expect(wrapper.find(".vip-tickets-held").exists()).toBe(false);
    });

    it("a bad id is a 404 with no Try again", async () => {
        const { wrapper } = await openTickets("not-an-id");
        expect(wrapper.text()).toContain("Event not found");
        expect(wrapper.find(".state-error button").exists()).toBe(false);
    });

    it.each([
        ["500", [500, { message: "Something went wrong." }]],
        ["a network error", "network"],
        ["401", [401, { message: "Sign in." }]],
        ["403", [403, { message: "Forbidden." }]],
    ])("shows the retryable error state for %s, with no stale data", async (_name, forced) => {
        server.force[`GET /events/${WAKAS.id}`] = forced;
        const { wrapper } = await openTickets();
        expect(wrapper.text()).toContain("Could not load this event");
        expect(wrapper.find("[data-test=vip-tier-row]").exists()).toBe(false);
        expect(wrapper.find(".state-error button").exists()).toBe(true);
    });

    it("Try again asks again and then shows the tickets", async () => {
        server.force[`GET /events/${WAKAS.id}`] = [500, { message: "Something went wrong." }];
        const { wrapper } = await openTickets();
        delete server.force[`GET /events/${WAKAS.id}`];
        await wrapper.get(".state-error button").trigger("click");
        await flushPromises();
        expect(wrapper.find("[data-test=vip-tier-row]").exists()).toBe(true);
    });

    it("shows loading until the answer comes", async () => {
        const release = gate(`GET /events/${WAKAS.id}`);
        const { wrapper } = await mountPage(pages.tickets, `/events/${WAKAS.id}/vip/tickets`);
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        release();
        await flushPromises();
        expect(wrapper.find("[data-test=vip-tier-row]").exists()).toBe(true);
    });

    it("the older id answered after the newer one: the page shows the newer only", async () => {
        const releaseOld = gate(`GET /events/${WAKAS.id}`);
        const { wrapper, router } = await mountPage(
            pages.tickets,
            `/events/${WAKAS.id}/vip/tickets`,
        );
        await flushPromises();
        await router.push(`/events/${CHEAP.id}/vip/tickets`);
        await flushPromises();
        expect(wrapper.get("[data-test=vip-tier-row]").text()).toContain("VIP plus");
        releaseOld();
        await flushPromises();
        expect(wrapper.get("[data-test=vip-tier-row]").text()).toContain("VIP plus");
        expect(wrapper.text()).not.toContain("WAKAS AT SIMULA");
    });

    it("Continue goes to checkout with the tier and quantity and sends nothing itself", async () => {
        const { wrapper, router } = await openTickets(WAKAS.id, "?tier=t-vip&qty=2");
        const before = server.log.length;
        await wrapper.get("[data-test=vip-continue]").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("Checkout");
        expect(router.currentRoute.value.query).toMatchObject({ tier: "t-vip", qty: "2" });
        expect(server.log.slice(before).filter((e) => !e.key.startsWith("GET "))).toEqual([]);
    });
});

describe("the VIP helpers with server-shaped data", () => {
    it("tierNumber: sortOrder 0 on every tier gives list positions 1, 2, 3", () => {
        const tiers = WAKAS.tiers;
        expect(tiers.map((t) => app.vipLib.tierNumber(t, tiers))).toEqual([1, 2, 3]);
    });
});
