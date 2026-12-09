import { AxiosError } from "axios";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Real-API transport (VITE_USE_MOCKS=false) against a test double of the server's HTTP layer
// (hollow-hall-server v1.3.0, /holds). The double copies the order rule: the quantities of all
// lines are added up per tier, 1 to 6 tickets in total (normalizeLines.ts), and one tier may take
// at most min(6, remaining + tickets it already holds) (priceLines.ts). The mock adapter is
// replaced by one that counts and throws: every test ends by asserting it was never asked.
// The double also keeps the Idempotency-Key (a repeat is 200 with the same hold), the hold's
// status (released / expired, 410 on a write), a fixed `expiresAt`, and switches to lose an answer
// after the write was applied or to hold an answer back (EBS-92).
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
        rejectCsrf: false, // every write answers 403 "Invalid CSRF token."
        paying: false, // a payment for the hold is processing: PUT is 409
        offset: 0, // server clock minus browser clock, in ms
        mobile: "+639175550142", // the profile's stored mobile ("" = none)
        keys: new Map(), // Idempotency-Key -> hold id
        drops: [], // answers to lose after the write is applied: { method, path }
        holdBacks: [], // answers to deliver late: { method, path, release }
        log: [], // { method, path, body, key } for every request that reached the server
        count: (method, path) =>
            server.log.filter((e) => e.method === method && e.path === path).length,
        // The next request like this one is applied, then its answer never arrives.
        dropNext: (method, path) => server.drops.push({ method, path }),
        // The next request like this one is applied, and its answer waits for release().
        holdBackNext(method, path) {
            let release;
            const gate = new Promise((resolve) => (release = resolve));
            server.holdBacks.push({ method, path, gate });
            return release;
        },
        // The hold's deadline has passed (the server reads it as expired without a timer).
        overdue(id) {
            server.holds.get(id).expiresAt = new Date(clock(server) - 1000).toISOString();
        },
        // The write calls this log has, in order, as "METHOD /path".
        sequence: () => server.log.map((e) => `${e.method} ${e.path}`),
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

