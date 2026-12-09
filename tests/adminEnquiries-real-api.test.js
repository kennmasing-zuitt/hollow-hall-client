import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The organiser Enquiries page over the real-API transport (VITE_USE_MOCKS=false) against a test
// double of the server's HTTP layer (hollow-hall-server v1.3.0, src/mods/enquiries/rest/v1:
// admin-enquiries.routes.ts, adminListQuery.dto.ts, enquiryRef.dto.ts, replyInput.dto.ts,
// enquiry.dto.ts; service/replyToEnquiry.ts, listAdminEnquiries.ts). The mock adapter is
// replaced by one that counts and throws: every test ends by asserting it was never asked to
// handle a request.
const mocks = vi.hoisted(() => ({ calls: 0, success: [], error: [], info: [] }));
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
        open: (options) => mocks.info.push(options.message),
    }),
}));

const REF = /^HHE-\d{6}-\d{4,}$/;
const PAGE_SIZE = 12;
const NOT_SENT = "The reply is saved but the email was not sent. Try again.";

const ref = (n) => `HHE-261202-${String(1000 + n)}`;

// One enquiry as GET /admin/enquiries[/:ref] sends it (enquiry.dto.ts AdminEnquiryView).
function enquiry(n, over = {}) {
    return {
        ref: ref(n),
        eventId: "65f000000000000000000001",
        tierId: "skybox",
        tierName: "Skybox",
        partySize: 4,
        occasion: "friends",
        company: "",
        mobile: "+639175550123",
        notes: `Notes ${n}`,
        newsOptIn: false,
        status: "new",
        createdAt: new Date(Date.now() - n * 3600000).toISOString(),
        name: `Buyer ${n}`,
        email: `buyer${n}@example.com`,
        replies: [],
        event: {
            id: "65f000000000000000000001",
            title: "Show 1",
            startsAt: "2026-12-20T10:00:00.000Z",
            venue: "Main Hall",
        },
        ...over,
    };
}

