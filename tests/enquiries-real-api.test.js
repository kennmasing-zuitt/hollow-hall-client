import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The Skybox enquiry page over the real-API transport (VITE_USE_MOCKS=false) against a test double
// of the server's HTTP layer (hollow-hall-server v1.3.0: GET /events/:id, GET /account/profile,
// POST /enquiries with the cookie session and the CSRF token). The mock adapter is replaced by one
// that counts and throws: every test ends by asserting it was never asked to handle a request.
const mocks = vi.hoisted(() => ({ calls: 0, toasts: [] }));
vi.mock("../src/mocks/adapter.js", () => ({
    mockAdapter: () => {
        mocks.calls += 1;
        throw new Error("The mock adapter handled a request in real-API mode.");
    },
    expireMockSession: () => {
        mocks.calls += 1;
    },
}));
// A toast never marks a send. Anything the page shows through it is recorded here.
vi.mock("../src/lib/notify.js", () => ({
    notify: () => ({
        success: (message) => mocks.toasts.push(message),
        error: (message) => mocks.toasts.push(message),
        open: ({ message }) => mocks.toasts.push(message),
    }),
}));

const CSRF_MESSAGE = "Invalid CSRF token.";
const RATE_MESSAGE = "Too many enquiries. Try again in an hour.";
const NOT_BY_ENQUIRY = "This ticket type is not taken by enquiry.";
const MOBILE_MESSAGE = "Enter a Philippine mobile number, for example 0917 555 0142.";
const DAY = 24 * 60 * 60 * 1000;
const iso = (days, hour = 12) => {
    const day = new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
    return `${day}T${String(hour).padStart(2, "0")}:00:00.000Z`;
};
const hex = (n) => `65f0000000000000000000${String(n).padStart(2, "0")}`;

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
const skybox = () =>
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
    });
const serverEvent = (n, title) => ({
    id: hex(n),
    title,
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
    tiers: [tier(), skybox()],
});
const EVENTS = [serverEvent(1, "Wakas at Simula"), serverEvent(2, "Second Night")];
const PATH = `/events/${hex(1)}/enquire/t-sky`;
const OTHER_PATH = `/events/${hex(2)}/enquire/t-sky`;

const USER = { id: "u1", name: "Ana Reyes", email: "ana@example.com", role: "customer" };

// The server's mobile rule (users/db/mobile.ts), written out again so the double does not share
// code with the client.
function storedMobile(input) {
    const compact = input.trim().replace(/[\s-]/g, "");
    const stored = /^09\d{9}$/.test(compact) ? `+63${compact.slice(1)}` : compact;
    return /^\+639\d{9}$/.test(stored) ? stored : null;
}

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
        profileMobile: "+639175550142",
        sessions: new Map(), // sid -> { csrf }
        cookie: null,
        created: [], // enquiries stored, newest last
        counter: 79, // the day's last counter; the next ref is counter + 1
        log: [], // { key, body, csrf }
        force: {}, // "METHOD /path" -> { result: [status, data] | "network", once }
        gates: {}, // "METHOD /path" -> { promise, once }
        signIn() {
            server.cookie = "sid-1";
            server.sessions.set(server.cookie, { csrf: "tok-1" });
        },
        expire: () => server.sessions.delete(server.cookie),
        rotateToken: () => (server.sessions.get(server.cookie).csrf = "tok-2"),
        count: (key) => server.log.filter((entry) => entry.key === key).length,
        bodies: (key) => server.log.filter((entry) => entry.key === key).map((e) => e.body),
    };
    return server;
}

