import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The organiser events pages over the real-API transport (VITE_USE_MOCKS=false) against a test
// double of the server's HTTP layer (hollow-hall-server v1.3.0, admin-events.routes.ts: cookie
// session, CSRF token on writes, 401 / 403 before any work, 404 / 409 / 422 answers). The mock
// adapter is replaced by one that counts and throws: every test ends by asserting it was never
// asked to handle a request.
const mocks = vi.hoisted(() => ({ calls: 0, success: [], error: [] }));
vi.mock("../src/mocks/adapter.js", () => ({
    mockAdapter: () => {
        mocks.calls += 1;
        throw new Error("The mock adapter handled a request in real-API mode.");
    },
    expireMockSession: () => {
        mocks.calls += 1;
    },
}));
vi.mock("../src/lib/notify.js", () => ({
    notify: () => ({
        success: (message) => mocks.success.push(message),
        error: (message) => mocks.error.push(message),
        open: () => {},
    }),
}));

const CSRF_MESSAGE = "Invalid CSRF token.";
const DAY = 24 * 60 * 60 * 1000;
const iso = (days, hour = 12) => {
    const day = new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
    return `${day}T${String(hour).padStart(2, "0")}:00:00.000Z`;
};
const hex = (n) => `65f0000000000000000000${String(n).padStart(2, "0")}`;

const tier = (over = {}) => ({
    id: "t1",
    name: "General admission",
    type: "ga",
    price: 2500,
    quantity: 400,
    sold: 0,
    salesStartAt: iso(-3),
    salesEndAt: iso(9),
    sortOrder: 1,
    description: "",
    benefits: [],
    inclusions: [],
    summary: [],
    includesAdmission: false,
    waitlist: false,
    ageRule: "",
    releaseLabel: "",
    entryNote: "",
    maxParty: null,
    boxes: null,
    booked: 0,
    enquiries: 0,
    photoId: "",
    ...over,
});
const adminEvent = (n, over = {}) => ({
    id: hex(n),
    title: `Show ${n}`,
    headliner: "",
    presentedBy: "",
    description: "",
    acts: [],
    startsAt: iso(10, 10),
    gatesAt: iso(10, 8),
    doorsLabel: "",
    organiser: "",
    organiserName: "",
    venue: "Main Hall",
    venueName: "",
    venueAddress: "",
    venueDetail: "",
    city: "Quezon City",
    category: "OPM",
    admission: "",
    status: "on_sale",
    visibility: "public",
    pick: false,
    featured: false,
    tagline: "",
    ageLimit: "All ages",
    weather: "",
    goodToKnow: { idRequired: false, filmed: true, parking: true, pwd: true },
    lineup: { headliner: "", members: [] },
    guestsNote: "",
    faq: [],
    photoId: "band",
    photoCredit: "",
    vipHeadline: "",
    vipNotIncluded: [],
    goLive: "now",
    salesStartAt: iso(-3),
    capacity: 400,
    sold: 0,
    gross: 0,
    refunded: false,
    bookingCount: 0,
    refundedCount: 0,
    createdAt: iso(-5),
    updatedAt: iso(-1),
    tiers: [tier()],
    ...over,
});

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
        role: "admin", // admin | customer | none
        csrf: "tok-1",
        events: new Map(),
        log: [], // { key, body, csrf }
        force: {}, // "METHOD /path" -> { result: [status, data] | "network", once }
        gates: {}, // "METHOD /path" -> { promise, once }
        count: (key) => server.log.filter((entry) => entry.key === key).length,
        bodies: (key) => server.log.filter((entry) => entry.key === key).map((e) => e.body),
        add: (event) => server.events.set(event.id, event),
    };
    return server;
}

const view = (event) => ({ ...event });

