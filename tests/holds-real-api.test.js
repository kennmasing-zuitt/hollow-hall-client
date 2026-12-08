import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Real-API transport (VITE_USE_MOCKS=false) against a test double of the server's HTTP layer
// (hollow-hall-server v1.3.0, /holds). The double copies the order rule: the quantities of all
// lines are added up per tier, 1 to 6 tickets in total (normalizeLines.ts), and one tier may take
// at most min(6, remaining + tickets it already holds) (priceLines.ts). The mock adapter is
// replaced by one that counts and throws: every test ends by asserting it was never asked.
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

const MAX = 6;
const SAME = "Choose between 1 and 6 tickets.";
const USER = { id: "u1", name: "Ana Reyes", email: "ana@example.com", role: "customer" };

function answer(config, status, data) {
    const response = { data, status, statusText: "", headers: {}, config, request: {} };
    if (status < 400) return response;
    throw new AxiosError(
        `Request failed with status code ${status}`,
        AxiosError.ERR_BAD_REQUEST,
        config,
        {},
        response,
    );
}

const refuse = (config, message, field = "qty") =>
    answer(config, 422, { message, errors: { [field]: message } });

function createServer(event) {
    const server = {
        event, // { id, title, startsAt, venue, acts, doorsAt, tiers } with `remaining` in each tier
        holds: new Map(), // id -> { id, userId, items: Map(tierId -> qty), expiresAt }
        signedIn: false,
        csrf: "tok-1",
        log: [], // { method, path, body } for every request that reached the server
        count: (method, path) =>
            server.log.filter((e) => e.method === method && e.path === path).length,
    };
    return server;
}

// Order rule of the server: sum of the merged lines, then the per-tier stock rule.
function price(server, config, rawLines, held) {
    const merged = new Map();
    for (const line of rawLines) {
        if (!Number.isInteger(line.qty) || line.qty < 0) return refuse(config, SAME);
        merged.set(line.tierId, (merged.get(line.tierId) ?? 0) + line.qty);
    }
    const kept = [...merged].filter(([, qty]) => qty > 0);
    const total = kept.reduce((sum, [, qty]) => sum + qty, 0);
    if (total < 1 || total > MAX) return refuse(config, SAME);
    for (const [tierId, qty] of kept) {
        const tier = server.event.tiers.find((t) => t.id === tierId);
        if (!tier) return answer(config, 409, { message: "Those tickets are not available." });
        const already = held.get(tierId) ?? 0;
        if (qty > already) {
            const most = Math.min(MAX, (tier.remaining ?? 0) + already);
            if (qty > most) return refuse(config, `Choose between 1 and ${most} tickets.`);
        }
    }
    return new Map(kept);
}

function view(server, hold) {
    const tiers = server.event.tiers;
    const items = [...hold.items].map(([tierId, qty]) => ({
        tierId,
        name: tiers.find((t) => t.id === tierId).name,
        qty,
    }));
    const first = tiers.find((t) => hold.items.has(t.id));
    return {
        id: hold.id,
        eventId: server.event.id,
        status: "active",
        expiresAt: hold.expiresAt,
        holdMinutes: 20,
        serverNow: new Date().toISOString(),
        event: { ...server.event, tiers: tiers.map((t) => ({ ...t })) },
        purchaser: { name: USER.name, email: USER.email, mobile: "" },
        items,
        qty: items.reduce((sum, i) => sum + i.qty, 0),
        total: items.reduce(
            (sum, i) => sum + i.qty * tiers.find((t) => t.id === i.tierId).price,
            0,
        ),
        lines: [
            ...items.map((i) => ({
                label: `${i.qty} × ${i.name}`,
                amount: i.qty * tiers.find((t) => t.id === i.tierId).price,
            })),
            { label: "Delivery · e-ticket", amount: 0 },
        ],
        tierId: first.id,
        tier: { id: first.id, name: first.name, type: first.type, vip: first.vip, inclusions: [] },
    };
}

