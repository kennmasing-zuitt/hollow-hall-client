import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Real-API transport (VITE_USE_MOCKS=false) against a test double of the server's HTTP layer
// (hollow-hall-server v1.3.0, payments module: GET /holds/:id/payment-options, POST
// /holds/:id/payments, GET /payments/:id). The mock adapter is replaced by one that counts and
// throws: every test ends by asserting it was never asked to handle a request.
//
// The double copies what the server does, written out again so it shares no code with the client:
// the body is strict (method, token, newsOptIn, simulate), a token is `tok_` or `pm_`, a repeated
// Idempotency-Key answers 200 with the same payment, one payment in flight per hold (409),
// `nextAction` for an e-wallet, a payment stays `processing` until the test settles it (the
// server settles only from its own read of the provider), and the 409 bodies carry no `code`.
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
// The way to a provider's page: recorded, not followed.
const provider = vi.hoisted(() => ({ visits: [] }));
vi.mock("../src/mods/payments/lib/leave.js", () => ({
    goToProvider: (router, url) => {
        provider.visits.push(url);
        return Promise.resolve();
    },
}));

const CSRF_MESSAGE = "Invalid CSRF token.";
const USER = { id: "u1", name: "Ana Reyes", email: "ana@example.com", role: "customer" };
const BOOKING = "HHB-261209-0001";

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
    let counter = 0;
    const server = {
        signedIn: true,
        csrf: "tok-1",
        holdStatus: "active",
        options: {
            provider: "fake",
            providerLabel: "Test payments",
            testMode: true,
            methods: ["card", "gcash"],
        },
        payments: new Map(), // id -> { view, holdId, key }
        keys: new Map(), // Idempotency-Key -> payment id
        outcomes: new Map(), // payment id -> "succeeded" | "failed:<code>"
        force: {}, // "METHOD /path" -> [status, data] | "network" (the next request only)
        gates: {}, // "METHOD /path" -> promise the answer waits for (the next request only)
        log: [], // { key, body, headers } for every request that reached the server
        count: (key) => server.log.filter((e) => e.key === key).length,
        bodies: (key) => server.log.filter((e) => e.key === key).map((e) => e.body),
        // The server read the provider and settled the payment.
        settle(id, outcome) {
            server.outcomes.set(id, outcome);
        },
        rotateCsrf() {
            counter += 1;
            server.csrf = `tok-${counter + 1}`;
        },
    };
    return server;
}

const expiresAt = () => new Date(Date.now() + 20 * 60000).toISOString();

function holdView(server) {
    return {
        id: "h1",
        eventId: "1",
        status: server.holdStatus,
        expiresAt: expiresAt(),
        holdMinutes: 20,
        serverNow: new Date().toISOString(),
        event: {
            id: "1",
            title: "WAKAS AT SIMULA",
            startsAt: "2026-12-20T10:00:00.000Z",
            venue: "SMDC Festival Grounds",
            tiers: [],
        },
        purchaser: { name: USER.name, email: USER.email },
        items: [{ tierId: "ga", name: "General admission", qty: 1 }],
        qty: 1,
        total: 2500,
        lines: [
            { label: "1 × General admission", amount: 2500 },
            { label: "Delivery · e-ticket", amount: 0 },
        ],
        tierId: "ga",
        tier: { id: "ga", name: "General admission", type: "ga", vip: false, inclusions: [] },
    };
}

function paymentView(server, entry) {
    const outcome = server.outcomes.get(entry.view.id);
    if (outcome === "succeeded") return { ...entry.view, status: "succeeded", bookingRef: BOOKING };
    if (outcome?.startsWith("failed:")) {
        return { ...entry.view, status: "failed", failureCode: outcome.slice(7) };
    }
    return entry.view;
}