const sentReply = (message, over = {}) => ({
    message,
    sentAt: "2026-12-02T06:05:00.000Z",
    by: "Hollow Hall Admin",
    toEmail: "buyer1@example.com",
    deliveryStatus: "sent",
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
    return {
        role: "admin", // admin | customer | none
        enquiries: [],
        mail: "ok", // ok | refuse (the mail server) | stay (a reply stays queued)
        log: [], // { key, params, body }
        force: {}, // "METHOD /path" -> { result: [status, data] | "network", once }
        gates: {}, // "METHOD /path" -> { promise, once }
        count: (key) => server.log.filter((entry) => entry.key === key).length,
        params: (key) => server.log.filter((entry) => entry.key === key).map((e) => e.params),
        bodies: (key) => server.log.filter((entry) => entry.key === key).map((e) => e.body),
    };
}

// adminListQuery.dto.ts: an empty value is "not set"; the first message of each field wins.
function readQuery(params) {
    const errors = {};
    const unset = (v) => v === undefined || v === "";
    if (!unset(params.status) && !["new", "replied"].includes(params.status)) {
        errors.status = "Choose a valid status.";
    }
    let page = 1;
    if (!unset(params.page)) {
        page = Number(params.page);
        if (!Number.isInteger(page)) errors.page = "Page must be a whole number.";
        else if (page < 1) errors.page = "Page must be 1 or more.";
    }
    return { errors, page };
}

const clone = (value) => JSON.parse(JSON.stringify(value));

// service/replyToEnquiry.ts: save as queued, send, then sent (and replied) or failed. The same
// text already sent is answered again (201); the same text queued is 409; 50 replies at most.
function reply(server, config, target, body) {
    const message = String(body?.message ?? "").trim();
    if (!message) {
        const text = "Write a reply before you send it.";
        return answer(config, 422, { message: text, errors: { message: text } });
    }
    if (message.length > 2000) {
        const text = "Use 2000 characters or fewer.";
        return answer(config, 422, { message: text, errors: { message: text } });
    }
    const same = target.replies.find((r) => r.message === message);
    if (same?.deliveryStatus === "sent") return answer(config, 201, { enquiry: clone(target) });
    if (same?.deliveryStatus === "queued") {
        return answer(config, 409, { message: "This reply is already being sent." });
    }
    if (!same && target.replies.length >= 50) {
        return answer(config, 409, { message: "This enquiry has too many replies." });
    }
    const entry = same ?? {
        message,
        sentAt: null,
        by: "Hollow Hall Admin",
        toEmail: target.email,
        deliveryStatus: "queued",
    };
    if (!same) target.replies.push(entry);
    if (server.mail === "stay") return answer(config, 201, { enquiry: clone(target) });
    if (server.mail === "refuse") {
        entry.deliveryStatus = "failed";
        return answer(config, 502, { message: NOT_SENT });
    }
    entry.deliveryStatus = "sent";
    entry.sentAt = new Date().toISOString();
    target.status = "replied";
    return answer(config, 201, { enquiry: clone(target) });
}

function handle(server, config) {
    const method = String(config.method).toUpperCase();
    const path = String(config.url).split("?")[0];
    const params = config.params ?? {};
    if (path === "/auth/csrf") return answer(config, 200, { token: "tok-1" });
    if (server.role === "none") return answer(config, 401, { message: "Sign in required." });
    if (server.role !== "admin") return answer(config, 403, { message: "Administrators only." });

    if (method === "GET" && path === "/admin/enquiries") {
        const { errors, page: wanted } = readQuery(params);
        if (Object.keys(errors).length) {
            return answer(config, 422, { message: "Check the highlighted fields.", errors });
        }
        const sorted = [...server.enquiries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const found = params.status ? sorted.filter((e) => e.status === params.status) : sorted;
        const totalPages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
        const page = Math.min(wanted, totalPages);
        const count = (status) => server.enquiries.filter((e) => e.status === status).length;
        return answer(config, 200, {
            items: clone(found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)),
            page,
            pageSize: PAGE_SIZE,
            total: found.length,
            totalPages,
            counts: { all: server.enquiries.length, new: count("new"), replied: count("replied") },
        });
    }
    const one = /^\/admin\/enquiries\/([^/]+)(\/replies)?$/.exec(path);
    if (one) {
        const wanted = decodeURIComponent(one[1]);
        const found = REF.test(wanted) ? server.enquiries.find((e) => e.ref === wanted) : null;
        if (!found) return answer(config, 404, { message: "Enquiry not found." });
        if (method === "GET" && !one[2]) return answer(config, 200, { enquiry: clone(found) });
        if (method === "POST" && one[2]) return reply(server, config, found, config.data);
    }
    return answer(config, 404, { message: "Not found." });
}

let server;
let app;
let Page;
const mounted = [];

beforeEach(async () => {
    mocks.calls = 0;
    mocks.success.length = 0;
    mocks.error.length = 0;
    mocks.info.length = 0;
    window.matchMedia = vi.fn((query) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }));
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.resetModules();
    server = createServer();
    const [apiModule, pinia, routerModule, vueRouter, page] = await Promise.all([
        import("../src/api.js"),
        import("pinia"),
        import("../src/router/index.js"),
        import("vue-router"),
        import("../src/pages/admin/AdminEnquiriesPage.vue"),
    ]);
    apiModule.api.defaults.adapter = async (config) => {
        const key = `${String(config.method).toUpperCase()} ${String(config.url).split("?")[0]}`;
        const body = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
        server.log.push({ key, params: config.params, body });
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
            result = forced
                ? answer(config, ...forced.result)
                : handle(server, { ...config, data: body });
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
    Page = page.default;
    const store = pinia.createPinia();
    pinia.setActivePinia(store);
    app = {
        ...apiModule,
        pinia: store,
        makeRouter: () =>
            vueRouter.createRouter({
                history: vueRouter.createMemoryHistory(),
                routes: routerModule.routes,
            }),
    };
    server.enquiries = [enquiry(1), enquiry(2), enquiry(3, { status: "replied" })];
    server.enquiries[2].replies = [sentReply("Earlier answer", { toEmail: "buyer3@example.com" })];
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.unstubAllEnvs();
    delete window.matchMedia;
});

// The next request for `key` waits until the returned function is called.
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