// The server's checks on a PATCH body, written out again for the double (eventPatch.dto.ts,
// tierInput.dto.ts, event.model.ts). Only what these tests send.
function patchErrors(body) {
    const errors = {};
    if (typeof body.title === "string" && body.title.trim().length > 120) {
        errors.title = "Use 120 characters or fewer.";
    }
    if (typeof body.headliner === "string" && body.headliner.trim().length > 80) {
        errors.headliner = "Use 80 characters or fewer.";
    }
    if (typeof body.city === "string" && body.city.trim().length > 60) {
        errors.city = "Use 60 characters or fewer.";
    }
    if (
        body.category &&
        !["P-Pop", "OPM", "Bands", "Comedy", "Festivals"].includes(body.category)
    ) {
        errors.category = "Choose one of: P-Pop, OPM, Bands, Comedy, Festivals.";
    }
    if (Array.isArray(body.tiers)) {
        if (body.tiers.length > 5) errors.tiers = "Use 5 tiers or fewer.";
        body.tiers.forEach((t, index) => {
            if (t.type !== "enquire" && t.quantity > 100000) {
                errors[`tiers.${index}.quantity`] = "Quantity must be 100,000 or fewer.";
            }
        });
    }
    return errors;
}

function handle(server, config) {
    const method = String(config.method).toUpperCase();
    const path = String(config.url).split("?")[0];
    const body = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
    // Signed out, the server still hands out an anonymous token.
    if (path === "/auth/csrf") return answer(config, 200, { token: server.csrf });
    // The CSRF check runs for every write before the router.
    if (method !== "GET" && config.headers.get("X-CSRF-Token") !== server.csrf) {
        return answer(config, 403, { message: CSRF_MESSAGE });
    }
    if (server.role === "none") return answer(config, 401, { message: "Sign in required." });
    if (server.role !== "admin") return answer(config, 403, { message: "Administrators only." });
    if (method === "GET" && path === "/admin/events") {
        const all = [...server.events.values()];
        const count = (status) => all.filter((e) => e.status === status).length;
        return answer(config, 200, {
            items: all.map(view),
            page: 1,
            pageSize: 12,
            total: all.length,
            totalPages: 1,
            counts: {
                all: all.length,
                draft: count("draft"),
                on_sale: count("on_sale"),
                past: count("past"),
                cancelled: count("cancelled"),
            },
        });
    }
    if (method === "POST" && path === "/admin/events") {
        const event = adminEvent(90, { id: hex(90), title: "", status: "draft", tiers: [] });
        server.add(event);
        return answer(config, 201, { event: view(event) });
    }
    if (method === "GET" && path === "/admin/events/pick") {
        const picked = [...server.events.values()].find((e) => e.pick);
        return answer(config, 200, {
            event: picked ? { id: picked.id, title: picked.title } : null,
        });
    }
    const one = /^\/admin\/events\/([^/]+)(?:\/(publish|cancel))?$/.exec(path);
    if (!one) return answer(config, 404, { message: "Not found." });
    const event = server.events.get(decodeURIComponent(one[1]));
    if (!event) return answer(config, 404, { message: "Event not found." });
    if (method === "GET" && !one[2]) return answer(config, 200, { event: view(event) });
    if (method === "PATCH" && !one[2]) {
        const errors = patchErrors(body);
        if (Object.keys(errors).length) {
            return answer(config, 422, { message: "Check the highlighted fields.", errors });
        }
        if (event.status === "cancelled") {
            return answer(config, 409, { message: "A cancelled event cannot be changed." });
        }
        Object.assign(event, body, { updatedAt: new Date().toISOString() });
        return answer(config, 200, { event: view(event) });
    }
    if (method === "POST" && one[2] === "publish") {
        if (event.status === "cancelled") {
            return answer(config, 409, { message: "A cancelled event cannot be published." });
        }
        if (!event.city) {
            return answer(config, 422, {
                message: "This event is not ready to publish.",
                problems: ["Add the city."],
            });
        }
        event.status = "on_sale";
        return answer(config, 200, { event: view(event) });
    }
    if (method === "POST" && one[2] === "cancel") {
        if (event.status === "cancelled") {
            return answer(config, 409, { message: "This event is already cancelled." });
        }
        event.status = "cancelled";
        event.refundedCount = event.bookingCount;
        event.refunded = false; // started, not confirmed by the provider
        return answer(config, 200, { event: view(event), refundedCount: event.refundedCount });
    }
    return answer(config, 404, { message: "Not found." });
}

let server;
let app;
let pages;
const mounted = [];