// What the server does with a POST /enquiries body (enquiryInput.dto.ts, createEnquiry.ts).
function createEnquiry(server, config, body) {
    const errors = {};
    const event = EVENTS.find((e) => e.id === body.eventId);
    if (!event) return answer(config, 404, { message: "Event not found." });
    if (!Number.isInteger(body.partySize) || body.partySize < 1) {
        errors.partySize = "Choose at least 1 guest.";
    }
    if (!["friends", "company", "other"].includes(body.occasion)) {
        errors.occasion = "Choose who the box is for.";
    }
    const mobile = typeof body.mobile === "string" ? storedMobile(body.mobile) : null;
    if (!mobile) errors.mobile = MOBILE_MESSAGE;
    if ((body.company ?? "").trim().length > 80) errors.company = "Use 80 characters or fewer.";
    if ((body.notes ?? "").trim().length > 500) errors.notes = "Use 500 characters or fewer.";
    const found = event.tiers.find((t) => t.id === body.tierId);
    if (!found || !found.onRequest) return answer(config, 409, { message: NOT_BY_ENQUIRY });
    if (!errors.partySize && body.partySize > (found.maxParty ?? 8)) {
        errors.partySize = `Choose between 1 and ${found.maxParty ?? 8} guests.`;
    }
    if (Object.keys(errors).length) {
        return answer(config, 422, { message: "Check the highlighted fields.", errors });
    }
    server.counter += 1;
    const day = new Date().toISOString().slice(2, 10).replaceAll("-", "");
    const enquiry = {
        ref: `HHE-${day}-${String(server.counter).padStart(4, "0")}`,
        eventId: event.id,
        tierId: found.id,
        tierName: found.name,
        partySize: body.partySize,
        occasion: body.occasion,
        company: (body.company ?? "").trim(),
        mobile,
        notes: (body.notes ?? "").trim(),
        newsOptIn: body.newsOptIn === true,
        status: "new",
        createdAt: new Date().toISOString(),
        name: USER.name,
        email: USER.email,
        replies: [],
    };
    server.created.push(enquiry);
    return answer(config, 201, { enquiry });
}

function handle(server, config) {
    const method = String(config.method).toUpperCase();
    const path = String(config.url).split("?")[0];
    const body = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
    const event = /^\/events\/([^/]+)$/.exec(path);
    if (method === "GET" && event) {
        const found = EVENTS.find((e) => e.id === decodeURIComponent(event[1]));
        return found
            ? answer(config, 200, found)
            : answer(config, 404, { message: "Event not found." });
    }
    const session = config.withCredentials ? server.sessions.get(server.cookie) : undefined;
    if (path === "/auth/csrf") {
        if (!session) return answer(config, 401, { message: "Sign in required." });
        return answer(config, 200, { token: session.csrf });
    }
    if (!session) return answer(config, 401, { message: "Sign in required." });
    if (method === "GET" && path === "/account/profile") {
        return answer(config, 200, {
            profile: {
                firstName: "Ana",
                lastName: "Reyes",
                email: USER.email,
                mobile: server.profileMobile,
                city: "",
                memberSince: "2026-11-04T02:00:00.000Z",
            },
        });
    }
    if (method !== "GET") {
        const sent = config.headers.get("X-CSRF-Token");
        if (!sent || sent !== session.csrf) return answer(config, 403, { message: CSRF_MESSAGE });
    }
    if (method === "POST" && path === "/enquiries") return createEnquiry(server, config, body);
    return answer(config, 404, { message: "Not found." });
}

let server;
let app;
let EnquiryPage;
const mounted = [];