function startPayment(server, config, body) {
    const key = config.headers.get("Idempotency-Key");
    if (key !== undefined && key !== null) {
        const text = String(key).trim();
        if (!text || text.length > 100) {
            return answer(config, 422, {
                message: "Check the highlighted fields.",
                errors: { "Idempotency-Key": "Use 1 to 100 characters." },
            });
        }
        const known = server.keys.get(text);
        if (known) {
            const entry = server.payments.get(known);
            return answer(config, 200, { payment: paymentView(server, entry) });
        }
    }
    const allowed = ["method", "token", "newsOptIn", "simulate"];
    const extra = Object.keys(body).filter((k) => !allowed.includes(k));
    if (extra.length) {
        return answer(config, 422, {
            message: "Check the highlighted fields.",
            errors: Object.fromEntries(
                extra.map((k) => [k, "Not accepted: card details never come to this server."]),
            ),
        });
    }
    if (body.token !== undefined && !/^(tok|pm)_[A-Za-z0-9_]+$/.test(body.token)) {
        return answer(config, 422, {
            message: "Check the highlighted fields.",
            errors: { token: "Invalid." },
        });
    }
    if (server.holdStatus === "paid") {
        return answer(config, 409, { message: "These tickets are already paid for." });
    }
    if (server.holdStatus !== "active") return answer(config, 410, { message: "Hold ended." });
    if ([...server.payments.values()].some((e) => paymentView(server, e).status === "processing")) {
        return answer(config, 409, { message: "A payment is already in progress." });
    }
    if (!server.options.methods.includes(body.method)) {
        return answer(config, 422, {
            message: "That way to pay is not available.",
            errors: { method: "Invalid." },
        });
    }
    if (body.method === "card" && !body.token) {
        return answer(config, 422, {
            message: "Card details are missing.",
            errors: { token: "Required." },
        });
    }
    const id = `p${server.payments.size + 1}`;
    const view = {
        id,
        method: body.method,
        status: "processing",
        amount: 2500,
        ref: `HHP-261209-${String(server.payments.size + 1).padStart(4, "0")}`,
    };
    server.payments.set(id, { view, holdId: "h1" });
    if (key) server.keys.set(String(key).trim(), id);
    if (body.token?.startsWith("tok_test_declined_")) server.settle(id, "failed:card_declined");
    if (body.token?.startsWith("tok_test_nofunds_")) server.settle(id, "failed:insufficient_funds");
    return answer(config, 201, {
        payment: view,
        ...(body.method === "card"
            ? {}
            : { nextAction: { type: "redirect", url: `https://fake-pay.invalid/approve/${id}` } }),
    });
}

function handle(server, config) {
    const method = String(config.method).toUpperCase();
    const path = String(config.url).split("?")[0];
    const body = typeof config.data === "string" ? JSON.parse(config.data) : (config.data ?? {});
    if (path === "/auth/csrf") {
        return server.signedIn
            ? answer(config, 200, { token: server.csrf })
            : answer(config, 401, { message: "Sign in required." });
    }
    if (!server.signedIn || !config.withCredentials) {
        return answer(config, 401, { message: "Sign in required." });
    }
    if (method !== "GET" && config.headers.get("X-CSRF-Token") !== server.csrf) {
        return answer(config, 403, { message: CSRF_MESSAGE });
    }
    if (path === "/auth/me") return answer(config, 200, { user: USER });
    if (path === "/holds/h1" && method === "GET")
        return answer(config, 200, { hold: holdView(server) });
    if (path === "/holds/h1/payment-options") return answer(config, 200, server.options);
    if (path === "/holds/h1/payments" && method === "POST")
        return startPayment(server, config, body);
    const read = /^\/payments\/([^/]+)$/.exec(path);
    if (read && method === "GET") {
        const entry = server.payments.get(read[1]);
        return entry
            ? answer(config, 200, { payment: paymentView(server, entry) })
            : answer(config, 404, { message: "Payment not found." });
    }
    return answer(config, 404, { message: "Not found." });
}

let server;
let app;
let PaymentPage;
const mounted = [];