async function openPage(path = "/admin/enquiries", { settle = true } = {}) {
    const router = app.makeRouter();
    router.push(path);
    await router.isReady();
    const wrapper = mount(Page, {
        global: { plugins: [app.pinia, router] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    if (settle) await flushPromises();
    return { wrapper, router };
}

const rows = (wrapper) => wrapper.findAll("[data-test=admin-enquiry-row]");
const refs = (wrapper) => rows(wrapper).map((row) => row.get("[data-test=row-ref]").text());
const count = (wrapper) => wrapper.get("[data-test=enquiries-count]").text();
const dialog = (wrapper) => wrapper.get("[role=dialog]");
const buttonText = (wrapper, text) => wrapper.findAll("button").find((b) => b.text() === text);
const labels = (wrapper) => wrapper.findAll("[data-test=reply-delivery]").map((l) => l.text());
const REPLY_URL = (n) => `POST /admin/enquiries/${ref(n)}/replies`;

async function send(wrapper, text) {
    const box = dialog(wrapper);
    await box.get("textarea").setValue(text);
    await box.get("form").trigger("submit");
    await flushPromises();
}

describe("the organiser Enquiries list over the real transport", () => {
    it("uses the real adapter and reads the server's envelope and counts", async () => {
        expect(app.useMocks).toBe(false);
        expect(app.api.defaults.withCredentials).toBe(true);
        const { wrapper } = await openPage();
        expect(refs(wrapper)).toEqual([ref(1), ref(2), ref(3)]);
        expect(count(wrapper)).toBe("3 enquiries · newest first");
        expect(server.log.map((e) => e.key)).toEqual(["GET /admin/enquiries"]);
        expect(server.params("GET /admin/enquiries")).toEqual([{}]);
        expect(wrapper.text()).toContain("New · 2");
        expect(wrapper.text()).toContain("Replied · 1");
    });

    it("sends the status filter and moves to page 2 of 13 enquiries", async () => {
        server.enquiries = Array.from({ length: 13 }, (_, i) => enquiry(i + 1));
        const { wrapper, router } = await openPage("/admin/enquiries?status=new&page=2");
        expect(server.params("GET /admin/enquiries")).toEqual([{ status: "new", page: "2" }]);
        expect(refs(wrapper)).toEqual([ref(13)]);
        expect(router.currentRoute.value.query).toEqual({ status: "new", page: "2" });
    });

    it("a page past the end shows the last page the server sent and fixes the address", async () => {
        server.enquiries = Array.from({ length: 13 }, (_, i) => enquiry(i + 1));
        const { wrapper, router } = await openPage("/admin/enquiries?page=9999");
        expect(refs(wrapper)).toEqual([ref(13)]);
        expect(router.currentRoute.value.query).toEqual({ page: "2" });
    });

    it("filters on the server, not on the page", async () => {
        const { wrapper, router } = await openPage();
        await wrapper
            .findAll(".status-chip")
            .find((b) => b.text().startsWith("Replied"))
            .trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ status: "replied" });
        expect(refs(wrapper)).toEqual([ref(3)]);
        expect(server.params("GET /admin/enquiries").at(-1)).toEqual({ status: "replied" });
    });

    it("says there are no enquiries yet", async () => {
        server.enquiries = [];
        const { wrapper } = await openPage();
        expect(wrapper.text()).toContain("No enquiries yet");
        expect(rows(wrapper)).toHaveLength(0);
    });

    it("shows a loading state until the first answer", async () => {
        const open = gate("GET /admin/enquiries");
        const { wrapper } = await openPage("/admin/enquiries", { settle: false });
        await flushPromises();
        expect(wrapper.text()).toContain("Loading enquiries");
        open();
        await flushPromises();
        expect(rows(wrapper)).toHaveLength(3);
    });

    it("a server error says to check the connection and can retry", async () => {
        forceOnce("GET /admin/enquiries", 500, { message: "Boom." });
        const { wrapper } = await openPage();
        expect(wrapper.text()).toContain("Check your connection and try again.");
        await buttonText(wrapper, "Try again").trigger("click");
        await flushPromises();
        expect(rows(wrapper)).toHaveLength(3);
        expect(server.count("GET /admin/enquiries")).toBe(2);
    });

    it("401 sends the user to sign in through the shared handler", async () => {
        server.role = "none";
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        await openPage();
        expect(handler).toHaveBeenCalled();
    });

    it("403 shows the server's sentence, no list and no Try again", async () => {
        server.role = "customer";
        const { wrapper } = await openPage();
        expect(wrapper.text()).toContain("We could not load the enquiries");
        expect(wrapper.text()).toContain("Administrators only.");
        expect(buttonText(wrapper, "Try again")).toBeUndefined();
        expect(rows(wrapper)).toHaveLength(0);
        expect(server.count("GET /admin/enquiries")).toBe(1);
    });

    it("403 on the details shows the server's sentence and no Try again", async () => {
        server.role = "customer";
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        expect(dialog(wrapper).text()).toContain("Administrators only.");
        expect(buttonText(dialog(wrapper), "Try again")).toBeUndefined();
    });

    it("drops a late list answer after a filter change", async () => {
        const open = gate("GET /admin/enquiries");
        const { wrapper, router } = await openPage("/admin/enquiries", { settle: false });
        // The first answer is held; the second request (Replied) answers at once.
        await router.replace({ name: "AdminEnquiries", query: { status: "replied" } });
        await flushPromises();
        expect(refs(wrapper)).toEqual([ref(3)]);
        open();
        await flushPromises();
        expect(refs(wrapper)).toEqual([ref(3)]);
    });
});

describe("one enquiry over the real transport", () => {
    it("opens by reference and shows what the server sent", async () => {
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        const box = dialog(wrapper);
        expect(box.get("[data-test=details-buyer]").text()).toBe("Buyer 1");
        expect(box.get("[data-test=details-email]").text()).toBe("buyer1@example.com");
        expect(box.text()).toContain("No reply yet");
        expect(server.count(`GET /admin/enquiries/${ref(1)}`)).toBe(1);
    });

    it("an unknown or malformed reference is 404: Enquiry not found", async () => {
        for (const bad of ["HHE-000000-0000", "nope"]) {
            const { wrapper } = await openPage(`/admin/enquiries/${bad}`);
            expect(dialog(wrapper).text()).toContain("Enquiry not found");
        }
    });

    it("drops a late detail answer after the drawer moves to another enquiry", async () => {
        const open = gate(`GET /admin/enquiries/${ref(1)}`);
        const { wrapper, router } = await openPage(`/admin/enquiries/${ref(1)}`, {
            settle: false,
        });
        await flushPromises();
        await router.push(`/admin/enquiries/${ref(2)}`);
        await flushPromises();
        expect(dialog(wrapper).get("[data-test=details-buyer]").text()).toBe("Buyer 2");
        open();
        await flushPromises();
        expect(dialog(wrapper).get("[data-test=details-buyer]").text()).toBe("Buyer 2");
    });

    it("shows a replied enquiry's reply with its label, date and address", async () => {
        const { wrapper } = await openPage(`/admin/enquiries/${ref(3)}`);
        const meta = dialog(wrapper).get("[data-test=reply-meta]");
        expect(labels(wrapper)).toEqual(["Sent"]);
        expect(meta.get("[data-test=reply-sent-at]").text()).toBe("WED, DEC 2 · 14:05 PHT");
        expect(meta.get("[data-test=reply-to]").text()).toBe("buyer3@example.com");
        expect(dialog(wrapper).get("[data-test=details-status]").text()).toBe("Replied");
    });
});

describe("sending a reply over the real transport", () => {
    it("201 sent: toast, box cleared, Sent with a date, enquiry Replied, list reread", async () => {
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        await send(wrapper, "  We can hold a box for you.  ");

        // The text is trimmed once, and only `message` is sent.
        expect(server.bodies(REPLY_URL(1))).toEqual([{ message: "We can hold a box for you." }]);
        expect(mocks.success).toEqual(["Reply sent"]);
        const box = dialog(wrapper);
        expect(box.get("textarea").element.value).toBe("");
        expect(labels(wrapper)).toEqual(["Sent"]);
        expect(box.get("[data-test=reply-sent-at]").text()).toMatch(/PHT$/);
        expect(box.get("[data-test=reply-to]").text()).toBe("buyer1@example.com");
        expect(box.get("[data-test=details-status]").text()).toBe("Replied");
        // The row and the counts come from the server again.
        expect(server.count("GET /admin/enquiries")).toBe(2);
        expect(wrapper.text()).toContain("New · 1");
        expect(wrapper.text()).toContain("Replied · 2");
    });

    it("502: the reply is saved as Failed with no date, the text stays, the enquiry stays New", async () => {
        server.mail = "refuse";
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        await send(wrapper, "Will not go out");

        const box = dialog(wrapper);
        expect(box.text()).toContain(NOT_SENT);
        expect(box.get("textarea").element.value).toBe("Will not go out");
        expect(mocks.success).toEqual([]);
        // The page shows the saved reply (reread), not a guess.
        expect(server.count(`GET /admin/enquiries/${ref(1)}`)).toBe(2);
        expect(labels(wrapper)).toEqual(["Failed"]);
        expect(box.find("[data-test=reply-sent-at]").exists()).toBe(false);
        expect(box.text()).not.toContain("1970");
        expect(box.get("[data-test=details-status]").text()).toBe("New");
        expect(wrapper.text()).toContain("New · 2");

        // The mail server is back: the same text is retried and becomes the one Sent reply.
        server.mail = "ok";
        await box.get("form").trigger("submit");
        await flushPromises();
        expect(mocks.success).toEqual(["Reply sent"]);
        expect(labels(wrapper)).toEqual(["Sent"]);
        expect(box.get("[data-test=details-status]").text()).toBe("Replied");
        expect(box.get("textarea").element.value).toBe("");
    });

    it("a queued reply is saved and has no date: the box clears, the enquiry stays New", async () => {
        server.mail = "stay";
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        await send(wrapper, "Held by the mail server");

        expect(mocks.success).toEqual([]);
        expect(mocks.info).toEqual(["Reply saved. Delivery is not confirmed yet."]);
        const box = dialog(wrapper);
        expect(box.get("textarea").element.value).toBe("");
        expect(labels(wrapper)).toEqual(["Queued"]);
        expect(box.find("[data-test=reply-sent-at]").exists()).toBe(false);
        expect(box.get("[data-test=details-status]").text()).toBe("New");
    });

    it("409 for a text already being sent shows the server's sentence and keeps the text", async () => {
        server.mail = "stay";
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        await send(wrapper, "Same text");
        await send(wrapper, "Same text");
        const box = dialog(wrapper);
        expect(box.text()).toContain("This reply is already being sent.");
        expect(box.get("textarea").element.value).toBe("Same text");
        expect(labels(wrapper)).toEqual(["Queued"]);
        expect(mocks.success).toEqual([]);
    });

    it("409 for too many replies shows the server's sentence", async () => {
        server.enquiries[0].replies = Array.from({ length: 50 }, (_, i) =>
            sentReply(`Reply ${i}`, { toEmail: "buyer1@example.com" }),
        );
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        await send(wrapper, "One more");
        expect(dialog(wrapper).text()).toContain("This enquiry has too many replies.");
        expect(dialog(wrapper).get("textarea").element.value).toBe("One more");
    });

    it("422 from the server shows its text and keeps the text", async () => {
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        forceOnce(REPLY_URL(1), 422, {
            message: "Use 2000 characters or fewer.",
            errors: { message: "Use 2000 characters or fewer." },
        });
        await send(wrapper, "Looks fine here");
        expect(dialog(wrapper).text()).toContain("Use 2000 characters or fewer.");
        expect(dialog(wrapper).get("textarea").element.value).toBe("Looks fine here");
        expect(mocks.success).toEqual([]);
    });

    it("sends nothing for an empty or a 2001-character reply, and 2000 goes", async () => {
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        await send(wrapper, "   ");
        expect(dialog(wrapper).text()).toContain("Write a reply before you send it.");
        await send(wrapper, "a".repeat(2001));
        expect(dialog(wrapper).text()).toContain("Use 2000 characters or fewer.");
        expect(server.count(REPLY_URL(1))).toBe(0);
        await send(wrapper, "a".repeat(2000));
        expect(server.count(REPLY_URL(1))).toBe(1);
        expect(mocks.success).toEqual(["Reply sent"]);
    });

    it("a double click sends one request and leaves one reply", async () => {
        const open = gate(REPLY_URL(1));
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        const box = dialog(wrapper);
        await box.get("textarea").setValue("Once only");
        await box.get("form").trigger("submit");
        await box.get("form").trigger("submit");
        expect(box.get("textarea").attributes("readonly")).toBeDefined();
        open();
        await flushPromises();
        expect(server.count(REPLY_URL(1))).toBe(1);
        expect(server.enquiries[0].replies).toHaveLength(1);
        expect(mocks.success).toEqual(["Reply sent"]);
    });

    it("no answer, but the server kept the reply as sent: the page rereads and says sent", async () => {
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        // The server takes the reply, then the answer is lost on the way.
        const real = server.force;
        server.force = {
            ...real,
            [REPLY_URL(1)]: { result: "network", once: true },
        };
        server.enquiries[0].replies = [sentReply("Lost answer", { toEmail: "buyer1@example.com" })];
        server.enquiries[0].status = "replied";
        await send(wrapper, "Lost answer");
        expect(mocks.success).toEqual(["Reply sent"]);
        expect(labels(wrapper)).toEqual(["Sent"]);
        expect(dialog(wrapper).get("textarea").element.value).toBe("");
        expect(server.count(`GET /admin/enquiries/${ref(1)}`)).toBe(2);
    });

    it("no answer and nothing saved: says so, keeps the text and shows no success", async () => {
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        server.force[REPLY_URL(1)] = { result: "network", once: true };
        await send(wrapper, "Never arrived");
        const box = dialog(wrapper);
        expect(box.text()).toContain(
            "We could not confirm your reply. Check the replies below before you try again.",
        );
        expect(box.get("textarea").element.value).toBe("Never arrived");
        expect(mocks.success).toEqual([]);
        expect(box.get("[data-test=details-status]").text()).toBe("New");
    });

    it("a 500 is an unknown outcome: reread, keep the text", async () => {
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        forceOnce(REPLY_URL(1), 500, { message: "Something went wrong." });
        await send(wrapper, "Maybe saved");
        expect(dialog(wrapper).text()).toContain("We could not confirm your reply.");
        expect(dialog(wrapper).get("textarea").element.value).toBe("Maybe saved");
        expect(server.count(`GET /admin/enquiries/${ref(1)}`)).toBe(2);
    });

    it("a late reply answer leaves the box of the enquiry now open alone", async () => {
        const open = gate(REPLY_URL(1));
        const { wrapper, router } = await openPage(`/admin/enquiries/${ref(1)}`);
        await dialog(wrapper).get("textarea").setValue("Slow reply");
        await dialog(wrapper).get("form").trigger("submit");
        await flushPromises();

        await router.push(`/admin/enquiries/${ref(2)}`);
        await flushPromises();
        await dialog(wrapper).get("textarea").setValue("For buyer 2");

        open();
        await flushPromises();
        const box = dialog(wrapper);
        expect(box.get("[data-test=details-buyer]").text()).toBe("Buyer 2");
        expect(box.get("textarea").element.value).toBe("For buyer 2");
        expect(box.find("[data-test=reply-list]").exists()).toBe(false);
        // The first reply was still saved, and the list shows it.
        expect(server.enquiries[0].replies).toHaveLength(1);
        expect(refs(wrapper)).toContain(ref(1));
        expect(wrapper.text()).toContain("Replied · 2");
    });

    it("401 while sending goes through the shared handler and sends no success", async () => {
        const { wrapper } = await openPage(`/admin/enquiries/${ref(1)}`);
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        forceOnce(REPLY_URL(1), 401, { message: "Sign in required." });
        await send(wrapper, "Session ended");
        expect(handler).toHaveBeenCalled();
        expect(mocks.success).toEqual([]);
        expect(dialog(wrapper).get("textarea").element.value).toBe("Session ended");
    });
});