function handle(server, config) {
    const method = String(config.method).toUpperCase();
    const path = String(config.url).split("?")[0];
    const body = config.data ? JSON.parse(config.data) : {};
    if (path === "/auth/csrf") return answer(config, 200, { token: server.csrf });
    if (method !== "GET" && config.headers.get("X-CSRF-Token") !== server.csrf) {
        return answer(config, 403, { message: "Invalid CSRF token." });
    }
    if (path === "/auth/sign-in") {
        server.signedIn = true;
        return answer(config, 200, { user: USER });
    }
    if (path === "/auth/me") {
        return server.signedIn
            ? answer(config, 200, { user: { ...USER, createdAt: "2026-01-01" } })
            : answer(config, 401, { message: "Sign in required." });
    }
    if (!path.startsWith("/holds")) return answer(config, 404, { message: "Not found." });
    if (!config.withCredentials || !server.signedIn) {
        return answer(config, 401, { message: "Sign in required." });
    }

    if (method === "POST" && path === "/holds") {
        const lines = body.lines ?? [{ tierId: body.tierId, qty: body.qty }];
        const priced = price(server, config, lines, new Map());
        if (!(priced instanceof Map)) return priced;
        const hold = {
            id: `h${server.holds.size + 1}`,
            items: priced,
            expiresAt: new Date(Date.now() + 20 * 60000).toISOString(),
        };
        server.holds.set(hold.id, hold);
        return answer(config, 201, { hold: view(server, hold) });
    }
    const hold = server.holds.get(path.split("/")[2]);
    if (!hold) return answer(config, 404, { message: "Hold not found." });
    if (method === "PUT") {
        const priced = price(server, config, body.lines ?? [], hold.items);
        if (!(priced instanceof Map)) return priced;
        hold.items = priced;
        return answer(config, 200, { hold: view(server, hold) });
    }
    if (method === "GET") return answer(config, 200, { hold: view(server, hold) });
    if (method === "DELETE") {
        server.holds.delete(hold.id);
        return answer(config, 204, null);
    }
    return answer(config, 404, { message: "Not found." });
}

let server;
let app;

beforeEach(async () => {
    mocks.calls = 0;
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.resetModules();
    const { mockEvents } = await import("../src/mocks/events.js");
    const base = structuredClone(mockEvents.find((e) => e.id === "1"));
    const stock = { ga: 200, vip: 38 };
    server = createServer({
        id: base.id,
        title: base.title,
        startsAt: base.startsAt,
        venue: base.venue,
        acts: base.acts ?? [],
        doorsAt: base.doorsAt,
        tiers: base.tiers.map((tier) => ({ ...tier, remaining: stock[tier.id] ?? tier.remaining })),
    });
    const [apiModule, holdsModule] = await Promise.all([
        import("../src/api.js"),
        import("../src/mods/checkout/checkout.api.js"),
    ]);
    // The double replaces only the network call: the interceptors and CSRF in api.js are real.
    apiModule.api.defaults.adapter = async (config) => {
        const entry = {
            method: String(config.method).toUpperCase(),
            path: String(config.url).split("?")[0],
            body: config.data ? JSON.parse(config.data) : undefined,
        };
        server.log.push(entry);
        return handle(server, config);
    };
    app = { ...apiModule, ...holdsModule };
});

afterEach(() => {
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.unstubAllEnvs();
});

const signIn = () => app.api.post("/auth/sign-in", { email: USER.email, password: "x" });
const lines = (...pairs) => pairs.map(([tierId, qty]) => ({ tierId, qty }));
const create = (...pairs) => app.createHold({ eventId: "1", lines: lines(...pairs) });
const refusal = async (promise) => {
    const error = await promise.then(
        () => null,
        (e) => e,
    );
    expect(error?.response?.status).toBe(422);
    return error.response.data;
};