beforeEach(async () => {
    mocks.calls = 0;
    provider.visits = [];
    sessionStorage.clear();
    localStorage.clear();
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.useFakeTimers({
        toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
    });
    vi.setSystemTime(new Date("2026-12-09T02:00:00.000Z"));
    vi.resetModules();
    server = createServer();
    const [apiModule, pinia, routerModule, vueRouter, page] = await Promise.all([
        import("../src/api.js"),
        import("pinia"),
        import("../src/router/index.js"),
        import("vue-router"),
        import("../src/pages/account/PaymentPage.vue"),
    ]);
    pinia.setActivePinia(pinia.createPinia());
    // The double replaces only the network call: the interceptors and CSRF in api.js are real.
    apiModule.api.defaults.adapter = async (config) => {
        const key = `${String(config.method).toUpperCase()} ${String(config.url).split("?")[0]}`;
        server.log.push({
            key,
            body: typeof config.data === "string" ? JSON.parse(config.data) : config.data,
            headers: {
                idempotency: config.headers.get("Idempotency-Key") ?? undefined,
                csrf: config.headers.get("X-CSRF-Token") ?? undefined,
            },
        });
        const forced = server.force[key];
        if (forced) delete server.force[key];
        if (forced === "network") throw new AxiosError("Network Error", "ERR_NETWORK", config);
        let result;
        let failure;
        try {
            result = forced ? answer(config, forced[0], forced[1]) : handle(server, config);
        } catch (error) {
            failure = error;
        }
        const held = server.gates[key];
        if (held) {
            delete server.gates[key];
            await held;
        }
        if (failure) throw failure;
        return result;
    };
    PaymentPage = page.default;
    app = {
        ...apiModule,
        pinia: pinia.createPinia(),
        makeRouter: () =>
            vueRouter.createRouter({
                history: vueRouter.createMemoryHistory(),
                routes: routerModule.routes,
            }),
    };
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.unstubAllEnvs();
    vi.useRealTimers();
});

function gate(key) {
    let open;
    server.gates[key] = new Promise((resolve) => (open = resolve));
    return open;
}

async function openPage(path = "/events/1/checkout/payment?hold=h1") {
    const router = app.makeRouter();
    router.push(path);
    await router.isReady();
    const wrapper = mount(PaymentPage, { global: { plugins: [app.pinia, router] } });
    mounted.push(wrapper);
    await flushPromises();
    return { wrapper, router };
}

async function advance(ms) {
    await vi.advanceTimersByTimeAsync(ms);
    await flushPromises();
}

const radios = (wrapper) => wrapper.findAll("input[type=radio]");
const hints = (wrapper) => wrapper.findAll(".pay-hint").map((n) => n.text());
const payButton = (wrapper) => wrapper.get("button.btn-primary");
async function fillCard(wrapper, number = "4242424242424242") {
    await wrapper.get("#card-number").setValue(number);
    await wrapper.get("#card-expiry").setValue("0829");
    await wrapper.get("#card-cvc").setValue("123");
    await wrapper.get("#card-name").setValue("Kenneth Masing");
}
async function payByCard(wrapper, number) {
    await radios(wrapper)[2].setValue(true);
    await fillCard(wrapper, number);
    await payButton(wrapper).trigger("click");
    await flushPromises();
}

