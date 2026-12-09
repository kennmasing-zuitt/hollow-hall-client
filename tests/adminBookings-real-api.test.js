import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The organiser Bookings page over the real-API transport (VITE_USE_MOCKS=false) against a test
// double of the server's HTTP layer (hollow-hall-server v1.3.0, src/mods/bookings/rest/v1:
// admin-bookings.routes.ts, adminBookingsQuery.dto.ts, adminBookingRow.dto.ts, bookingsCsv.ts,
// service/reads.ts). The mock adapter is replaced by one that counts and throws: every test ends
// by asserting it was never asked to handle a request.
const mocks = vi.hoisted(() => ({ calls: 0, success: [], error: [], downloads: [] }));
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
vi.mock("../src/lib/download.js", () => ({
    downloadText: (...args) => mocks.downloads.push(args),
}));

const hex = (n) => `65f0000000000000000000${String(n).padStart(2, "0")}`;
const HEX24 = /^[0-9a-fA-F]{24}$/;
const REF = /^HHB-\d{6}-\d{4,}$/;
const STATUSES = ["pending", "confirmed", "failed", "cancelled"];
const DATES = ["all", "today", "7d", "30d"];
const PAGE_SIZE = 12;
const EXPORT_HEADER =
    "Booking,Buyer name,Buyer email,Event,Event date (PHT),Tier,Qty,Unit price (PHP),Line total (PHP),Booking total (PHP),Status,Booked at (PHT)";

const line = (name, type, qty, unitPrice) => ({
    tierId: hex(type === "vip" ? 12 : 11),
    name,
    type,
    qty,
    unitPrice,
    lineTotal: unitPrice * qty,
    inclusions: [],
});
const GA = (qty = 1) => line("General admission", "ga", qty, 2500);
const VIP = (qty = 1) => line("VIP standing", "vip", qty, 12500);