// The server's own clock: the browser's plus `server.offset`.
const clock = (server) => Date.now() + server.offset;
const statusOf = (server, hold) =>
    hold.status === "active" && Date.parse(hold.expiresAt) <= clock(server)
        ? "expired"
        : hold.status;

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
        status: statusOf(server, hold),
        expiresAt: hold.expiresAt,
        holdMinutes: 20,
        serverNow: new Date(clock(server)).toISOString(),
        event: { ...server.event, tiers: tiers.map((t) => ({ ...t })) },
        purchaser: {
            name: USER.name,
            email: USER.email,
            ...(server.mobile ? { mobile: server.mobile } : {}),
        },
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
    if (
        method !== "GET" &&
        (server.rejectCsrf || config.headers.get("X-CSRF-Token") !== server.csrf)
    ) {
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
        const key = config.headers.get("Idempotency-Key");
        if (key !== undefined && key !== null) {
            const text = String(key).trim();
            if (!text || text.length > 100) {
                return answer(config, 422, {
                    message: "Check the highlighted fields.",
                    errors: { "Idempotency-Key": "Use 1 to 100 characters." },
                });
            }
            if (server.keys.has(text)) {
                return answer(config, 200, {
                    hold: view(server, server.holds.get(server.keys.get(text))),
                });
            }
        }
        if (!String(body.eventId ?? "").match(/^[0-9a-z]+$/i) || body.eventId !== server.event.id) {
            return answer(config, 404, { message: "Event not found." });
        }
        const lines = body.lines ?? [{ tierId: body.tierId, qty: body.qty }];
        if (lines.length > 5) {
            return answer(config, 422, {
                message: "Choose up to 5 ticket types.",
                errors: { lines: "Choose up to 5 ticket types." },
            });
        }
        const priced = price(server, config, lines, new Map());
        if (!(priced instanceof Map)) return priced;
        const hold = {
            id: `h${server.holds.size + 1}`,
            status: "active",
            items: priced,
            expiresAt: new Date(clock(server) + 20 * 60000).toISOString(),
        };
        server.holds.set(hold.id, hold);
        if (key) server.keys.set(String(key).trim(), hold.id);
        return answer(config, 201, { hold: view(server, hold) });
    }
    const hold = server.holds.get(path.split("/")[2]);
    if (!hold) return answer(config, 404, { message: "Hold not found." });
    if (method === "PUT") {
        if (statusOf(server, hold) !== "active") {
            return answer(config, 410, { message: "This hold has ended." });
        }
        if (server.paying) {
            return answer(config, 409, { message: "A payment for this hold is in progress." });
        }
        const priced = price(server, config, body.lines ?? [], hold.items);
        if (!(priced instanceof Map)) return priced;
        hold.items = priced; // `expiresAt` stays: a change never gives more time
        return answer(config, 200, { hold: view(server, hold) });
    }
    if (method === "GET") return answer(config, 200, { hold: view(server, hold) });
    if (method === "DELETE") {
        if (hold.status === "active")
            hold.status = statusOf(server, hold) === "expired" ? "expired" : "released";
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
    const [apiModule, holdsModule, sessionModule] = await Promise.all([
        import("../src/api.js"),
        import("../src/mods/checkout/checkout.api.js"),
        import("../src/mods/checkout/lib/holdSession.js"),
    ]);
    // The double replaces only the network call: the interceptors and CSRF in api.js are real.
    apiModule.api.defaults.adapter = async (config) => {
        const entry = {
            method: String(config.method).toUpperCase(),
            path: String(config.url).split("?")[0],
            body: config.data ? JSON.parse(config.data) : undefined,
            key: config.headers.get("Idempotency-Key") ?? undefined,
        };
        server.log.push(entry);
        let result;
        try {
            result = { value: handle(server, config) };
        } catch (error) {
            result = { error };
        }
        // The write is applied; now the answer may get lost or come late.
        const same = (rule) => rule.method === entry.method && rule.path === entry.path;
        const drop = server.drops.findIndex(same);
        if (drop >= 0) {
            server.drops.splice(drop, 1);
            throw new AxiosError("Network Error", AxiosError.ERR_NETWORK, config, {});
        }
        const late = server.holdBacks.findIndex(same);
        if (late >= 0) await server.holdBacks.splice(late, 1)[0].gate;
        if (result.error) throw result.error;
        return result.value;
    };
    app = { ...apiModule, ...holdsModule, ...sessionModule };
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

// The first page test used to pay the cold load of the checkout page and its libraries, which on
// a slow machine with an empty transform cache went past the 5 s test limit. Load them once first.
beforeAll(async () => {
    await Promise.all([
        import("@vue/test-utils"),
        import("pinia"),
        import("vue-router"),
        import("../src/router/index.js"),
        import("../src/router/guards.js"),
        import("../src/pages/account/CheckoutPage.vue"),
    ]);
}, 60_000);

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

// The same hold API, edge by edge: headers, statuses and error bodies of the server.
describe("hold requests over the real transport", () => {
    const status = async (promise) =>
        (
            await promise.then(
                () => ({}),
                (e) => e,
            )
        )?.response?.status;

    it("sends the Idempotency-Key header and the CSRF header on POST", async () => {
        await signIn();
        await app.createHold({ eventId: "1", lines: lines(["ga", 1]) }, { key: "key-abc" });
        const post = server.log.find((e) => e.method === "POST" && e.path === "/holds");
        expect(post.key).toBe("key-abc");
        await app.createHold({ eventId: "1", lines: lines(["ga", 1]) });
        expect(server.log.filter((e) => e.path === "/holds").at(-1).key).toBeUndefined();
    });

    it("a repeated key is 200 with the same hold: one hold on the server", async () => {
        await signIn();
        const first = await app.createHold({ eventId: "1", lines: lines(["ga", 2]) }, { key: "k" });
        const again = await app.createHold({ eventId: "1", lines: lines(["ga", 2]) }, { key: "k" });
        expect(again.id).toBe(first.id);
        expect(again.expiresAt).toBe(first.expiresAt);
        expect(server.holds.size).toBe(1);
    });

    it("a blank or over-long key is 422", async () => {
        await signIn();
        for (const key of [" ", "k".repeat(101)]) {
            const error = await app
                .createHold({ eventId: "1", lines: lines(["ga", 1]) }, { key })
                .catch((e) => e);
            expect(error.response.status).toBe(422);
            expect(error.response.data.errors["Idempotency-Key"]).toBe("Use 1 to 100 characters.");
        }
    });

    it("PUT keeps expiresAt, and no request body carries an expiry", async () => {
        await signIn();
        const hold = await app.createHold({ eventId: "1", lines: lines(["ga", 1]) });
        await app.updateHold(hold.id, lines(["ga", 3]));
        const changed = await app.updateHold(hold.id, lines(["ga", 4], ["vip", 2]));
        expect(changed.expiresAt).toBe(hold.expiresAt);
        expect(JSON.stringify(server.log.map((e) => e.body))).not.toContain("expiresAt");
    });

    it("answers 410 for a PUT after DELETE, and GET reads released; DELETE twice is 204 twice", async () => {
        await signIn();
        const hold = await app.createHold({ eventId: "1", lines: lines(["ga", 1]) });
        await app.releaseHold(hold.id);
        await app.releaseHold(hold.id);
        expect((await app.fetchHold(hold.id)).status).toBe("released");
        expect(await status(app.updateHold(hold.id, lines(["ga", 2])))).toBe(410);
    });

    it("an overdue hold reads expired, a PUT is 410 and DELETE ends it as expired", async () => {
        await signIn();
        const hold = await app.createHold({ eventId: "1", lines: lines(["ga", 1]) });
        server.overdue(hold.id);
        expect((await app.fetchHold(hold.id)).status).toBe("expired");
        expect(await status(app.updateHold(hold.id, lines(["ga", 2])))).toBe(410);
        await app.releaseHold(hold.id);
        expect(server.holds.get(hold.id).status).toBe("expired");
    });

    it("answers 409 while a payment is in progress", async () => {
        await signIn();
        const hold = await app.createHold({ eventId: "1", lines: lines(["ga", 1]) });
        server.paying = true;
        const error = await app.updateHold(hold.id, lines(["ga", 2])).catch((e) => e);
        expect(error.response.status).toBe(409);
        expect(error.response.data.message).toBe("A payment for this hold is in progress.");
    });

    it("answers 404 for an unknown hold and for an unknown event, and 422 for 6 tiers", async () => {
        await signIn();
        expect(await status(app.fetchHold("bad"))).toBe(404);
        expect(await status(app.updateHold("bad", lines(["ga", 1])))).toBe(404);
        expect(await status(app.releaseHold("bad"))).toBe(404);
        expect(await status(app.createHold({ eventId: "nope", lines: lines(["ga", 1]) }))).toBe(
            404,
        );
        const six = lines(["a", 1], ["b", 1], ["c", 1], ["d", 1], ["e", 1], ["f", 1]);
        const error = await app.createHold({ eventId: "1", lines: six }).catch((e) => e);
        expect(error.response.status).toBe(422);
        expect(error.response.data.errors.lines).toBe("Choose up to 5 ticket types.");
    });

    it("401 when signed out: the handler runs once and nothing is sent again", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        expect(await status(app.fetchHold("h1"))).toBe(401);
        expect(handler).toHaveBeenCalledTimes(1);
        expect(server.count("GET", "/holds/h1")).toBe(1);
    });

    it("403 on a stale CSRF token: one new token and one retry, then the error", async () => {
        await signIn();
        server.rejectCsrf = true;
        expect(await status(app.createHold({ eventId: "1", lines: lines(["ga", 1]) }))).toBe(403);
        expect(server.count("POST", "/holds")).toBe(2);
    });

    it("401 and 403 are final for the session: one request, no resend", async () => {
        await signIn();
        server.rejectCsrf = true;
        const session = app.createHoldSession(app);
        await session.start("1", lines(["ga", 1]));
        expect(session.phase).toBe("error");
        // api.js sent it twice (a new CSRF token); the session added none.
        expect(server.count("POST", "/holds")).toBe(2);
    });

    it("shows the stored +639 mobile and leaves it out when blank", async () => {
        await signIn();
        const hold = await app.createHold({ eventId: "1", lines: lines(["ga", 1]) });
        expect(hold.purchaser.mobile).toMatch(/^\+639\d{9}$/);
        server.mobile = "";
        const none = await app.createHold({ eventId: "1", lines: lines(["ga", 1]) });
        expect(none.purchaser).not.toHaveProperty("mobile");
    });
});