describe("payments over the real transport", () => {
    it("uses the real adapter and sends cookies", () => {
        expect(app.useMocks).toBe(false);
        expect(app.api.defaults.withCredentials).toBe(true);
    });

    it("shows what the server sent: provider label, total, and only the methods it lists", async () => {
        const { wrapper } = await openPage();
        expect(wrapper.text()).toContain("Secure checkout · Test payments");
        expect(wrapper.text()).toContain("₱2,500");
        expect(radios(wrapper).map((r) => r.element.disabled)).toEqual([false, true, false]);
        expect(hints(wrapper)[1]).toBe("Coming soon");
        expect(wrapper.findAll(".pay-name").map((n) => n.text())).toEqual([
            "GCash",
            "Maya",
            "Credit or debit card",
        ]);
        expect(server.count("GET /holds/h1/payment-options")).toBe(1);
    });

    it("pays by card: one POST with a key and a tok_ token, then confirmation by the server's ref", async () => {
        const { wrapper, router } = await openPage();
        await payByCard(wrapper);
        expect(server.count("POST /holds/h1/payments")).toBe(1);
        const [post] = server.log.filter((e) => e.key === "POST /holds/h1/payments");
        expect(Object.keys(post.body).sort()).toEqual(["method", "newsOptIn", "token"]);
        expect(post.body.token).toMatch(/^tok_test_/);
        expect(post.headers.idempotency).toBeTruthy();
        expect(post.headers.csrf).toBe("tok-1");
        expect(wrapper.text()).toContain("Processing payment");
        expect(wrapper.text()).toContain("HHP-261209-0001");
        expect(router.currentRoute.value.name).toBe("CheckoutPayment");

        // Not paid until the server says so.
        await advance(2000);
        expect(router.currentRoute.value.name).toBe("CheckoutPayment");
        server.settle("p1", "succeeded");
        await advance(2000);
        expect(router.currentRoute.value.name).toBe("BookingConfirmation");
        expect(router.currentRoute.value.params.ref).toBe(BOOKING);
        expect(sessionStorage.getItem("hh-pending-payment:h1")).toBeNull();
    });

    it("a decline shows the reason, then a retry uses a new key and one payment succeeds", async () => {
        const { wrapper, router } = await openPage();
        await payByCard(wrapper, "4000000000000002");
        await advance(2000);
        expect(wrapper.get("[role=alert]").text()).toContain("Card declined by your bank");
        expect(payButton(wrapper).text()).toBe("Try card again");

        await fillCard(wrapper);
        await payButton(wrapper).trigger("click");
        await flushPromises();
        const keys = server.log
            .filter((e) => e.key === "POST /holds/h1/payments")
            .map((e) => e.headers.idempotency);
        expect(keys).toHaveLength(2);
        expect(keys[0]).not.toBe(keys[1]);
        server.settle("p2", "succeeded");
        await advance(2000);
        expect(router.currentRoute.value.name).toBe("BookingConfirmation");
        const succeeded = [...server.payments.keys()].filter(
            (id) => server.outcomes.get(id) === "succeeded",
        );
        expect(succeeded).toEqual(["p2"]);
    });

    it("an e-wallet start sends the buyer to nextAction.url; coming back reads the payment", async () => {
        const { wrapper, router } = await openPage();
        await payButton(wrapper).trigger("click");
        await flushPromises();
        expect(provider.visits).toEqual(["https://fake-pay.invalid/approve/p1"]);
        expect(sessionStorage.getItem("hh-pending-payment:h1")).toBe("p1");
        // The redirect proves nothing: no confirmation, no poll while the buyer is away.
        await advance(10000);
        expect(router.currentRoute.value.name).toBe("CheckoutPayment");
        expect(server.count("GET /payments/p1")).toBe(0);
        wrapper.unmount();

        // The buyer comes back to the payment page: it reads the payment first.
        const back = await openPage("/events/1/checkout/payment?hold=h1&return=p1");
        expect(server.count("GET /payments/p1")).toBe(1);
        expect(back.wrapper.text()).toContain("Processing payment");
        expect(back.router.currentRoute.value.name).toBe("CheckoutPayment");
        server.settle("p1", "succeeded");
        await advance(2000);
        expect(back.router.currentRoute.value.name).toBe("BookingConfirmation");
        expect(back.router.currentRoute.value.params.ref).toBe(BOOKING);
        expect(server.count("POST /holds/h1/payments")).toBe(1);
    });

    it("a return with no payment behind it does not go to the confirmation", async () => {
        const { wrapper, router } = await openPage("/events/1/checkout/payment?hold=h1&return=p1");
        expect(router.currentRoute.value.name).toBe("CheckoutPayment");
        expect(payButton(wrapper).text()).toBe("Pay ₱2,500 with GCash");
        expect(server.count("GET /payments/p1")).toBe(0);
    });

    it("loading: the order is a spinner until the server answers", async () => {
        const open = gate("GET /holds/h1/payment-options");
        const router = app.makeRouter();
        router.push("/events/1/checkout/payment?hold=h1");
        await router.isReady();
        const wrapper = mount(PaymentPage, { global: { plugins: [app.pinia, router] } });
        mounted.push(wrapper);
        await flushPromises();
        expect(wrapper.text()).toContain("Loading your order");
        expect(wrapper.find("button.btn-primary").exists()).toBe(false);
        open();
        await flushPromises();
        expect(wrapper.text()).not.toContain("Loading your order");
        expect(payButton(wrapper).exists()).toBe(true);
    });

    it("empty: no methods listed means every row says Coming soon and Pay is off", async () => {
        server.options.methods = [];
        const { wrapper } = await openPage();
        expect(radios(wrapper).every((r) => r.element.disabled)).toBe(true);
        expect(hints(wrapper)).toEqual(["Coming soon", "Coming soon", "Coming soon"]);
        expect(payButton(wrapper).element.disabled).toBe(true);
    });

    it("a row the server lists later turns on by itself on the next load", async () => {
        const first = await openPage();
        expect(radios(first.wrapper)[1].element.disabled).toBe(true);
        first.wrapper.unmount();
        server.options.methods = ["card", "gcash", "maya"];
        const again = await openPage();
        expect(radios(again.wrapper)[1].element.disabled).toBe(false);
        expect(hints(again.wrapper)[1]).toBe("Opens the Maya app");
    });

    it("error 503 shows the server's sentence and Try again loads when it is back", async () => {
        server.force["GET /holds/h1/payment-options"] = [
            503,
            { message: "Payments are not available right now. Try again later." },
        ];
        const { wrapper } = await openPage();
        expect(wrapper.get("[role=alert]").text()).toContain("Payment did not load");
        expect(wrapper.text()).toContain("Payments are not available right now. Try again later.");
        await wrapper.get("[role=alert] button").trigger("click");
        await flushPromises();
        expect(payButton(wrapper).exists()).toBe(true);
    });

    it("error with no answer (network) shows Try again, then loads", async () => {
        server.force["GET /holds/h1/payment-options"] = "network";
        const { wrapper } = await openPage();
        expect(wrapper.text()).toContain("We could not load the payment step");
        await wrapper.get("[role=alert] button").trigger("click");
        await flushPromises();
        expect(payButton(wrapper).exists()).toBe(true);
    });

    it("validation: a 422 from the server shows its message and the buyer can press again", async () => {
        const { wrapper } = await openPage();
        server.force["POST /holds/h1/payments"] = [
            422,
            { message: "That way to pay is not available.", errors: { method: "Invalid." } },
        ];
        await payButton(wrapper).trigger("click");
        await flushPromises();
        expect(wrapper.text()).toContain("That way to pay is not available.");
        expect(payButton(wrapper).element.disabled).toBe(false);
        expect(server.count("POST /holds/h1/payments")).toBe(1);
    });

    it("401: the unauthorized handler runs once and the payment is not sent again", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        const { wrapper } = await openPage();
        await app.fetchCsrf(); // the token is cached; the session ends under the open tab
        server.signedIn = false;
        await payButton(wrapper).trigger("click");
        await flushPromises();
        expect(handler).toHaveBeenCalledTimes(1);
        expect(server.count("POST /holds/h1/payments")).toBe(1); // sent once, never again
        expect(wrapper.text()).not.toContain("Processing payment");
    });

    it("403 CSRF: one fresh token, one retry, one payment", async () => {
        const { wrapper } = await openPage();
        await payButton(wrapper).trigger("click"); // first press gets the token
        await flushPromises();
        expect(server.count("POST /holds/h1/payments")).toBe(1);
        wrapper.unmount();
        server.payments.clear();
        server.keys.clear();
        server.log.length = 0;

        server.rotateCsrf();
        const again = await openPage();
        server.log.length = 0;
        await payButton(again.wrapper).trigger("click");
        await flushPromises();
        const posts = server.log.filter((e) => e.key === "POST /holds/h1/payments");
        expect(posts).toHaveLength(2);
        expect(posts[0].headers.csrf).not.toBe(posts[1].headers.csrf);
        expect(posts[1].headers.csrf).toBe(server.csrf);
        // Same attempt, same key: the server would not make a second payment.
        expect(posts[0].headers.idempotency).toBe(posts[1].headers.idempotency);
        expect(server.payments.size).toBe(1);
    });

    it("an answer that arrives after the page is gone changes nothing", async () => {
        const { wrapper, router } = await openPage();
        await payByCard(wrapper);
        const open = gate("GET /payments/p1");
        await advance(2000);
        wrapper.unmount();
        const moves = [];
        router.afterEach((to) => moves.push(to.fullPath));
        server.settle("p1", "succeeded");
        open();
        await advance(4000);
        expect(moves).toEqual([]); // no confirmation: nobody is on this page any more
        expect(server.count("GET /payments/p1")).toBe(1);
        expect(sessionStorage.getItem("hh-pending-payment:h1")).toBe("p1");
    });

    it("leaving and coming back finds the same payment and makes no second one", async () => {
        const first = await openPage();
        await payByCard(first.wrapper);
        first.wrapper.unmount();
        const second = await openPage();
        expect(second.wrapper.text()).toContain("Processing payment");
        expect(server.count("POST /holds/h1/payments")).toBe(1);
        server.settle("p1", "succeeded");
        await advance(2000);
        expect(second.router.currentRoute.value.name).toBe("BookingConfirmation");
    });
});