describe("order limit over the real transport", () => {
    it("uses the real adapter", () => {
        expect(app.useMocks).toBe(false);
    });

    it("holds 1 and 6 tickets, and refuses 0 and 7 with errors.qty", async () => {
        await signIn();
        expect((await create(["ga", 1])).qty).toBe(1);
        expect((await create(["ga", 6])).qty).toBe(6);
        for (const qty of [0, 7]) {
            const body = await refusal(create(["ga", qty]));
            expect(body.message).toBe(SAME);
            expect(body.errors.qty).toBe(SAME);
        }
    });

    it("counts all tiers together: vip 2 + ga 4 is fine, vip 2 + ga 5 is not", async () => {
        await signIn();
        expect((await create(["vip", 2], ["ga", 4])).qty).toBe(6);
        const body = await refusal(create(["vip", 2], ["ga", 5]));
        expect(body.errors.qty).toBe(SAME);
    });

    it("adds duplicate tier lines up: ga 3 + ga 4 is 7", async () => {
        await signIn();
        await refusal(create(["ga", 3], ["ga", 4]));
        expect((await create(["ga", 3], ["ga", 3])).qty).toBe(6);
    });

    it("sends the request with the CSRF header and no total in the body", async () => {
        await signIn();
        await create(["ga", 2]);
        const post = server.log.find((e) => e.method === "POST" && e.path === "/holds");
        expect(post.body).toEqual({ eventId: "1", lines: lines(["ga", 2]) });
    });

    it("edits by PUT from 2 to 6, refuses 7, and the earlier 6 stay", async () => {
        await signIn();
        const hold = await create(["ga", 2]);
        expect((await app.updateHold(hold.id, lines(["ga", 6]))).qty).toBe(6);
        const body = await refusal(app.updateHold(hold.id, lines(["ga", 7])));
        expect(body.errors.qty).toBe(SAME);
        expect((await app.fetchHold(hold.id)).qty).toBe(6);
        const mixed = await refusal(app.updateHold(hold.id, lines(["ga", 3], ["vip", 4])));
        expect(mixed.errors.qty).toBe(SAME);
        expect((await app.fetchHold(hold.id)).qty).toBe(6);
    });

    it("does not let the limit bypass stock: remaining 2 refuses ga 3 under a total of 6", async () => {
        await signIn();
        server.event.tiers.find((t) => t.id === "ga").remaining = 2;
        const body = await refusal(create(["ga", 3]));
        expect(body.message).toBe("Choose between 1 and 2 tickets.");
        expect((await create(["ga", 2])).qty).toBe(2);
    });

    it("lets an edit reach remaining + already held, and no further", async () => {
        await signIn();
        const ga = server.event.tiers.find((t) => t.id === "ga");
        ga.remaining = 2;
        const hold = await create(["ga", 2]);
        ga.remaining = 0; // the two are ours now
        expect((await app.updateHold(hold.id, lines(["ga", 2]))).qty).toBe(2);
        const body = await refusal(app.updateHold(hold.id, lines(["ga", 3])));
        expect(body.message).toBe("Choose between 1 and 2 tickets.");
        ga.remaining = 2; // two more came back
        expect((await app.updateHold(hold.id, lines(["ga", 4]))).qty).toBe(4);
    });
});

describe("checkout page over the real transport", () => {
    it("sends one POST with 6 tickets and shows the Max 6 line", async () => {
        await signIn();
        const [{ mount, flushPromises }, { createPinia, setActivePinia }, router] =
            await Promise.all([import("@vue/test-utils"), import("pinia"), import("vue-router")]);
        const [{ routes }, { installAuthGuard }, { default: CheckoutPage }] = await Promise.all([
            import("../src/router/index.js"),
            import("../src/router/guards.js"),
            import("../src/pages/account/CheckoutPage.vue"),
        ]);
        const pinia = createPinia();
        setActivePinia(pinia);
        const history = router.createMemoryHistory();
        const appRouter = router.createRouter({ history, routes });
        installAuthGuard(appRouter);
        appRouter.push("/events/1/checkout?lines=vip:3,ga:3");
        await appRouter.isReady();
        const wrapper = mount(CheckoutPage, { global: { plugins: [pinia, appRouter] } });
        await flushPromises();
        try {
            const posts = server.log.filter((e) => e.method === "POST" && e.path === "/holds");
            expect(posts).toHaveLength(1);
            const sent = posts[0].body.lines.reduce((sum, line) => sum + line.qty, 0);
            expect(sent).toBe(6);
            expect(wrapper.get("[data-test=picker-note]").text()).toBe(
                "Max 6 tickets per order. VIP holders enter at Gate 1.",
            );
            for (const button of wrapper.findAll("[aria-label^='More']")) {
                expect(button.attributes("disabled")).toBeDefined();
            }
        } finally {
            wrapper.unmount();
        }
    });
});