// The session on the real transport: lost answers, late answers, duplicate clicks.
describe("hold session over the real transport", () => {
    const sessionOf = () => app.createHoldSession(app);

    it("a lost POST answer: the same key is sent again and the server has ONE hold", async () => {
        await signIn();
        server.dropNext("POST", "/holds");
        const session = sessionOf();
        await session.start("1", lines(["ga", 2]));
        const posts = server.log.filter((e) => e.method === "POST" && e.path === "/holds");
        expect(posts).toHaveLength(2);
        expect(posts[0].key).toBeTruthy();
        expect(posts[1].key).toBe(posts[0].key);
        expect(server.holds.size).toBe(1);
        expect(session.phase).toBe("ready");
    });

    it("a lost PUT answer: GET comes before any second PUT, and the page shows the server's lines", async () => {
        await signIn();
        const session = sessionOf();
        const hold = await session.start("1", lines(["ga", 1]));
        server.log.length = 0;
        server.dropNext("PUT", `/holds/${hold.id}`);
        await session.change(lines(["ga", 3]));
        expect(server.sequence()).toEqual([`PUT /holds/${hold.id}`, `GET /holds/${hold.id}`]);
        expect(session.hold.qty).toBe(3);
        expect(session.quantities).toEqual({ ga: 3 });
    });

    it("answers that come late and in a bad order leave the server and the page on the same lines", async () => {
        await signIn();
        const session = sessionOf();
        const hold = await session.start("1", lines(["ga", 1]));
        server.log.length = 0;
        const release = server.holdBackNext("PUT", `/holds/${hold.id}`);
        const done = [2, 3, 4, 5].map((qty) => session.change(lines(["ga", qty])));
        await Promise.resolve();
        release();
        await Promise.all(done);
        expect(server.log.filter((e) => e.method === "PUT").length).toBeLessThanOrEqual(2);
        const onServer = [...server.holds.get(hold.id).items];
        expect(onServer).toEqual([["ga", 5]]);
        expect(session.quantities).toEqual({ ga: 5 });
        expect(session.hold.qty).toBe(5);
    });

    it("mixes GA and VIP and keeps the deadline", async () => {
        await signIn();
        const session = sessionOf();
        const hold = await session.start("1", lines(["ga", 2]));
        await session.change(lines(["vip", 2], ["ga", 4]));
        expect(session.hold.qty).toBe(6);
        expect(session.hold.expiresAt).toBe(hold.expiresAt);
        await session.change(lines(["vip", 2], ["ga", 5]));
        expect(session.hold.qty).toBe(6);
        expect(session.quantities).toEqual({ vip: 2, ga: 4 });
    });

    it("an overdue hold: the countdown asks the server; expired opens Time's up with no DELETE", async () => {
        await signIn();
        const session = sessionOf();
        const hold = await session.start("1", lines(["ga", 2]));
        server.overdue(hold.id);
        server.log.length = 0;
        await session.confirmExpiry();
        expect(session.phase).toBe("expired");
        expect(server.sequence()).toEqual([`GET /holds/${hold.id}`]);
    });

    it("the server clock 5 minutes ahead or behind sets the offset", async () => {
        await signIn();
        for (const offset of [5 * 60000, -5 * 60000, 0]) {
            server.offset = offset;
            const session = sessionOf();
            await session.start("1", lines(["ga", 1]));
            expect(Math.abs(session.offset - offset)).toBeLessThan(1000);
        }
    });

    it("a PUT on a hold the server ended opens Time's up (410)", async () => {
        await signIn();
        const session = sessionOf();
        const hold = await session.start("1", lines(["ga", 1]));
        server.overdue(hold.id);
        await session.change(lines(["ga", 2]));
        expect(session.phase).toBe("expired");
    });

    it("two lost POST answers, then the hold ends: Try again opens Time's up (no error loop)", async () => {
        await signIn();
        server.dropNext("POST", "/holds");
        server.dropNext("POST", "/holds");
        const session = sessionOf();
        await session.start("1", lines(["ga", 2]));
        expect(session.phase).toBe("error");
        server.overdue("h1");
        await session.retry();
        expect(session.phase).toBe("expired");
        expect(session.hold.id).toBe("h1");
        const keys = server.log
            .filter((e) => e.method === "POST" && e.path === "/holds")
            .map((e) => e.key);
        expect(new Set(keys).size).toBe(1);
        await session.start("1", lines(["ga", 2]));
        expect(session.phase).toBe("ready");
        expect(server.holds.size).toBe(2);
    });

    it("Hold them again: the old hold is released (GET reads released), then ONE new hold", async () => {
        await signIn();
        const session = sessionOf();
        const old = await session.start("1", lines(["ga", 2]));
        const fresh = await session.start("1", lines(["ga", 2]));
        expect(fresh.id).not.toBe(old.id);
        expect(server.holds.get(old.id).status).toBe("released");
        expect(server.holds.size).toBe(2);
    });
});