describe("card data never leaves the page", () => {
    const DIGITS = /\d{13,19}/;

    it("our POST body is only method, token and newsOptIn; no card digits anywhere we write", async () => {
        const logs = ["log", "info", "warn", "error", "debug"].map((name) =>
            vi.spyOn(console, name).mockImplementation(() => {}),
        );
        const { wrapper } = await openPage();
        await payByCard(wrapper, "4242 4242 4242 4242");
        await advance(2000);
        for (const entry of server.log) {
            expect(JSON.stringify(entry), entry.key).not.toMatch(DIGITS);
        }
        const [body] = server.bodies("POST /holds/h1/payments");
        expect(Object.keys(body).sort()).toEqual(["method", "newsOptIn", "token"]);
        expect(JSON.stringify(body)).not.toContain("123");
        for (const store of [localStorage, sessionStorage]) {
            expect(JSON.stringify({ ...store })).not.toMatch(DIGITS);
        }
        for (const spy of logs) expect(JSON.stringify(spy.mock.calls)).not.toMatch(DIGITS);
        expect(wrapper.html()).not.toContain("4242");
    });

    it("the payments source has no console call, and web storage only for the payment id", () => {
        const files = [];
        const walk = (dir) => {
            for (const name of readdirSync(dir)) {
                const path = join(dir, name);
                if (statSync(path).isDirectory()) walk(path);
                else files.push(path);
            }
        };
        walk("src/mods/payments");
        files.push("src/pages/account/PaymentPage.vue");
        for (const file of files) {
            const source = readFileSync(file, "utf8");
            expect(source, file).not.toContain("console.");
            if (file.endsWith("paymentSession.js")) {
                expect(source).not.toContain("localStorage");
                expect(
                    [...source.matchAll(/\.setItem\(([^)]*\))?[^)]*\)/g)].map((m) => m[0]),
                ).toEqual([".setItem(pointerKey(holdId), id)"]);
            } else {
                expect(source, file).not.toMatch(/\b(session|local)Storage\b|document\.cookie/);
            }
        }
    });
});