// One row of GET /admin/bookings (adminBookingRow.dto.ts): `tier` is the first line only.
function booking(n, over = {}) {
    const items = over.items ?? [GA()];
    const first = items[0];
    return {
        ref: `HHB-261202-${String(1000 + n)}`,
        status: "confirmed",
        name: `Buyer ${n}`,
        email: `buyer${n}@example.com`,
        event: {
            id: hex(1),
            title: "Show 1",
            startsAt: "2026-12-20T10:00:00.000Z",
            venue: "Main Hall",
        },
        tier: { name: first.name, vip: first.type === "vip" },
        items,
        qty: items.reduce((sum, item) => sum + item.qty, 0),
        total: items.reduce((sum, item) => sum + item.lineTotal, 0),
        payment: { method: "GCash", ref: `ref ${n}`, verifiedAt: "2026-12-02T06:05:00.000Z" },
        createdAt: new Date(Date.now() - n * 60000).toISOString(),
        ...over,
    };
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

// The export asks for responseType "text": axios then hands an error body over as a JSON string,
// not a parsed object, exactly like the real server's answer in the browser.
const textBody = (body) => JSON.stringify(body);

function createServer() {
    return {
        role: "admin", // admin | customer | none
        bookings: [],
        events: [{ id: hex(1), title: "Show 1" }],
        exportText: `${EXPORT_HEADER}\r\nHHB-261202-1001,Buyer 1,buyer1@example.com,Show 1,2026-12-20 18:00,General admission,1,2500,2500,2500,Confirmed,2026-12-02 14:05\r\n`,
        exportMax: 10000,
        log: [], // { key, params }
        force: {}, // "METHOD /path" -> { result: [status, data] | "network", once }
        gates: {}, // "METHOD /path" -> { promise, once }
        count: (key) => server.log.filter((entry) => entry.key === key).length,
        params: (key) => server.log.filter((entry) => entry.key === key).map((e) => e.params),
    };
}

// The server's query rules (adminBookingsQuery.dto.ts): an empty value is "not set"; `q` is not a
// filter and is dropped; the first message of each field is the answer.
function readQuery(params, withPage) {
    const errors = {};
    const unset = (v) => v === undefined || v === "";
    if (!unset(params.event) && !HEX24.test(params.event)) errors.event = "Choose a valid event.";
    if (!unset(params.status) && !STATUSES.includes(params.status)) {
        errors.status = "Choose a valid status.";
    }
    if (!unset(params.date) && !DATES.includes(params.date)) {
        errors.date = "Choose a valid date range.";
    }
    let page = 1;
    if (withPage && !unset(params.page)) {
        page = Number(params.page);
        if (!Number.isInteger(page)) errors.page = "Page must be a whole number.";
        else if (page < 1) errors.page = "Page must be 1 or more.";
    }
    return { errors, page };
}

function handle(server, config) {
    const method = String(config.method).toUpperCase();
    const path = String(config.url).split("?")[0];
    const params = config.params ?? {};
    if (path === "/auth/csrf") return answer(config, 200, { token: "tok-1" });
    if (server.role === "none") return answer(config, 401, { message: "Sign in required." });
    if (server.role !== "admin") return answer(config, 403, { message: "Administrators only." });
    if (method !== "GET") return answer(config, 404, { message: "Not found." });

    if (path === "/admin/bookings") {
        const { errors, page: wanted } = readQuery(params, true);
        if (Object.keys(errors).length) {
            return answer(config, 422, { message: "Check the highlighted fields.", errors });
        }
        const found = server.bookings.filter(
            (b) =>
                (!params.status || b.status === params.status) &&
                (!params.event || b.event.id === params.event),
        );
        const totalPages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
        const page = Math.min(wanted, totalPages);
        return answer(config, 200, {
            items: found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
            page,
            pageSize: PAGE_SIZE,
            total: found.length,
            totalPages,
            events: server.events,
            allTotal: server.bookings.length,
        });
    }
    if (path === "/admin/bookings/export") {
        const { errors } = readQuery(params, false);
        if (Object.keys(errors).length) {
            return answer(
                config,
                422,
                textBody({ message: "Check the highlighted fields.", errors }),
            );
        }
        if (server.bookings.length > server.exportMax) {
            const message = "Too many bookings to export. Narrow the filters.";
            return answer(config, 422, textBody({ message, errors: { _: message } }));
        }
        return answer(config, 200, server.exportText);
    }
    const one = /^\/admin\/bookings\/([^/]+)$/.exec(path);
    if (one) {
        const ref = decodeURIComponent(one[1]);
        const found = REF.test(ref) ? server.bookings.find((b) => b.ref === ref) : null;
        if (!found) return answer(config, 404, { message: "Booking not found." });
        return answer(config, 200, { booking: { ...found, refund: null } });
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
    mocks.downloads.length = 0;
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
        import("../src/pages/admin/AdminBookingsPage.vue"),
    ]);
    apiModule.api.defaults.adapter = async (config) => {
        const key = `${String(config.method).toUpperCase()} ${String(config.url).split("?")[0]}`;
        server.log.push({ key, params: config.params });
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
    server.bookings = [booking(1), booking(2)];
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

async function openPage(path = "/admin/bookings", { settle = true } = {}) {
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

const rows = (wrapper) => wrapper.findAll("[data-test=admin-booking-row]");
const refs = (wrapper) => rows(wrapper).map((row) => row.get("[data-test=row-ref]").text());
const count = (wrapper) => wrapper.get("[data-test=bookings-count]").text();
const buttonText = (wrapper, text) => wrapper.findAll("button").find((b) => b.text() === text);
const chips = (wrapper) => wrapper.findAll("[data-test=filter-chip]");
async function choose(wrapper, chipIndex, optionText) {
    await chips(wrapper)[chipIndex].find("button").trigger("click");
    const option = chips(wrapper)
        [chipIndex].findAll("[role=option]")
        .find((o) => o.text() === optionText);
    await option.trigger("click");
    await flushPromises();
}

describe("the organiser Bookings list over the real transport", () => {
    it("uses the real adapter and reads the server's envelope", async () => {
        expect(app.useMocks).toBe(false);
        expect(app.api.defaults.withCredentials).toBe(true);
        const { wrapper } = await openPage();
        expect(refs(wrapper)).toEqual(["HHB-261202-1001", "HHB-261202-1002"]);
        // The server decides: "N OF all-time", not the number of rows shown.
        expect(count(wrapper)).toBe("2 OF 2 · NEWEST FIRST");
        expect(server.log.map((e) => e.key)).toEqual(["GET /admin/bookings"]);
        // The date is always spelled out, and no page or search is sent.
        expect(server.params("GET /admin/bookings")).toEqual([{ date: "7d" }]);
    });

    it("writes a two-tier row as '2× GA, 1× VIP' and the detail as one line per tier", async () => {
        server.bookings = [booking(5, { items: [GA(2), VIP(1)] })];
        const { wrapper } = await openPage();
        const row = rows(wrapper)[0];
        expect(row.get("[data-test=row-tickets]").text()).toBe("2× GA, 1× VIP");
        expect(row.get("[data-test=row-total]").text()).toBe("₱17,500");

        await row.get("a").trigger("click");
        await flushPromises();
        const dialog = wrapper.get("[role=dialog]");
        const lines = dialog.findAll("[data-test=details-ticket-line]").map((l) => l.text());
        expect(lines).toEqual([
            "2 × General admission · ₱2,500 each · ₱5,000",
            "1 × VIP standing · ₱12,500 each · ₱12,500",
        ]);
        expect(dialog.get("[data-test=details-buyer]").text()).toBe("Buyer 5");
        expect(server.count("GET /admin/bookings/HHB-261202-1005")).toBe(1);
        expect(mocks.calls).toBe(0);
    });

    it("shows the loading state first", async () => {
        const open = gate("GET /admin/bookings");
        const { wrapper } = await openPage("/admin/bookings", { settle: false });
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        open();
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(false);
        expect(rows(wrapper)).toHaveLength(2);
    });

    it("asks for page 2 and shows what the server sends for it", async () => {
        server.bookings = Array.from({ length: 15 }, (_, i) => booking(i + 1));
        const { wrapper, router } = await openPage();
        expect(rows(wrapper)).toHaveLength(12);
        expect(count(wrapper)).toBe("15 OF 15 · NEWEST FIRST");
        await wrapper.get("nav[aria-label=Pagination] a[aria-label='Page 2']").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ page: "2" });
        expect(server.params("GET /admin/bookings").at(-1)).toEqual({ date: "7d", page: "2" });
        expect(rows(wrapper)).toHaveLength(3);
        expect(wrapper.get("nav[aria-label=Pagination] .is-current").text()).toBe("2");
    });

    it("shows the last page the server sends for a page past the end", async () => {
        server.bookings = Array.from({ length: 15 }, (_, i) => booking(i + 1));
        const { wrapper } = await openPage("/admin/bookings?page=99");
        expect(wrapper.get("nav[aria-label=Pagination] .is-current").text()).toBe("2");
        expect(rows(wrapper)).toHaveLength(3);
    });

    it("sends the filters it shows, and the server's counts come back", async () => {
        server.bookings = [booking(1), booking(2, { status: "cancelled" })];
        const { wrapper, router } = await openPage();
        await choose(wrapper, 2, "Cancelled");
        expect(router.currentRoute.value.query).toEqual({ status: "cancelled" });
        expect(server.params("GET /admin/bookings").at(-1)).toEqual({
            status: "cancelled",
            date: "7d",
        });
        expect(refs(wrapper)).toEqual(["HHB-261202-1002"]);
        expect(count(wrapper)).toBe("1 OF 2 · NEWEST FIRST");

        await choose(wrapper, 0, "Show 1");
        expect(server.params("GET /admin/bookings").at(-1)).toEqual({
            event: hex(1),
            status: "cancelled",
            date: "7d",
        });
    });

    it("says No bookings yet when the server has none at all", async () => {
        server.bookings = [];
        const { wrapper } = await openPage();
        expect(wrapper.text()).toContain("No bookings yet");
        expect(wrapper.text()).not.toContain("No bookings found");
    });

    it("says no booking matches when the filters match nothing, and clears them", async () => {
        const { wrapper, router } = await openPage("/admin/bookings?status=failed");
        expect(rows(wrapper)).toHaveLength(0);
        expect(wrapper.text()).toContain("No bookings found");
        expect(count(wrapper)).toBe("0 OF 2 · NEWEST FIRST");
        await buttonText(wrapper, "Clear filters").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ date: "all" });
        expect(rows(wrapper)).toHaveLength(2);
    });

    it("has no search box, no needs-a-reply note, no demo link and Attendees off", async () => {
        const { wrapper } = await openPage();
        expect(wrapper.find("input[type=search]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("NEEDS A REPLY");
        expect(wrapper.text()).not.toContain("Demo");
        expect(buttonText(wrapper, "Attendees").attributes("disabled")).toBeDefined();
    });

    it("a server error says to check the connection and can retry", async () => {
        forceOnce("GET /admin/bookings", 500, { message: "Boom." });
        const { wrapper } = await openPage();
        expect(wrapper.text()).toContain("Check your connection and try again.");
        await buttonText(wrapper, "Try again").trigger("click");
        await flushPromises();
        expect(rows(wrapper)).toHaveLength(2);
        expect(server.count("GET /admin/bookings")).toBe(2);
    });

    it("401 sends the user to sign in through the shared handler", async () => {
        server.role = "none";
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        await openPage();
        expect(handler).toHaveBeenCalled();
    });

    it("403 shows the server's sentence and no Try again", async () => {
        server.role = "customer";
        const { wrapper } = await openPage();
        expect(wrapper.text()).toContain("We could not load the bookings");
        expect(wrapper.text()).toContain("Administrators only.");
        expect(buttonText(wrapper, "Try again")).toBeUndefined();
    });

    it("422 on the list shows the server's sentence and no Try again", async () => {
        const { wrapper } = await openPage("/admin/bookings?event=zzz");
        expect(wrapper.text()).toContain("We could not load the bookings");
        expect(wrapper.text()).toContain("Choose a valid event.");
        expect(buttonText(wrapper, "Try again")).toBeUndefined();
        expect(server.count("GET /admin/bookings")).toBe(1);
    });

    it("drops a late list answer after a filter change", async () => {
        server.bookings = [booking(1), booking(2, { status: "cancelled" })];
        const open = gate("GET /admin/bookings");
        const { wrapper, router } = await openPage("/admin/bookings", { settle: false });
        // The first answer is held; the second request (Cancelled) answers at once.
        await router.replace({ name: "AdminBookings", query: { status: "cancelled" } });
        await flushPromises();
        expect(refs(wrapper)).toEqual(["HHB-261202-1002"]);
        open();
        await flushPromises();
        expect(refs(wrapper)).toEqual(["HHB-261202-1002"]);
        expect(count(wrapper)).toBe("1 OF 2 · NEWEST FIRST");
        expect(server.count("GET /admin/bookings")).toBe(2);
    });
});

describe("one booking over the real transport", () => {
    it("says not found for an unknown reference (404)", async () => {
        const { wrapper } = await openPage("/admin/bookings/HHB-261202-9999");
        expect(wrapper.get("[role=dialog]").text()).toContain("Booking not found");
    });

    it("says not found for a malformed reference (the server answers 404, not 422)", async () => {
        const { wrapper } = await openPage("/admin/bookings/HHB-1");
        expect(wrapper.get("[role=dialog]").text()).toContain("Booking not found");
        expect(server.count("GET /admin/bookings/HHB-1")).toBe(1);
    });

    it("a server error on the detail says to check the connection and can retry", async () => {
        forceOnce("GET /admin/bookings/HHB-261202-1001", 500, { message: "Boom." });
        const { wrapper } = await openPage("/admin/bookings/HHB-261202-1001");
        const dialog = wrapper.get("[role=dialog]");
        expect(dialog.text()).toContain("We could not load this booking");
        await buttonText(dialog, "Try again").trigger("click");
        await flushPromises();
        expect(wrapper.get("[role=dialog]").text()).toContain("Buyer 1");
    });

    it("drops a late detail answer after switching to another reference", async () => {
        const open = gate("GET /admin/bookings/HHB-261202-1001");
        const { wrapper, router } = await openPage("/admin/bookings/HHB-261202-1001", {
            settle: false,
        });
        await router.push({ name: "AdminBookingDetail", params: { ref: "HHB-261202-1002" } });
        await flushPromises();
        expect(wrapper.get("[data-test=details-buyer]").text()).toBe("Buyer 2");
        open();
        await flushPromises();
        expect(wrapper.get("[data-test=details-buyer]").text()).toBe("Buyer 2");
    });
});

describe("Export CSV over the real transport", () => {
    it("sends only event, status and date, and downloads the server's text unchanged", async () => {
        const { wrapper } = await openPage(
            `/admin/bookings?status=confirmed&event=${hex(1)}&page=2`,
        );
        await buttonText(wrapper, "Export CSV").trigger("click");
        await flushPromises();
        expect(server.params("GET /admin/bookings/export")).toEqual([
            { event: hex(1), status: "confirmed", date: "7d" },
        ]);
        expect(mocks.downloads).toHaveLength(1);
        const [filename, text] = mocks.downloads[0];
        expect(filename).toMatch(/^hollow-hall-bookings-\d{4}-\d{2}-\d{2}\.csv$/);
        expect(text).toBe(server.exportText);
        expect(text.split("\r\n")[0]).toBe(EXPORT_HEADER);
        expect(mocks.success).toEqual(["CSV downloaded"]);
    });

    it("shows the server's sentence when it refuses a set above 10,000 (422)", async () => {
        server.exportMax = 1;
        const { wrapper } = await openPage();
        await buttonText(wrapper, "Export CSV").trigger("click");
        await flushPromises();
        expect(mocks.error).toEqual(["Too many bookings to export. Narrow the filters."]);
        expect(mocks.downloads).toHaveLength(0);
        // Not busy any more, and the list is still there.
        expect(buttonText(wrapper, "Export CSV").attributes("disabled")).toBeUndefined();
        expect(rows(wrapper)).toHaveLength(2);
    });

    it("keeps the plain text for any other failure", async () => {
        forceOnce("GET /admin/bookings/export", 500, { message: "Boom." });
        const { wrapper } = await openPage();
        await buttonText(wrapper, "Export CSV").trigger("click");
        await flushPromises();
        expect(mocks.error).toEqual(["We could not export the bookings. Try again."]);
        expect(mocks.downloads).toHaveLength(0);
    });
});
