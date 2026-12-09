import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The organiser Refunds page over the real-API transport (VITE_USE_MOCKS=false) against a test
// double of the server's HTTP layer (hollow-hall-server v1.3.0, src/mods/refunds/rest/v1:
// admin-refunds.routes.ts, adminRefundsQuery.dto.ts, refundRef.dto.ts, refundRow.dto.ts;
// service/listAdminRefunds.ts, retryRefund.ts, errors.ts). The mock adapter is replaced by one
// that counts and throws: every test ends by asserting it was never asked to handle a request.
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

const REF = /^HHB-\d{6}-\d{4,}$/;
const PAGE_SIZE = 12;
const NOT_FAILED = "Only a failed refund can be retried.";
const OVER_PAID = "This refund is more than the amount paid, so it cannot be retried.";
const UNKNOWN = "We could not confirm the retry. Checking the refund status.";

const ref = (n) => `HHB-261202-${String(1000 + n)}`;

// One refund as GET /admin/refunds sends it (refundRow.dto.ts): amounts in pesos.
function refund(n, over = {}) {
    return {
        ref: ref(n),
        name: `Buyer ${n}`,
        event: { id: "65f000000000000000000001", title: "Show 1" },
        amount: 1500,
        paid: 1500,
        reason: "buyer_cancel",
        status: "refunded",
        updatedAt: new Date(Date.UTC(2026, 11, 2, 6, 0) - n * 60000).toISOString(),
        attempts: 1,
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

function createServer() {
    return {
        role: "admin", // admin | customer | none
        refunds: [],
        log: [], // { key, params, body, csrf }
        force: {}, // "METHOD /path" -> { result: [status, data] | "network", once }
        gates: {}, // "METHOD /path" -> { promise, once }
        drop: {}, // "METHOD /path" -> the server does the work, the answer never arrives
        // The payment provider answers only after the retry was accepted. A pending refund
        // becomes "refunded" when settle() runs, or on the next list read if settleOnRead is on.
        settleOnRead: false,
        settle() {
            for (const item of server.refunds) {
                if (item.status === "pending") {
                    item.status = "refunded";
                    item.updatedAt = new Date().toISOString();
                }
            }
        },
        count: (key) => server.log.filter((entry) => entry.key === key).length,
        params: (key) => server.log.filter((entry) => entry.key === key).map((e) => e.params),
    };
}

// adminRefundsQuery.dto.ts: an empty value is "not set"; the first message of each field wins.
function readQuery(params) {
    const errors = {};
    const unset = (v) => v === undefined || v === "";
    if (!unset(params.status) && !["pending", "refunded", "failed"].includes(params.status)) {
        errors.status = "Choose a valid status.";
    }
    let page = 1;
    if (!unset(params.page)) {
        page = Number(params.page);
        if (!Number.isInteger(page)) errors.page = "Page must be a whole number.";
        else if (page < 1) errors.page = "Page must be 1 or more.";
        else if (page > 100_000) errors.page = "Page is too large.";
    }
    return { errors, page };
}

const clone = (value) => JSON.parse(JSON.stringify(value));

function handle(server, config) {
    const method = String(config.method).toUpperCase();
    const path = String(config.url).split("?")[0];
    const params = config.params ?? {};
    if (path === "/auth/csrf") return answer(config, 200, { token: "tok-1" });
    if (server.role === "none") return answer(config, 401, { message: "Sign in required." });
    if (server.role !== "admin") return answer(config, 403, { message: "Administrators only." });

    if (method === "GET" && path === "/admin/refunds") {
        const { errors, page: wanted } = readQuery(params);
        if (Object.keys(errors).length) {
            return answer(config, 422, { message: "Check the highlighted fields.", errors });
        }
        if (server.settleOnRead) server.settle();
        // updatedAt newest first, then the reference.
        const sorted = [...server.refunds].sort(
            (a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.ref.localeCompare(a.ref),
        );
        const found = params.status ? sorted.filter((r) => r.status === params.status) : sorted;
        const totalPages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
        const page = Math.min(wanted, totalPages);
        const count = (status) => server.refunds.filter((r) => r.status === status).length;
        return answer(config, 200, {
            items: clone(found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)),
            page,
            pageSize: PAGE_SIZE,
            total: found.length,
            totalPages,
            counts: {
                all: server.refunds.length,
                pending: count("pending"),
                refunded: count("refunded"),
                failed: count("failed"),
            },
        });
    }

    const retry = /^\/admin\/refunds\/([^/]+)\/retry$/.exec(path);
    if (method === "POST" && retry) {
        if (config.headers?.get?.("X-CSRF-Token") !== "tok-1") {
            return answer(config, 403, { message: "Invalid CSRF token." });
        }
        const wanted = decodeURIComponent(retry[1]);
        const found = REF.test(wanted) ? server.refunds.find((r) => r.ref === wanted) : null;
        if (!found) return answer(config, 404, { message: "Refund not found." });
        if (found.status !== "failed") {
            return answer(config, 409, { code: "not_failed", message: NOT_FAILED });
        }
        if (found.amount > found.paid) {
            return answer(config, 409, { code: "over_paid", message: OVER_PAID });
        }
        // Accepted: back to pending now; the provider answers later.
        found.status = "pending";
        found.attempts += 1;
        found.updatedAt = new Date().toISOString();
        return answer(config, 200, { refund: clone(found) });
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
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.resetModules();
    server = createServer();
    const [apiModule, pinia, routerModule, vueRouter, page] = await Promise.all([
        import("../src/api.js"),
        import("pinia"),
        import("../src/router/index.js"),
        import("vue-router"),
        import("../src/pages/admin/AdminRefundsPage.vue"),
    ]);
    apiModule.api.defaults.adapter = async (config) => {
        const key = `${String(config.method).toUpperCase()} ${String(config.url).split("?")[0]}`;
        const body = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
        server.log.push({
            key,
            params: config.params,
            body,
            csrf: config.headers?.get?.("X-CSRF-Token"),
        });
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
        if (server.drop[key]) {
            delete server.drop[key];
            throw new AxiosError("Network Error", "ERR_NETWORK", config);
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
    server.refunds = [
        refund(1, { status: "failed" }),
        refund(2),
        refund(3, { status: "pending" }),
        refund(4, { status: "failed", amount: 2000, paid: 1500 }),
    ];
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.useRealTimers();
    vi.unstubAllEnvs();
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

async function openPage(path = "/admin/refunds", { settle = true } = {}) {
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

const LIST = "GET /admin/refunds";
const retryKey = (n) => `POST /admin/refunds/${ref(n)}/retry`;
const rows = (wrapper) => wrapper.findAll("[data-test=admin-refund-row]");
const refs = (wrapper) => rows(wrapper).map((row) => row.get("[data-test=row-ref]").text());
const rowFor = (wrapper, n) => rows(wrapper).find((row) => row.text().includes(ref(n)));
const statusOf = (wrapper, n) => rowFor(wrapper, n).get("[data-test=row-status]").text();
const errorOf = (wrapper, n) => rowFor(wrapper, n).find("[data-test=row-error]");
const retryButton = (wrapper, n) => rowFor(wrapper, n).find("[data-test=retry-refund]");
const count = (wrapper) => wrapper.get("[data-test=refunds-count]").text();
const chip = (wrapper, label) =>
    wrapper.findAll(".status-chip").find((button) => button.text().startsWith(label));
const buttonText = (wrapper, text) => wrapper.findAll("button").find((b) => b.text() === text);

describe("the organiser Refunds list over the real transport", () => {
    it("uses the real adapter and reads the server's envelope and counts", async () => {
        expect(app.useMocks).toBe(false);
        expect(app.api.defaults.withCredentials).toBe(true);
        const { wrapper } = await openPage();
        // updatedAt newest first.
        expect(refs(wrapper)).toEqual([ref(1), ref(2), ref(3), ref(4)]);
        expect(count(wrapper)).toBe("4 refunds · newest first");
        expect(server.log.map((e) => e.key)).toEqual([LIST]);
        expect(server.params(LIST)).toEqual([{}]);
        expect(chip(wrapper, "All").text()).toBe("All · 4");
        expect(chip(wrapper, "Pending").text()).toBe("Pending · 1");
        expect(chip(wrapper, "Refunded").text()).toBe("Refunded · 1");
        expect(chip(wrapper, "Failed").text()).toBe("Failed · 2");
        expect(statusOf(wrapper, 1)).toBe("Refund failed");
        expect(statusOf(wrapper, 2)).toBe("Refunded");
        expect(statusOf(wrapper, 3)).toBe("Refund pending");
    });

    it("shows Retry only on a failed refund that is not more than was paid", async () => {
        const { wrapper } = await openPage();
        expect(retryButton(wrapper, 1).exists()).toBe(true);
        for (const n of [2, 3, 4]) expect(retryButton(wrapper, n).exists()).toBe(false);
    });

    it("sends the status filter and moves to page 2 of 13 refunds", async () => {
        server.refunds = Array.from({ length: 13 }, (_, i) => refund(i + 1, { status: "failed" }));
        const { wrapper, router } = await openPage("/admin/refunds?status=failed&page=2");
        expect(server.params(LIST)).toEqual([{ status: "failed", page: "2" }]);
        expect(refs(wrapper)).toEqual([ref(13)]);
        expect(count(wrapper)).toBe("13 refunds · newest first");
        expect(router.currentRoute.value.query).toEqual({ status: "failed", page: "2" });
    });

    it("gives 12 a page and moves a page past the end to the last page", async () => {
        server.refunds = Array.from({ length: 13 }, (_, i) => refund(i + 1));
        const first = await openPage();
        expect(rows(first.wrapper)).toHaveLength(12);
        const { wrapper, router } = await openPage("/admin/refunds?page=9");
        expect(refs(wrapper)).toEqual([ref(13)]);
        expect(router.currentRoute.value.query).toEqual({ page: "2" });
        expect(server.params(LIST).slice(1)).toEqual([{ page: "9" }, { page: "2" }]);
    });

    it("starts again from page 1 when the server refuses the page number (422)", async () => {
        const { wrapper, router } = await openPage("/admin/refunds?page=100001");
        expect(server.params(LIST)).toEqual([{ page: "100001" }, {}]);
        expect(router.currentRoute.value.query).toEqual({});
        expect(rows(wrapper)).toHaveLength(4);
    });

    it("filters by a chip and sends that status", async () => {
        const { wrapper, router } = await openPage();
        await chip(wrapper, "Failed").trigger("click");
        await flushPromises();
        expect(server.params(LIST)).toEqual([{}, { status: "failed" }]);
        expect(refs(wrapper)).toEqual([ref(1), ref(4)]);
        expect(router.currentRoute.value.query).toEqual({ status: "failed" });
    });

    it("shows the empty state, and a no-match state with Show all", async () => {
        server.refunds = [];
        const empty = await openPage();
        expect(empty.wrapper.text()).toContain("No refunds yet");
        server.refunds = [refund(1)];
        const { wrapper } = await openPage("/admin/refunds?status=failed");
        expect(wrapper.text()).toContain("No failed refunds");
        await buttonText(wrapper, "Show all").trigger("click");
        await flushPromises();
        expect(refs(wrapper)).toEqual([ref(1)]);
    });

    it("shows a loading state until the first answer", async () => {
        const open = gate(LIST);
        const { wrapper } = await openPage("/admin/refunds", { settle: false });
        await flushPromises();
        expect(wrapper.text()).toContain("Loading refunds");
        open();
        await flushPromises();
        expect(rows(wrapper)).toHaveLength(4);
    });

    it("shows an error with Try again when the list fails", async () => {
        forceOnce(LIST, 500, { message: "Boom." });
        const { wrapper } = await openPage();
        expect(wrapper.text()).toContain("We could not load the refunds");
        expect(wrapper.text()).toContain("Check your connection and try again.");
        await buttonText(wrapper, "Try again").trigger("click");
        await flushPromises();
        expect(rows(wrapper)).toHaveLength(4);
        expect(server.count(LIST)).toBe(2);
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
        expect(wrapper.text()).toContain("We could not load the refunds");
        expect(wrapper.text()).toContain("Administrators only.");
        expect(wrapper.text()).not.toContain("Check your connection");
        expect(buttonText(wrapper, "Try again")).toBeUndefined();
        expect(rows(wrapper)).toHaveLength(0);
        expect(server.count(LIST)).toBe(1);
    });

    it("drops a late list answer after a filter change", async () => {
        const open = gate(LIST);
        const { wrapper, router } = await openPage("/admin/refunds", { settle: false });
        // The first answer is held; the second request (Failed) answers at once.
        await router.replace({ name: "AdminRefunds", query: { status: "failed" } });
        await flushPromises();
        expect(refs(wrapper)).toEqual([ref(1), ref(4)]);
        open();
        await flushPromises();
        expect(refs(wrapper)).toEqual([ref(1), ref(4)]);
        expect(chip(wrapper, "Failed").attributes("aria-pressed")).toBe("true");
    });

    it("keeps asking while a refund is pending, and stops once none is", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const { wrapper } = await openPage();
        expect(server.count(LIST)).toBe(1);
        await vi.advanceTimersByTimeAsync(3000);
        expect(server.count(LIST)).toBe(2);
        expect(statusOf(wrapper, 3)).toBe("Refund pending");
        server.settle();
        await vi.advanceTimersByTimeAsync(3000);
        expect(server.count(LIST)).toBe(3);
        expect(statusOf(wrapper, 3)).toBe("Refunded");
        await vi.advanceTimersByTimeAsync(10000);
        expect(server.count(LIST)).toBe(3);
    });
});

describe("retrying a failed refund over the real transport", () => {
    it("sends one POST with the CSRF token and no body, shows Pending, then Refunded from a read", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const { wrapper } = await openPage();
        server.refunds[2].status = "refunded"; // nothing else pending
        await retryButton(wrapper, 1).trigger("click");
        await flushPromises();

        expect(server.count(retryKey(1))).toBe(1);
        const sent = server.log.find((e) => e.key === retryKey(1));
        expect(sent.csrf).toBe("tok-1");
        expect(sent.body).toBeUndefined();
        // The answer was pending (attempts + 1); the toast says started, not done.
        expect(mocks.success).toEqual(["Retry started"]);
        expect(server.refunds[0]).toMatchObject({ status: "pending", attempts: 2 });
        // The list was read again, and the row says what that read said.
        expect(server.count(LIST)).toBe(2);
        expect(statusOf(wrapper, 1)).toBe("Refund pending");
        expect(errorOf(wrapper, 1).exists()).toBe(false);
        expect(chip(wrapper, "Pending").text()).toBe("Pending · 1");

        // The provider answers; only a later read shows Refunded.
        server.settle();
        expect(statusOf(wrapper, 1)).toBe("Refund pending");
        await vi.advanceTimersByTimeAsync(3000);
        expect(statusOf(wrapper, 1)).toBe("Refunded");
    });

    it("shows Refunded when the read after the retry already says so", async () => {
        const { wrapper } = await openPage();
        // The provider answers before the read that follows the retry.
        server.settleOnRead = true;
        await retryButton(wrapper, 1).trigger("click");
        await flushPromises();
        expect(statusOf(wrapper, 1)).toBe("Refunded");
        expect(mocks.success).toEqual(["Retry started"]);
    });

    it("sends one request for a double click", async () => {
        const open = gate(retryKey(1));
        const { wrapper } = await openPage();
        const button = retryButton(wrapper, 1);
        const first = button.trigger("click");
        const second = button.trigger("click");
        await Promise.all([first, second]);
        await flushPromises();
        expect(button.text()).toBe("Retrying");
        expect(button.attributes("disabled")).toBeDefined();
        open();
        await flushPromises();
        expect(server.count(retryKey(1))).toBe(1);
        expect(server.refunds[0].attempts).toBe(2);
    });

    it("409 not_failed shows the server's sentence and reads the list again", async () => {
        const { wrapper } = await openPage();
        // Another admin already retried it: this page still shows the failed row.
        server.refunds[0].status = "pending";
        await retryButton(wrapper, 1).trigger("click");
        await flushPromises();
        expect(errorOf(wrapper, 1).text()).toBe(NOT_FAILED);
        expect(mocks.success).toEqual([]);
        expect(server.count(LIST)).toBe(2);
        expect(statusOf(wrapper, 1)).toBe("Refund pending");
    });

    it("409 over_paid shows the server's sentence", async () => {
        const { wrapper } = await openPage();
        forceOnce(retryKey(1), 409, { code: "over_paid", message: OVER_PAID });
        await retryButton(wrapper, 1).trigger("click");
        await flushPromises();
        expect(errorOf(wrapper, 1).text()).toBe(OVER_PAID);
        expect(mocks.success).toEqual([]);
    });

    it("404 shows the server's sentence and reads the list again", async () => {
        const { wrapper } = await openPage();
        forceOnce(retryKey(1), 404, { message: "Refund not found." });
        await retryButton(wrapper, 1).trigger("click");
        await flushPromises();
        expect(errorOf(wrapper, 1).text()).toBe("Refund not found.");
        expect(server.count(LIST)).toBe(2);
    });

    it("a dropped connection is an unknown outcome: no success, no failure, a fresh read", async () => {
        const { wrapper } = await openPage();
        server.drop[retryKey(1)] = true; // the server accepted it; the answer never arrived
        await retryButton(wrapper, 1).trigger("click");
        await flushPromises();
        expect(errorOf(wrapper, 1).text()).toBe(UNKNOWN);
        expect(mocks.success).toEqual([]);
        expect(server.count(LIST)).toBe(2);
        // The read tells the truth: the retry was accepted.
        expect(statusOf(wrapper, 1)).toBe("Refund pending");
    });

    it("a 5xx is an unknown outcome too", async () => {
        const { wrapper } = await openPage();
        forceOnce(retryKey(1), 503, { message: "Service unavailable." });
        await retryButton(wrapper, 1).trigger("click");
        await flushPromises();
        expect(errorOf(wrapper, 1).text()).toBe(UNKNOWN);
        expect(mocks.success).toEqual([]);
        expect(statusOf(wrapper, 1)).toBe("Refund failed");
    });

    it("a late retry answer does not overwrite a newer list read", async () => {
        const { wrapper, router } = await openPage();
        const openRetry = gate(retryKey(1));
        await retryButton(wrapper, 1).trigger("click");
        await flushPromises();
        // The server took the retry and the provider already settled it.
        server.settle();
        // A newer read (the Refunded filter) shows it as Refunded.
        await router.replace({ name: "AdminRefunds", query: { status: "refunded" } });
        await flushPromises();
        expect(statusOf(wrapper, 1)).toBe("Refunded");
        // The quiet read after the late answer is held, so only the answer itself could change
        // the row, and it must not.
        const openList = gate(LIST);
        openRetry();
        await flushPromises();
        expect(statusOf(wrapper, 1)).toBe("Refunded");
        openList();
        await flushPromises();
        expect(statusOf(wrapper, 1)).toBe("Refunded");
    });

    it("drops a retry error for a row that is no longer on the page", async () => {
        const { wrapper, router } = await openPage();
        const open = gate(retryKey(1));
        forceOnce(retryKey(1), 409, { code: "not_failed", message: NOT_FAILED });
        await retryButton(wrapper, 1).trigger("click");
        await flushPromises();
        await router.replace({ name: "AdminRefunds", query: { status: "refunded" } });
        await flushPromises();
        expect(rows(wrapper).some((row) => row.text().includes(ref(1)))).toBe(false);
        open();
        await flushPromises();
        expect(wrapper.find("[data-test=row-error]").exists()).toBe(false);
    });

    it("sends nothing after the page closes", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const { wrapper } = await openPage();
        wrapper.unmount();
        mounted.splice(0);
        const before = server.log.length;
        await vi.advanceTimersByTimeAsync(10000);
        expect(server.log.length).toBe(before);
    });

    it("401 while retrying goes through the shared handler and sends no success", async () => {
        const { wrapper } = await openPage();
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        forceOnce(retryKey(1), 401, { message: "Sign in required." });
        await retryButton(wrapper, 1).trigger("click");
        await flushPromises();
        expect(handler).toHaveBeenCalled();
        expect(mocks.success).toEqual([]);
    });
});