beforeEach(async () => {
    mocks.calls = 0;
    mocks.toasts.length = 0;
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.resetModules();
    server = createServer();
    const [apiModule, pinia, routerModule, vueRouter, page, storeModule] = await Promise.all([
        import("../src/api.js"),
        import("pinia"),
        import("../src/router/index.js"),
        import("vue-router"),
        import("../src/pages/account/EnquiryPage.vue"),
        import("../src/mods/auth/auth.store.js"),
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
    EnquiryPage = page.default;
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
    storeModule.useAuthStore().user = USER;
    server.signIn();
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.unstubAllEnvs();
});

// Hold the answer to `key` until the returned function is called (only the next request).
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

async function openAt(path = PATH, { settle = true } = {}) {
    const router = app.makeRouter();
    router.push(path);
    await router.isReady();
    const wrapper = mount(EnquiryPage, {
        global: { plugins: [app.pinia, router] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    if (settle) await flushPromises();
    return { wrapper, router };
}

const fill = async (wrapper, mobile = "0917 555 0142") => {
    await wrapper.get("#enquiry-mobile").setValue(mobile);
};
const submit = async (wrapper) => {
    await wrapper.get("form").trigger("submit");
    await flushPromises();
};
const formError = (wrapper) => wrapper.find("[role=alert]");

describe("enquiry page over the real transport", () => {
    it("uses the real adapter, sends cookies and asks for nothing but the event and profile", async () => {
        expect(app.useMocks).toBe(false);
        expect(app.api.defaults.withCredentials).toBe(true);
        const { wrapper } = await openAt();
        expect(wrapper.get("h1").text()).toBe("Enquire about a Skybox");
        expect(server.log.map((entry) => entry.key).sort()).toEqual([
            "GET /account/profile",
            `GET /events/${hex(1)}`,
        ]);
    });

    it("shows loading first", async () => {
        const { wrapper } = await openAt(PATH, { settle: false });
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(false);
    });

    it("fills the mobile number from the profile as the server stores it", async () => {
        const { wrapper } = await openAt();
        expect(wrapper.get("#enquiry-mobile").element.value).toBe("+639175550142");
    });

    it("leaves the mobile empty, and still works, when the profile call fails", async () => {
        server.force["GET /account/profile"] = { result: [500, { message: "No." }] };
        const { wrapper } = await openAt();
        expect(wrapper.get("#enquiry-mobile").element.value).toBe("");
        expect(wrapper.find("form").exists()).toBe(true);
    });
});

describe("a send over the real transport", () => {
    it("posts the typed mobile with the CSRF token and shows the ref and stored mobile from the 201", async () => {
        const { wrapper } = await openAt();
        await fill(wrapper, "0917 555 0142");
        await wrapper.get("input[value=friends]").setValue(true);
        await wrapper.get("#enquiry-company").setValue("  Masing Studio ");
        await wrapper.get("textarea").setValue("Birthday for the team.");
        await submit(wrapper);

        const [sent] = server.bodies("POST /enquiries");
        expect(sent).toEqual({
            eventId: hex(1),
            tierId: "t-sky",
            partySize: 6,
            occasion: "friends",
            company: "Masing Studio",
            mobile: "0917 555 0142",
            notes: "Birthday for the team.",
            newsOptIn: false,
        });
        const post = server.log.find((entry) => entry.key === "POST /enquiries");
        expect(post.csrf).toBe("tok-1");

        const [stored] = server.created;
        expect(stored.mobile).toBe("+639175550142");
        const ref = wrapper.get("[data-test=enquiry-ref]").text();
        expect(ref).toContain(stored.ref);
        expect(ref).toMatch(/REF HHE-\d{6}-\d{4,} · SKYBOX · 6 GUESTS/);
        expect(wrapper.get("[data-test=enquiry-mobile]").text()).toBe("MOBILE +639175550142");
        expect(wrapper.text()).toContain("They reply by email to ana@example.com");
        expect(wrapper.find("form").exists()).toBe(false);
        expect(mocks.toasts).toEqual([]);
    });

    it("shows a ref of five digits as the server sent it", async () => {
        server.counter = 9999;
        const { wrapper } = await openAt();
        await fill(wrapper);
        await submit(wrapper);
        expect(wrapper.get("[data-test=enquiry-ref]").text()).toMatch(/REF HHE-\d{6}-10000 /);
    });

    it("sends nothing and shows the field error for a bad mobile, a long company and a long note", async () => {
        const { wrapper } = await openAt();
        await fill(wrapper, "+1 202 555 0142");
        await wrapper.get("#enquiry-company").setValue("a".repeat(81));
        await wrapper.get("#enquiry-notes").setValue("a".repeat(501));
        await submit(wrapper);
        expect(wrapper.get("#enquiry-mobile-error").text()).toBe(MOBILE_MESSAGE);
        expect(wrapper.get("#enquiry-company-error").text()).toBe("Use 80 characters or fewer.");
        expect(wrapper.get("#enquiry-notes-error").text()).toBe("Use 500 characters or fewer.");
        expect(server.count("POST /enquiries")).toBe(0);
    });

    it("shows each field the server refused (422) and keeps the form", async () => {
        const { wrapper } = await openAt();
        await fill(wrapper);
        forceOnce("POST /enquiries", 422, {
            message: "Check the highlighted fields.",
            errors: {
                mobile: MOBILE_MESSAGE,
                company: "Use 80 characters or fewer.",
                notes: "Use 500 characters or fewer.",
                partySize: "Choose between 1 and 6 guests.",
            },
        });
        await submit(wrapper);
        expect(wrapper.get("#enquiry-mobile-error").text()).toBe(MOBILE_MESSAGE);
        expect(wrapper.get("#enquiry-company-error").text()).toBe("Use 80 characters or fewer.");
        expect(wrapper.get("#enquiry-notes-error").text()).toBe("Use 500 characters or fewer.");
        expect(wrapper.find("form").exists()).toBe(true);
        expect(wrapper.find("[data-test=enquiry-ref]").exists()).toBe(false);
        expect(mocks.toasts).toEqual([]);
        // Fix it and send again: the old errors are gone and one enquiry exists.
        await submit(wrapper);
        expect(wrapper.find("#enquiry-mobile-error").exists()).toBe(false);
        expect(server.created).toHaveLength(1);
    });

    it("shows the server's message under the button for a 422 without field errors", async () => {
        const { wrapper } = await openAt();
        await fill(wrapper);
        forceOnce("POST /enquiries", 422, { message: "Check the highlighted fields." });
        await submit(wrapper);
        expect(formError(wrapper).text()).toBe("Check the highlighted fields.");
        expect(wrapper.find("form").exists()).toBe(true);
    });

    it("says no enquiry for this ticket after a 404 or a 409", async () => {
        for (const [status, message] of [
            [404, "Event not found."],
            [409, NOT_BY_ENQUIRY],
        ]) {
            const { wrapper } = await openAt();
            await fill(wrapper);
            forceOnce("POST /enquiries", status, { message });
            await submit(wrapper);
            expect(wrapper.get("h1").text()).toBe("No enquiry for this ticket");
            expect(wrapper.find("form").exists()).toBe(false);
        }
    });

    it("shows the server's rate-limit message under the button, not as a toast", async () => {
        const { wrapper } = await openAt();
        await fill(wrapper);
        forceOnce("POST /enquiries", 429, { message: RATE_MESSAGE });
        await submit(wrapper);
        expect(formError(wrapper).text()).toBe(RATE_MESSAGE);
        expect(wrapper.find("form").exists()).toBe(true);
        expect(wrapper.get("button[type=submit]").attributes("disabled")).toBeUndefined();
        expect(mocks.toasts).toEqual([]);
        expect(server.created).toHaveLength(0);
    });

    it("leaves a 401 to the API client: the handler runs and nothing is marked sent", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        const { wrapper } = await openAt();
        await app.fetchCsrf();
        server.expire();
        await fill(wrapper);
        await submit(wrapper);
        expect(handler).toHaveBeenCalledTimes(1);
        expect(wrapper.find("[data-test=enquiry-ref]").exists()).toBe(false);
        expect(formError(wrapper).exists()).toBe(false);
        expect(mocks.toasts).toEqual([]);
        expect(server.created).toHaveLength(0);
    });

    it("answers a 403 that is not about the CSRF token with a general message and keeps the form", async () => {
        const { wrapper } = await openAt();
        await fill(wrapper);
        forceOnce("POST /enquiries", 403, { message: "Forbidden." });
        await submit(wrapper);
        expect(formError(wrapper).text()).toBe("We could not send your enquiry. Try again.");
        expect(wrapper.get("#enquiry-mobile").element.value).toBe("0917 555 0142");
        expect(wrapper.find("[data-test=enquiry-ref]").exists()).toBe(false);
        expect(server.count("POST /enquiries")).toBe(1);
        expect(mocks.toasts).toEqual([]);
    });

    it("retries a CSRF 403 once with a fresh token and makes exactly one enquiry", async () => {
        const { wrapper } = await openAt();
        await app.fetchCsrf();
        server.rotateToken();
        await fill(wrapper);
        await submit(wrapper);
        const posts = server.log.filter((entry) => entry.key === "POST /enquiries");
        expect(posts.map((entry) => entry.csrf)).toEqual(["tok-1", "tok-2"]);
        expect(server.created).toHaveLength(1);
        expect(wrapper.find("[data-test=enquiry-ref]").exists()).toBe(true);
    });

    it("shows a general message when the network is down, then sends once the network is back", async () => {
        const { wrapper } = await openAt();
        await fill(wrapper);
        server.force["POST /enquiries"] = { result: "network", once: true };
        await submit(wrapper);
        expect(formError(wrapper).text()).toBe("We could not send your enquiry. Try again.");
        await submit(wrapper);
        expect(wrapper.find("[data-test=enquiry-ref]").exists()).toBe(true);
        expect(server.created).toHaveLength(1);
    });

    it("sends one enquiry for a double click and for Enter plus click", async () => {
        const { wrapper } = await openAt();
        await fill(wrapper);
        const open = gate("POST /enquiries");
        const form = wrapper.get("form");
        // Two events in the same tick: the form has not re-rendered as busy yet.
        form.element.dispatchEvent(new Event("submit", { cancelable: true }));
        form.element.dispatchEvent(new Event("submit", { cancelable: true }));
        await flushPromises();
        await wrapper.get("button[type=submit]").trigger("click");
        await form.trigger("submit");
        expect(wrapper.get("button[type=submit]").text()).toBe("Sending");
        open();
        await flushPromises();
        expect(server.count("POST /enquiries")).toBe(1);
        expect(server.created).toHaveLength(1);
        expect(wrapper.find("[data-test=enquiry-ref]").exists()).toBe(true);
    });

    it("lets the user send again after a failure, one request each", async () => {
        const { wrapper } = await openAt();
        await fill(wrapper);
        forceOnce("POST /enquiries", 429, { message: RATE_MESSAGE });
        await submit(wrapper);
        await submit(wrapper);
        expect(server.count("POST /enquiries")).toBe(2);
        expect(server.created).toHaveLength(1);
        expect(formError(wrapper).exists()).toBe(false);
    });
});

describe("late answers", () => {
    it("ignores a 201 that arrives after the page was left", async () => {
        const { wrapper } = await openAt();
        await fill(wrapper);
        const open = gate("POST /enquiries");
        await wrapper.get("form").trigger("submit");
        wrapper.unmount();
        mounted.splice(mounted.indexOf(wrapper), 1);
        open();
        await flushPromises();
        expect(document.body.textContent).not.toContain("Enquiry sent");
        expect(mocks.toasts).toEqual([]);
        // The server did store it: the screen just has nobody to tell.
        expect(server.created).toHaveLength(1);
    });

    it("ignores an answer for a page that was replaced, and frees the new form", async () => {
        const { wrapper, router } = await openAt();
        await fill(wrapper);
        const open = gate("POST /enquiries");
        await wrapper.get("form").trigger("submit");
        await router.push(OTHER_PATH);
        await flushPromises();
        open();
        await flushPromises();
        expect(wrapper.find("[data-test=enquiry-ref]").exists()).toBe(false);
        expect(wrapper.find("form").exists()).toBe(true);
        expect(wrapper.get("button[type=submit]").attributes("disabled")).toBeUndefined();
        // The new page can send its own enquiry.
        await fill(wrapper);
        await submit(wrapper);
        expect(server.created.map((e) => e.eventId)).toEqual([hex(1), hex(2)]);
        expect(wrapper.find("[data-test=enquiry-ref]").exists()).toBe(true);
    });
});

describe("loading states", () => {
    it("shows an error with retry when the event fails (500), then the form", async () => {
        server.force[`GET /events/${hex(1)}`] = {
            result: [500, { message: "Something went wrong." }],
            once: true,
        };
        const { wrapper } = await openAt();
        expect(wrapper.find(".state-error").exists()).toBe(true);
        await wrapper.get(".state-error button").trigger("click");
        await flushPromises();
        expect(wrapper.find("form").exists()).toBe(true);
    });

    it("says there is no enquiry for a ticket that is not taken on request", async () => {
        const { wrapper } = await openAt(`/events/${hex(1)}/enquire/t-ga`);
        expect(wrapper.find("form").exists()).toBe(false);
        expect(wrapper.get("h1").text()).toBe("No enquiry for this ticket");
    });

    it("says there is no enquiry for an event the server does not know (404)", async () => {
        const { wrapper } = await openAt(`/events/${hex(9)}/enquire/t-sky`);
        expect(wrapper.get("h1").text()).toBe("No enquiry for this ticket");
    });

    it("never asks for a hold, a booking or a payment", async () => {
        const { wrapper } = await openAt();
        await fill(wrapper);
        await submit(wrapper);
        const keys = [...new Set(server.log.map((entry) => entry.key))];
        expect(keys.filter((key) => /hold|booking|pay/i.test(key))).toEqual([]);
        expect(keys).toContain("POST /enquiries");
    });
});