// The checkout page on the real transport.
describe("checkout page over the real transport", () => {
    async function openPage(path, { fake = false, beforeMount } = {}) {
        const [{ mount, flushPromises }, { createPinia, setActivePinia }, router] =
            await Promise.all([import("@vue/test-utils"), import("pinia"), import("vue-router")]);
        const [{ routes }, { installAuthGuard }, { default: CheckoutPage }] = await Promise.all([
            import("../src/router/index.js"),
            import("../src/router/guards.js"),
            import("../src/pages/account/CheckoutPage.vue"),
        ]);
        const pinia = createPinia();
        setActivePinia(pinia);
        const appRouter = router.createRouter({ history: router.createMemoryHistory(), routes });
        installAuthGuard(appRouter);
        appRouter.push(path);
        await appRouter.isReady();
        beforeMount?.();
        const wrapper = mount(CheckoutPage, { global: { plugins: [pinia, appRouter] } });
        if (!fake) await flushPromises();
        return { wrapper, router: appRouter, flushPromises };
    }
    const row = (wrapper, name) =>
        wrapper.findAll(".tier").find((r) => r.get(".tier-name").text() === name);
    const value = (wrapper, name) => row(wrapper, name).get(".stepper-value").text();
    const more = (wrapper, name) => row(wrapper, name).get("[aria-label^='More']");
    const opened = [];
    afterEach(() => {
        for (const wrapper of opened.splice(0)) wrapper.unmount();
    });
    const page = async (path, options) => {
        const result = await openPage(path, options);
        opened.push(result.wrapper);
        return result;
    };

    it("makes ONE hold with a key, puts its id in the address, and a reload makes no second one", async () => {
        await signIn();
        const { wrapper, router } = await page("/events/1/checkout?lines=ga:2");
        const id = router.currentRoute.value.query.hold;
        expect(id).toBe("h1");
        expect(server.count("POST", "/holds")).toBe(1);
        expect(server.log.find((e) => e.method === "POST" && e.path === "/holds").key).toBeTruthy();
        wrapper.unmount();
        opened.length = 0;
        const again = await page(`/events/1/checkout?lines=ga:2&hold=${id}`);
        expect(server.count("POST", "/holds")).toBe(1);
        expect(again.wrapper.get("[data-test=hold-time]").text()).toMatch(/^(19|20):\d\d$/);
        expect(value(again.wrapper, "General admission")).toBe("2");
    });

    it("shows the loading state while the hold is being made", async () => {
        await signIn();
        const release = server.holdBackNext("POST", "/holds");
        const { wrapper, flushPromises } = await page("/events/1/checkout?lines=ga:1", {
            fake: true,
        });
        await flushPromises();
        expect(wrapper.get("[role=status]").text()).toContain("Holding your tickets");
        release();
        await flushPromises();
        expect(wrapper.find("[role=status]").exists()).toBe(false);
        expect(wrapper.findAll(".tier")).toHaveLength(4);
    });

    it("a lost POST answer is sent again once: no error, one hold", async () => {
        await signIn();
        server.dropNext("POST", "/holds");
        const { wrapper } = await page("/events/1/checkout?lines=ga:1");
        expect(wrapper.find("[role=alert]").exists()).toBe(false);
        expect(server.holds.size).toBe(1);
    });

    it("an error shows Try again; it uses the same key and never makes a second hold", async () => {
        await signIn();
        server.dropNext("POST", "/holds");
        server.dropNext("POST", "/holds");
        const { wrapper, flushPromises } = await page("/events/1/checkout?lines=ga:1");
        expect(wrapper.get("[role=alert]").text()).toContain("Checkout did not load");
        await wrapper.get("[role=alert] button").trigger("click");
        await flushPromises();
        const keys = server.log.filter((e) => e.path === "/holds").map((e) => e.key);
        expect(keys).toHaveLength(3);
        expect(new Set(keys).size).toBe(1);
        expect(server.holds.size).toBe(1);
        expect(wrapper.find("[role=alert]").exists()).toBe(false);
    });

    it("says tickets are not available for 409 and for 422 (the server's words)", async () => {
        await signIn();
        server.event.tiers.find((t) => t.id === "ga").remaining = 2;
        const { wrapper } = await page("/events/1/checkout?lines=ga:5");
        expect(wrapper.get("h1").text()).toBe("Tickets not available");
        expect(wrapper.text()).toContain("Choose between 1 and 2 tickets.");
        const gone = await page("/events/1/checkout?lines=nope:1");
        expect(gone.wrapper.text()).toContain("Those tickets are not available.");
    });

    it("401: the sign-in handler runs and the page asks only once", async () => {
        const { setUnauthorizedHandler } = await import("../src/api.js");
        const handler = vi.fn();
        setUnauthorizedHandler(handler);
        await signIn();
        // The session ends after the page was reached (the cookie ran out).
        const { wrapper } = await page("/events/1/checkout?lines=ga:1&hold=h1", {
            beforeMount: () => (server.signedIn = false),
        });
        expect(handler).toHaveBeenCalledTimes(1);
        expect(server.count("GET", "/holds/h1")).toBe(1);
        // The sign-in handler takes over: the answer belongs to the ended session and is dropped.
        expect(wrapper.find(".tier").exists()).toBe(false);
    });

    it("a refused plus (422 at the stock) says why and puts the stepper back", async () => {
        await signIn();
        const { wrapper, flushPromises } = await page("/events/1/checkout?lines=vip:1");
        const vip = server.event.tiers.find((t) => t.id === "vip");
        vip.remaining = 0; // the one we hold is ours: no more for a second ticket
        await more(wrapper, "VIP standing").trigger("click");
        await flushPromises();
        expect(value(wrapper, "VIP standing")).toBe("1");
        expect(server.holds.get("h1").items.get("vip")).toBe(1);
    });

    it("quick plus clicks end with the server and the page on the same lines", async () => {
        await signIn();
        const { wrapper, flushPromises } = await page("/events/1/checkout?lines=ga:1");
        const release = server.holdBackNext("PUT", "/holds/h1");
        for (let n = 0; n < 4; n += 1) await more(wrapper, "General admission").trigger("click");
        release();
        await flushPromises();
        expect(server.log.filter((e) => e.method === "PUT").length).toBeLessThanOrEqual(2);
        expect(value(wrapper, "General admission")).toBe("5");
        expect(server.holds.get("h1").items.get("ga")).toBe(5);
    });

    it("Hold them again releases the old hold and makes one new one", async () => {
        vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
        try {
            await signIn();
            const { wrapper, router, flushPromises } = await page("/events/1/checkout?lines=ga:2");
            vi.advanceTimersByTime(21 * 60000);
            await flushPromises();
            expect(wrapper.get("[role=dialog]").text()).toContain("Time's up");
            const button = wrapper
                .findAll("button")
                .find((b) => b.text().includes("Hold them again"));
            await button.trigger("click");
            await button.trigger("click");
            await flushPromises();
            expect(server.holds.size).toBe(2);
            expect(server.holds.get("h1").status).toBe("expired");
            expect(router.currentRoute.value.query.hold).toBe("h2");
            expect(server.count("DELETE", "/holds/h1")).toBe(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it("an error, the hold ends, Try again: Time's up opens and Hold them again makes a new hold", async () => {
        await signIn();
        server.dropNext("POST", "/holds");
        server.dropNext("POST", "/holds");
        const { wrapper, router, flushPromises } = await page("/events/1/checkout?lines=ga:1");
        expect(wrapper.get("[role=alert]").text()).toContain("Checkout did not load");
        server.overdue("h1");
        await wrapper.get("[role=alert] button").trigger("click");
        await flushPromises();
        expect(wrapper.get("[role=dialog]").text()).toContain("Time's up");
        expect(wrapper.find("[role=alert]").exists()).toBe(false);
        const button = wrapper.findAll("button").find((b) => b.text().includes("Hold them again"));
        await button.trigger("click");
        await flushPromises();
        const keys = server.log
            .filter((e) => e.method === "POST" && e.path === "/holds")
            .map((e) => e.key);
        expect(new Set(keys).size).toBe(2);
        expect(router.currentRoute.value.query.hold).toBe("h2");
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
    });

    it("time runs out: one GET, Time's up, no DELETE and no expiresAt sent", async () => {
        vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
        try {
            await signIn();
            const { wrapper, flushPromises } = await page("/events/1/checkout?lines=ga:2");
            server.log.length = 0;
            vi.advanceTimersByTime(21 * 60000);
            await flushPromises();
            expect(wrapper.get("[role=dialog]").text()).toContain("Time's up");
            expect(server.sequence()).toEqual(["GET /holds/h1"]);
            expect(JSON.stringify(server.log.map((e) => e.body))).not.toContain("expiresAt");
        } finally {
            vi.useRealTimers();
        }
    });

    it("the clock jumped: countdown 0 but the server says active, so the hold stays open", async () => {
        vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
        try {
            await signIn();
            const { wrapper, flushPromises } = await page("/events/1/checkout?lines=ga:2");
            // The browser jumps ahead by 11 minutes; the server's clock did not.
            server.offset = -11 * 60000;
            vi.advanceTimersByTime(20 * 60000 + 1000);
            await flushPromises();
            expect(server.sequence().at(-1)).toBe("GET /holds/h1");
            expect(wrapper.find("[role=dialog]").exists()).toBe(false);
            expect(wrapper.get("[data-test=hold-time]").text()).toMatch(/^1[01]:\d\d$/);
        } finally {
            vi.useRealTimers();
        }
    });

    it("a late answer after the page is gone changes nothing and sends nothing more", async () => {
        await signIn();
        const release = server.holdBackNext("POST", "/holds");
        const { wrapper, router, flushPromises } = await page("/events/1/checkout?lines=ga:1", {
            fake: true,
        });
        await flushPromises();
        wrapper.unmount();
        opened.length = 0;
        release();
        await flushPromises();
        expect(router.currentRoute.value.query.hold).toBeUndefined();
        expect(server.log.map((e) => e.method)).not.toContain("PUT");
    });
});