beforeEach(async () => {
    mocks.calls = 0;
    mocks.success.length = 0;
    mocks.error.length = 0;
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.resetModules();
    server = createServer();
    const [apiModule, pinia, routerModule, vueRouter, edit, list] = await Promise.all([
        import("../src/api.js"),
        import("pinia"),
        import("../src/router/index.js"),
        import("vue-router"),
        import("../src/pages/admin/AdminEventEditPage.vue"),
        import("../src/pages/admin/AdminEventsPage.vue"),
    ]);
    pinia.setActivePinia(pinia.createPinia());
    apiModule.api.defaults.adapter = async (config) => {
        const key = `${String(config.method).toUpperCase()} ${String(config.url).split("?")[0]}`;
        const raw = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
        server.log.push({ key, body: raw, csrf: config.headers?.get?.("X-CSRF-Token") });
        const forced = server.force[key];
        if (forced) {
            if (forced.once) delete server.force[key];
            if (forced.result === "network") {
                throw new AxiosError("Network Error", "ERR_NETWORK", config);
            }
        }
        let result;
        let failure;
        try {
            result = forced ? answer(config, ...forced.result) : handle(server, config);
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
    pages = { Edit: edit.default, List: list.default };
    const store = pinia.createPinia();
    app = {
        ...apiModule,
        pinia: store,
        makeRouter: () =>
            vueRouter.createRouter({
                history: vueRouter.createMemoryHistory(),
                routes: routerModule.routes,
            }),
    };
    pinia.setActivePinia(store);
    server.add(adminEvent(1, { bookingCount: 3 }));
    server.add(adminEvent(2, { title: "Second show" }));
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.unstubAllEnvs();
});

function gate(key) {
    let open;
    const promise = new Promise((resolve) => {
        open = () => resolve();
    });
    server.gates[key] = { promise, once: true };
    return open;
}
const forceOnce = (key, status, data) => {
    server.force[key] = { result: [status, data], once: true };
};

async function openEdit(path, { settle = true } = {}) {
    const router = app.makeRouter();
    router.push(path);
    await router.isReady();
    const wrapper = mount(pages.Edit, {
        global: { plugins: [app.pinia, router] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    if (settle) await flushPromises();
    return { wrapper, router };
}
async function openList(path = "/admin/events") {
    const router = app.makeRouter();
    router.push(path);
    await router.isReady();
    const wrapper = mount(pages.List, {
        global: { plugins: [app.pinia, router] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    await flushPromises();
    return { wrapper, router };
}

const EDIT = (n, step = "details") => `/admin/events/${hex(n)}/${step}`;
const buttonText = (wrapper, text) => wrapper.findAll("button").find((b) => b.text() === text);
const click = async (wrapper, text) => {
    await buttonText(wrapper, text).trigger("click");
    await flushPromises();
};
const field = (wrapper, label) => {
    const found = wrapper.findAll("label").find((l) => l.text() === label);
    return wrapper.get(`#${found.attributes("for")}`);
};

describe("the organiser pages over the real transport", () => {
    it("uses the real adapter and reads the list envelope from the server", async () => {
        expect(app.useMocks).toBe(false);
        expect(app.api.defaults.withCredentials).toBe(true);
        const { wrapper } = await openList();
        expect(wrapper.findAll("[data-test=admin-event-row]")).toHaveLength(2);
        expect(wrapper.text()).toContain("2 events");
        expect(server.log.map((e) => e.key)).toEqual(["GET /admin/events"]);
    });

    it("shows the list loading first, and the empty state when the server has no events", async () => {
        server.events.clear();
        const router = app.makeRouter();
        router.push("/admin/events");
        await router.isReady();
        const wrapper = mount(pages.List, { global: { plugins: [app.pinia, router] } });
        mounted.push(wrapper);
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        await flushPromises();
        expect(wrapper.text()).toContain("Create your first event");
    });

    it("says a cancelled event's refunds were started, not that it is refunded", async () => {
        server.add(
            adminEvent(3, {
                title: "Gone",
                status: "cancelled",
                bookingCount: 5,
                refundedCount: 5,
                refunded: false,
            }),
        );
        server.add(
            adminEvent(4, {
                title: "Settled",
                status: "cancelled",
                refundedCount: 8,
                refunded: true,
            }),
        );
        server.add(adminEvent(5, { title: "Empty", status: "cancelled" }));
        const { wrapper } = await openList();
        const rowOf = (title) =>
            wrapper
                .findAll("[data-test=admin-event-row]")
                .find((row) => row.text().includes(title));
        expect(rowOf("Gone").text()).toContain("Refunds started");
        expect(rowOf("Gone").text()).not.toContain("Refunded");
        expect(rowOf("Settled").text()).toContain("Refunded");
        expect(rowOf("Empty").text()).not.toMatch(/Refund/);
    });

    it("an answer for an old search is dropped when a newer one is asked", async () => {
        const open = gate("GET /admin/events");
        const router = app.makeRouter();
        router.push("/admin/events");
        await router.isReady();
        const wrapper = mount(pages.List, { global: { plugins: [app.pinia, router] } });
        mounted.push(wrapper);
        // The first answer is held; a second request (status filter) answers at once.
        server.events.delete(hex(2));
        await router.push({ name: "AdminEvents", query: { status: "on_sale" } });
        await flushPromises();
        server.add(adminEvent(2, { title: "Second show" }));
        open();
        await flushPromises();
        expect(wrapper.findAll("[data-test=admin-event-row]")).toHaveLength(1);
        expect(server.count("GET /admin/events")).toBe(2);
    });

    it("401 on the list sends the user to sign in through the shared handler", async () => {
        server.role = "none";
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        await openList();
        expect(handler).toHaveBeenCalled();
    });

    it("403 on the list shows the server's sentence and no Try again", async () => {
        server.role = "customer";
        const { wrapper } = await openList();
        expect(wrapper.text()).toContain("We could not load the events");
        expect(wrapper.text()).toContain("Administrators only.");
        expect(buttonText(wrapper, "Try again")).toBeUndefined();
    });

    it("a server error on the list says to check the connection and can retry", async () => {
        forceOnce("GET /admin/events", 500, { message: "Boom." });
        const { wrapper } = await openList();
        expect(wrapper.text()).toContain("Check your connection and try again.");
        await click(wrapper, "Try again");
        expect(wrapper.findAll("[data-test=admin-event-row]")).toHaveLength(2);
    });
});

describe("the editor over the real transport", () => {
    it("loads the event and the pick, with the flat venue, city and category", async () => {
        const { wrapper } = await openEdit(EDIT(1));
        expect(wrapper.find(".state-loading").exists()).toBe(false);
        expect(field(wrapper, "Event title").element.value).toBe("Show 1");
        expect(field(wrapper, "Venue").element.value).toBe("Main Hall");
        expect(field(wrapper, "City").element.value).toBe("Quezon City");
        expect(field(wrapper, "Category").element.value).toBe("OPM");
        expect(server.log.map((e) => e.key).sort()).toEqual([
            `GET /admin/events/${hex(1)}`,
            "GET /admin/events/pick",
        ]);
    });

    it("shows loading first, 404 as missing, 5xx as a connection error that can retry", async () => {
        const { wrapper } = await openEdit(EDIT(1), { settle: false });
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        await flushPromises();
        const missing = await openEdit(EDIT(77));
        expect(missing.wrapper.text()).toContain("We could not find this event");
        forceOnce(`GET /admin/events/${hex(1)}`, 500, { message: "Boom." });
        const broken = await openEdit(EDIT(1));
        expect(broken.wrapper.text()).toContain("Check your connection and try again.");
        await click(broken.wrapper, "Try again");
        expect(field(broken.wrapper, "Event title").element.value).toBe("Show 1");
    });

    it("401 on load goes to the sign-in handler; 403 says what the server said", async () => {
        server.role = "none";
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        await openEdit(EDIT(1));
        expect(handler).toHaveBeenCalled();
        server.role = "customer";
        const { wrapper } = await openEdit(EDIT(1));
        expect(wrapper.text()).toContain("Administrators only.");
        expect(buttonText(wrapper, "Try again")).toBeUndefined();
    });

    it("saves with the CSRF token and sends flat fields only", async () => {
        const { wrapper } = await openEdit(EDIT(1));
        await field(wrapper, "City").setValue("Pasay");
        await field(wrapper, "Category").setValue("Bands");
        await click(wrapper, "Save draft");
        const patch = server.log.find((e) => e.key === `PATCH /admin/events/${hex(1)}`);
        expect(patch.csrf).toBe("tok-1");
        expect(patch.body).toMatchObject({ venue: "Main Hall", city: "Pasay", category: "Bands" });
        expect(typeof patch.body.venue).toBe("string");
        expect(patch.body).not.toHaveProperty("venueName");
        expect(patch.body).not.toHaveProperty("venueAddress");
        expect(patch.body).not.toHaveProperty("venueDetail");
        expect(mocks.success).toContain("Draft saved");
        expect(server.events.get(hex(1)).city).toBe("Pasay");
    });

    it("the server's 422 shows under the field even though the client let the text go", async () => {
        const { wrapper } = await openEdit(EDIT(1));
        await field(wrapper, "Headliner").setValue("x".repeat(81));
        await click(wrapper, "Save draft");
        expect(wrapper.text()).toContain("Use 80 characters or fewer.");
        expect(mocks.error).toEqual(["Check the highlighted fields."]);
        expect(server.events.get(hex(1)).headliner).toBe("");
    });

    it("a saved list of six tiers is refused by the server and shown as a problem", async () => {
        const six = ["a", "b", "c", "d", "e", "f"].map((id) => tier({ id, name: id }));
        server.add(adminEvent(6, { tiers: six }));
        const { wrapper } = await openEdit(EDIT(6, "tickets"));
        expect(wrapper.get("[data-test=add-tier]").attributes("disabled")).toBeDefined();
        await click(wrapper, "Save draft");
        expect(server.count(`PATCH /admin/events/${hex(6)}`)).toBe(1);
        expect(wrapper.get(".edit-problems").text()).toContain("Use 5 tiers or fewer.");
        expect(mocks.error).toEqual(["Check the highlighted fields."]);
    });

    it("a tier quantity over 100,000 is shown on that tier from the server's key", async () => {
        const { wrapper } = await openEdit(EDIT(1, "tickets"));
        await wrapper.get("[data-test=tier] button.tier-toggle").trigger("click");
        await field(wrapper, "Quantity").setValue("100001");
        await click(wrapper, "Save draft");
        expect(wrapper.text()).toContain("Quantity must be 100,000 or fewer.");
    });

    it("401 on save goes to the sign-in handler and shows no connection toast", async () => {
        const { wrapper } = await openEdit(EDIT(1));
        // A first save fetches the CSRF token; the session then ends under the open tab.
        await click(wrapper, "Save draft");
        mocks.success.length = 0;
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        server.role = "none";
        await field(wrapper, "Event title").setValue("Changed");
        await click(wrapper, "Save draft");
        expect(handler).toHaveBeenCalled();
        expect(mocks.error).toEqual([]);
        expect(mocks.success).toEqual([]);
    });

    it("403 on save shows the server's sentence, not the connection text", async () => {
        const { wrapper } = await openEdit(EDIT(1));
        server.role = "customer";
        await click(wrapper, "Save draft");
        expect(mocks.error).toEqual(["Administrators only."]);
    });

    it("no answer at all says to check the connection", async () => {
        const { wrapper } = await openEdit(EDIT(1));
        server.force[`PATCH /admin/events/${hex(1)}`] = { result: "network", once: true };
        await click(wrapper, "Save draft");
        expect(mocks.error).toEqual(["We could not save. Check your connection and try again."]);
    });

    it("a late save answer is ignored after the user moved to another event", async () => {
        const { wrapper, router } = await openEdit(EDIT(1));
        await field(wrapper, "Event title").setValue("Edited one");
        const open = gate(`PATCH /admin/events/${hex(1)}`);
        await buttonText(wrapper, "Save draft").trigger("click");
        await router.push(EDIT(2));
        await flushPromises();
        expect(field(wrapper, "Event title").element.value).toBe("Second show");
        open();
        await flushPromises();
        // The page still shows the second event, and said nothing about the first one's save.
        expect(field(wrapper, "Event title").element.value).toBe("Second show");
        expect(mocks.success).toEqual([]);
        expect(server.events.get(hex(1)).title).toBe("Edited one");
    });

    it("a late load answer is ignored after the user moved to another event", async () => {
        const open = gate(`GET /admin/events/${hex(1)}`);
        const { wrapper, router } = await openEdit(EDIT(1), { settle: false });
        await router.push(EDIT(2));
        await flushPromises();
        expect(field(wrapper, "Event title").element.value).toBe("Second show");
        open();
        await flushPromises();
        expect(field(wrapper, "Event title").element.value).toBe("Second show");
    });

    it("publish stays off while the city is missing, so the server is not asked", async () => {
        server.add(adminEvent(7, { status: "draft", city: "" }));
        const { wrapper } = await openEdit(EDIT(7, "publish"));
        expect(buttonText(wrapper, "Publish event").attributes("disabled")).toBeDefined();
        expect(server.count(`POST /admin/events/${hex(7)}/publish`)).toBe(0);
    });

    it("publish: a 422 from the server lists its problems", async () => {
        server.add(adminEvent(8, { status: "draft" }));
        const { wrapper } = await openEdit(EDIT(8, "publish"));
        forceOnce(`POST /admin/events/${hex(8)}/publish`, 422, {
            message: "This event is not ready to publish.",
            problems: ["Add the city."],
        });
        await click(wrapper, "Publish event");
        expect(wrapper.get(".edit-problems").text()).toContain("Add the city.");
        expect(mocks.error).toContain("The event could not be published.");
        expect(server.events.get(hex(8)).status).toBe("draft");
    });

    it("publish: a 409 shows the server's sentence", async () => {
        server.add(adminEvent(8, { status: "draft" }));
        const { wrapper } = await openEdit(EDIT(8, "publish"));
        forceOnce(`POST /admin/events/${hex(8)}/publish`, 409, {
            message: "A cancelled event cannot be published.",
        });
        await click(wrapper, "Publish event");
        expect(mocks.error).toEqual(["A cancelled event cannot be published."]);
    });

    it("publishes a ready draft and goes back to the list", async () => {
        server.add(adminEvent(8, { status: "draft" }));
        const { wrapper, router } = await openEdit(EDIT(8, "publish"));
        await click(wrapper, "Publish event");
        expect(server.events.get(hex(8)).status).toBe("on_sale");
        expect(router.currentRoute.value.name).toBe("AdminEvents");
    });

    it("cancel: asks, posts with the token, says refunds were started and nothing more", async () => {
        const { wrapper } = await openEdit(EDIT(1));
        await click(wrapper, "Cancel event");
        const dialog = wrapper.get("[role=dialog]");
        expect(dialog.text()).toContain("The system starts a refund for each of 3 bookings.");
        const confirm = dialog.findAll("button").find((b) => b.text() === "Cancel event");
        await confirm.trigger("click");
        await flushPromises();
        const post = server.log.find((e) => e.key === `POST /admin/events/${hex(1)}/cancel`);
        expect(post.csrf).toBe("tok-1");
        expect(wrapper.get("[data-test=cancelled-banner]").text()).toContain(
            "Refunds started for 3 bookings.",
        );
        expect(wrapper.text()).not.toMatch(/was refunded|every booking was refunded/i);
        expect(mocks.success).toEqual(["Event cancelled. Refunds started for 3 bookings."]);
    });

    it("cancel twice: the second answer is 409 and its sentence shows in the dialog", async () => {
        const { wrapper } = await openEdit(EDIT(1));
        server.events.get(hex(1)).status = "cancelled";
        await click(wrapper, "Cancel event");
        const confirm = wrapper
            .get("[role=dialog]")
            .findAll("button")
            .find((b) => b.text() === "Cancel event");
        await confirm.trigger("click");
        await flushPromises();
        expect(wrapper.get("[role=dialog] [role=alert]").text()).toBe(
            "This event is already cancelled.",
        );
    });

    it("a late cancel answer is ignored after the user moved to another event", async () => {
        const { wrapper, router } = await openEdit(EDIT(1));
        await click(wrapper, "Cancel event");
        const open = gate(`POST /admin/events/${hex(1)}/cancel`);
        const confirm = wrapper
            .get("[role=dialog]")
            .findAll("button")
            .find((b) => b.text() === "Cancel event");
        await confirm.trigger("click");
        await router.push(EDIT(2));
        await flushPromises();
        open();
        await flushPromises();
        expect(wrapper.find("[data-test=cancelled-banner]").exists()).toBe(false);
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(mocks.success).toEqual([]);
        expect(server.events.get(hex(1)).status).toBe("cancelled");
    });

    it("creates a draft with POST /admin/events and opens its first step", async () => {
        const NewPage = (await import("../src/pages/admin/AdminEventNewPage.vue")).default;
        const router = app.makeRouter();
        router.push("/admin/events/new");
        await router.isReady();
        const wrapper = mount(NewPage, { global: { plugins: [app.pinia, router] } });
        mounted.push(wrapper);
        await flushPromises();
        expect(server.log.find((e) => e.key === "POST /admin/events").csrf).toBe("tok-1");
        expect(router.currentRoute.value.params).toMatchObject({ id: hex(90), step: "details" });
    });
});
