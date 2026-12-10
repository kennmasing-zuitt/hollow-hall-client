import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Regression over the real transport (VITE_USE_MOCKS=false), EBS-101 / FE-052. One test double of the
// server's HTTP layer (hollow-hall-server v1.3.0) with TWO sessions, each with its own CSRF token, and
// the sentences the server really sends: "Sign in required.", "Invalid CSRF token.",
// "Administrators only.", "Booking not found.". The pieces under test are the client's: api.js (epoch,
// CSRF retry, 401 handler), the module API functions, and the helpers that classify an answer. The
// mock adapter is replaced by one that counts and throws: every test ends by asserting it was never
// asked. The browser-side proof of the same cases is `verify -- flow real-resilience`.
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

const REF = "HHB-261210-0001";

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

// The cookie the page holds is `server.cookie`: "" (none), "A", "B" or "admin". Each has its own
// CSRF token; ending a session (reset) makes its cookie unknown.
function createServer() {
    const server = {
        cookie: "A",
        sessions: new Map([
            ["A", { token: "csrf-A", role: "customer" }],
            ["B", { token: "csrf-B", role: "customer" }],
            ["admin", { token: "csrf-admin", role: "admin" }],
        ]),
        log: [], // { method, path, cookie, csrf } for every request that reached the server
        booking: { ref: REF, owner: "A", status: "confirmed", refund: null, cancelledAt: null },
        replies: [],
        refund: { status: "failed", attempts: 1 },
        holdsByKey: new Map(),
        drops: [], // answers to lose after the write is applied: { method, path, as: "network" | 500 }
        late: [], // { path, gate }: a 401 that arrives after the session changed
        count: (method, path) =>
            server.log.filter((e) => e.method === method && e.path === path).length,
        loseNext: (method, path, as = "network") => server.drops.push({ method, path, as }),
        endSession(name) {
            server.sessions.delete(name);
        },
    };
    return server;
}

function handle(server, config) {
    const method = String(config.method).toUpperCase();
    const path = String(config.url).split("?")[0];
    const session = server.sessions.get(server.cookie);
    const csrf = config.headers.get("X-CSRF-Token");
    if (path === "/auth/csrf") {
        if (!session) return answer(config, 200, { token: "csrf-anonymous" });
        return answer(config, 200, { token: session.token });
    }
    if (path === "/auth/sign-in" && method === "POST") {
        const body = JSON.parse(config.data);
        server.cookie = body.as;
        return answer(config, 200, { user: { id: body.as, role: "customer" } });
    }
    if (path === "/auth/sign-out" && method === "POST") {
        if (csrf !== (session?.token ?? "csrf-anonymous"))
            return answer(config, 403, { message: "Invalid CSRF token." });
        server.cookie = "";
        return answer(config, 204, null);
    }
    if (method !== "GET" && csrf !== (session?.token ?? "csrf-anonymous")) {
        return answer(config, 403, { message: "Invalid CSRF token." });
    }
    if (!session) return answer(config, 401, { message: "Sign in required." });
    if (path.startsWith("/admin/") && session.role !== "admin") {
        return answer(config, 403, { message: "Administrators only." });
    }
    if (path === `/bookings/${REF}` && method === "GET") {
        if (server.cookie !== server.booking.owner)
            return answer(config, 404, { message: "Booking not found." });
        return answer(config, 200, { booking: { ...server.booking, serverNow: "x" } });
    }
    if (path === `/bookings/${REF}/cancel` && method === "POST") {
        if (server.cookie !== server.booking.owner)
            return answer(config, 404, { message: "Booking not found." });
        if (server.booking.status === "cancelled")
            return answer(config, 409, {
                message: "This booking cannot be cancelled.",
                code: "not_cancellable",
            });
        server.booking.status = "cancelled";
        server.booking.refund = { status: "pending" };
        return answer(config, 200, { booking: { ...server.booking } });
    }
    if (path === `/admin/enquiries/HHE-261210-0001/replies` && method === "POST") {
        server.replies.push(JSON.parse(config.data).message);
        return answer(config, 201, { reply: { deliveryStatus: "sent" } });
    }
    if (path === `/admin/refunds/${REF}/retry` && method === "POST") {
        server.refund = { status: "pending", attempts: server.refund.attempts + 1 };
        return answer(config, 200, { refund: server.refund });
    }
    if (path === "/holds" && method === "POST") {
        const key = config.headers.get("Idempotency-Key");
        if (server.holdsByKey.has(key))
            return answer(config, 200, { hold: server.holdsByKey.get(key) });
        const hold = { id: `h${server.holdsByKey.size + 1}`, status: "active" };
        server.holdsByKey.set(key, hold);
        return answer(config, 201, { hold });
    }
    return answer(config, 404, { message: "Not found." });
}

let server;
let app;

beforeEach(async () => {
    mocks.calls = 0;
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.resetModules();
    server = createServer();
    const [
        apiModule,
        bookings,
        adminRefunds,
        adminEnquiries,
        checkout,
        hold,
        cancel,
        adminLib,
        enq,
    ] = await Promise.all([
        import("../src/api.js"),
        import("../src/mods/bookings/bookings.api.js"),
        import("../src/mods/admin-refunds/admin-refunds.api.js"),
        import("../src/mods/admin-enquiries/admin-enquiries.api.js"),
        import("../src/mods/checkout/checkout.api.js"),
        import("../src/mods/checkout/lib/hold.js"),
        import("../src/mods/refunds/lib/cancel.js"),
        import("../src/mods/admin-refunds/lib/adminRefunds.js"),
        import("../src/mods/admin-enquiries/lib/adminEnquiries.js"),
    ]);
    // The double replaces only the network call: the interceptors and CSRF in api.js are real.
    apiModule.api.defaults.adapter = async (config) => {
        const entry = {
            method: String(config.method).toUpperCase(),
            path: String(config.url).split("?")[0],
            cookie: server.cookie,
            csrf: config.headers.get("X-CSRF-Token") ?? null,
        };
        server.log.push(entry);
        const lateAt = server.late.findIndex((l) => l.path === entry.path);
        if (lateAt >= 0) {
            // The answer arrives after the session changed: still the old session's 401.
            await server.late.splice(lateAt, 1)[0].gate;
            return answer(config, 401, { message: "Sign in required." });
        }
        let result;
        try {
            result = { value: handle(server, config) };
        } catch (error) {
            result = { error };
        }
        const dropAt = server.drops.findIndex(
            (d) => d.method === entry.method && d.path === entry.path,
        );
        if (dropAt >= 0) {
            const drop = server.drops.splice(dropAt, 1)[0];
            if (drop.as === "network")
                throw new AxiosError("Network Error", AxiosError.ERR_NETWORK, config, {});
            return answer(config, drop.as, { message: "Something went wrong." });
        }
        if (result.error) throw result.error;
        return result.value;
    };
    app = {
        ...apiModule,
        ...bookings,
        ...adminRefunds,
        ...adminEnquiries,
        ...checkout,
        ...hold,
        ...cancel,
        ...adminLib,
        ...enq,
    };
});

afterEach(() => {
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.unstubAllEnvs();
});

const failure = async (promise) =>
    promise.then(
        () => null,
        (error) => error,
    );

describe("stale identity over the real transport", () => {
    it("uses the real adapter", () => {
        expect(app.useMocks).toBe(false);
    });

    it("a session that ended on the server: the next private call is 401 and the handler runs once", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        expect((await app.fetchBooking(REF)).ref).toBe(REF);
        server.endSession("A"); // a password reset from another device
        const error = await failure(app.fetchBooking(REF));
        expect(error.response.status).toBe(401);
        expect(error.response.data.message).toBe("Sign in required.");
        expect(handler).toHaveBeenCalledTimes(1);
        expect(server.count("GET", `/bookings/${REF}`)).toBe(2);
        app.setUnauthorizedHandler(null);
    });

    it("a late 401 from the old session does not sign out the new one", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        let open;
        const gate = new Promise((resolve) => (open = resolve));
        server.late.push({ path: `/bookings/${REF}`, gate });
        const slow = failure(app.fetchBooking(REF)); // sent in session 1
        await vi.waitFor(() => expect(server.count("GET", `/bookings/${REF}`)).toBe(1));
        await app.api.post("/auth/sign-in", { as: "A" }); // session 2 starts: a new epoch
        const token = await app.fetchCsrf();
        open();
        const error = await slow;
        expect(error.response.status).toBe(401);
        expect(handler).not.toHaveBeenCalled();
        // The new session's token is still the one in use: the next write goes through.
        expect((await app.cancelBooking(REF)).status).toBe("cancelled");
        expect(server.log.at(-1).csrf).toBe(token);
        app.setUnauthorizedHandler(null);
    });

    it("a customer whose cookie is under an organiser's page gets the server's 403 sentence", async () => {
        server.cookie = "B";
        const error = await failure(app.listAdminRefunds());
        expect(error.response.status).toBe(403);
        expect(error.response.data.message).toBe("Administrators only.");
    });
});

describe("cookie and CSRF over the real transport", () => {
    it("every write carries X-CSRF-Token; reads do not need one", async () => {
        await app.cancelBooking(REF);
        const write = server.log.find((e) => e.method === "POST" && e.path.endsWith("/cancel"));
        expect(write.csrf).toBe("csrf-A");
        expect(server.log.find((e) => e.path === "/auth/csrf")).toBeTruthy();
    });

    it("another session's token is refused 403; the client takes a new token once and sends again", async () => {
        await app.fetchCsrf(); // the page holds A's token
        server.cookie = "B"; // the cookie in the browser changed under the open page
        await app.api.post("/auth/sign-out", undefined).catch(() => {});
        // sign-out above used the stale token: one 403, one new token, one resend (204)
        const signOut = server.log.filter((e) => e.path === "/auth/sign-out");
        expect(signOut.map((e) => e.csrf)).toEqual(["csrf-A", "csrf-B"]);
        expect(server.cookie).toBe("");
    });

    it("a second 403 is final: the error reaches the page, no loop", async () => {
        server.sessions.get("A").token = "csrf-rotated-twice";
        const original = server.sessions.get("A");
        // The server keeps refusing: it answers every write 403 "Invalid CSRF token.".
        server.sessions.set("A", {
            get token() {
                return `never-${Math.random()}`;
            },
            role: original.role,
        });
        const error = await failure(app.cancelBooking(REF));
        expect(error.response.status).toBe(403);
        expect(error.response.data.message).toBe("Invalid CSRF token.");
        expect(server.count("POST", `/bookings/${REF}/cancel`)).toBe(2);
    });

    it("no cookie: a write is 401 'Sign in required.' and the handler runs once", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        server.cookie = "";
        const error = await failure(
            app.createHold({ eventId: "1", lines: [{ tierId: "t", qty: 1 }] }),
        );
        expect(error.response.status).toBe(401);
        expect(error.response.data.message).toBe("Sign in required.");
        expect(handler).toHaveBeenCalledTimes(1);
        app.setUnauthorizedHandler(null);
    });

    it("the token changes with the session: sign-in and sign-out each start a new one", async () => {
        await app.cancelBooking(REF);
        await app.api.post("/auth/sign-in", { as: "B" });
        await app.api.post("/auth/sign-out");
        await app.api.post("/auth/sign-in", { as: "A" });
        const tokens = server.log.filter((e) => e.method === "POST" && e.csrf).map((e) => e.csrf);
        expect(tokens.length).toBeGreaterThanOrEqual(4);
        expect(tokens.every(Boolean)).toBe(true);
        // A's first write used A's token; B's session never reused it.
        expect(tokens[0]).toBe("csrf-A");
        expect(new Set(tokens).size).toBeGreaterThan(1);
    });
});

describe("ownership and organiser-only denials over the real transport", () => {
    it("a customer reading or cancelling someone else's booking gets 404 'Booking not found.'", async () => {
        server.cookie = "B";
        const read = await failure(app.fetchBooking(REF));
        const cancel = await failure(app.cancelBooking(REF));
        expect(read.response.status).toBe(404);
        expect(read.response.data.message).toBe("Booking not found.");
        expect(cancel.response.status).toBe(404);
        expect(app.cancelOutcome(cancel)).toBe("gone");
        expect(server.booking.status).toBe("confirmed");
    });

    it("the organiser reading a customer's booking as a customer gets 404, not the booking", async () => {
        server.cookie = "admin";
        const read = await failure(app.fetchBooking(REF));
        expect(read.response.status).toBe(404);
    });

    it("a customer on the organiser's routes is 403 'Administrators only.' on every write and read", async () => {
        server.cookie = "B";
        const tries = [
            app.listAdminRefunds(),
            app.retryRefund(REF),
            app.listAdminEnquiries(),
            app.replyToEnquiry("HHE-261210-0001", "hello"),
        ];
        for (const error of await Promise.all(tries.map(failure))) {
            expect(error.response.status).toBe(403);
            expect(error.response.data.message).toBe("Administrators only.");
        }
        expect(server.replies).toEqual([]);
        expect(server.refund.attempts).toBe(1);
    });

    it("the organiser's retry and reply reach the server with the CSRF header", async () => {
        server.cookie = "admin";
        await app.retryRefund(REF);
        await app.replyToEnquiry("HHE-261210-0001", "hello");
        const writes = server.log.filter(
            (e) => e.method === "POST" && e.path.startsWith("/admin/"),
        );
        expect(writes).toHaveLength(2);
        expect(writes.every((e) => e.csrf === "csrf-admin")).toBe(true);
    });
});

describe("unknown write outcomes over the real transport", () => {
    it("a cancel whose answer is lost: the client says 'unknown' and a read shows it committed once", async () => {
        server.loseNext("POST", `/bookings/${REF}/cancel`);
        const error = await failure(app.cancelBooking(REF));
        expect(app.cancelOutcome(error)).toBe("unknown");
        const now = await app.fetchBooking(REF);
        expect(now.status).toBe("cancelled");
        expect(server.count("POST", `/bookings/${REF}/cancel`)).toBe(1);
        // Cancelling again is the server's 409, which the client reads as 'refresh', not as a failure.
        const again = await failure(app.cancelBooking(REF));
        expect(app.cancelOutcome(again)).toBe("refresh");
    });

    it("a cancel that failed with 500 before it committed reads back as not cancelled", async () => {
        server.drops.push({ method: "POST", path: `/bookings/${REF}/cancel`, as: 500 });
        // The double applies the write before it fails, like a 5xx after commit; undo it for this case.
        const error = await failure(app.cancelBooking(REF));
        server.booking.status = "confirmed";
        server.booking.refund = null;
        expect(app.cancelOutcome(error)).toBe("unknown");
        expect((await app.fetchBooking(REF)).status).toBe("confirmed");
    });

    it("a reply whose answer is lost: 'unknown', and the server has one reply (no resend by the client)", async () => {
        server.cookie = "admin";
        server.loseNext("POST", "/admin/enquiries/HHE-261210-0001/replies");
        const error = await failure(app.replyToEnquiry("HHE-261210-0001", "hello"));
        expect(app.replyOutcome(error).kind).toBe("unknown");
        expect(server.replies).toEqual(["hello"]);
        expect(server.count("POST", "/admin/enquiries/HHE-261210-0001/replies")).toBe(1);
    });

    it("a retry whose answer is lost: never called failed; the server counted one attempt", async () => {
        server.cookie = "admin";
        server.loseNext("POST", `/admin/refunds/${REF}/retry`, 503);
        const error = await failure(app.retryRefund(REF));
        expect(app.retryMessage(error)).toBe(app.UNKNOWN_RETRY_MESSAGE);
        expect(server.refund.attempts).toBe(2);
        expect(server.count("POST", `/admin/refunds/${REF}/retry`)).toBe(1);
    });

    it("a hold whose answer is lost: the same Idempotency-Key gets the same hold back (one hold)", async () => {
        server.loseNext("POST", "/holds");
        const body = { eventId: "1", lines: [{ tierId: "t", qty: 1 }] };
        const first = await failure(app.createHold(body, { key: "key-1" }));
        expect(app.isAmbiguous(first)).toBe(true);
        const second = await app.createHold(body, { key: "key-1" });
        expect(second.id).toBe("h1");
        expect(server.holdsByKey.size).toBe(1);
    });

    it("a 5xx after the write is as unknown as a lost answer; the same key still gets the same hold", async () => {
        server.loseNext("POST", "/holds", 503);
        const body = { eventId: "1", lines: [{ tierId: "t", qty: 1 }] };
        const first = await failure(app.createHold(body, { key: "key-2" }));
        expect(first.response.status).toBe(503);
        expect(app.isAmbiguous(first)).toBe(true);
        expect((await app.createHold(body, { key: "key-2" })).id).toBe("h1");
        expect(server.holdsByKey.size).toBe(1);
    });

    it("a 4xx is a real answer, not an unknown one", async () => {
        server.cookie = "B";
        const error = await failure(app.cancelBooking(REF));
        expect(app.isAmbiguous(error)).toBe(false);
    });
});

describe("a wrong browser clock", () => {
    const expiresAt = "2026-12-10T10:20:00.000Z";
    const serverNow = "2026-12-10T10:00:00.000Z";
    const server20Min = 20 * 60 * 1000;

    it.each([
        ["on time", 0],
        ["10 minutes fast", 10 * 60 * 1000],
        ["10 minutes slow", -10 * 60 * 1000],
        ["1 hour fast", 60 * 60 * 1000],
        ["1 hour slow", -60 * 60 * 1000],
        ["25 minutes fast", 25 * 60 * 1000],
    ])("the countdown equals the server's with a browser clock %s", (_name, drift) => {
        const browserNow = Date.parse(serverNow) + drift;
        const offset = app.clockOffset(serverNow, browserNow);
        expect(offset + drift).toBe(0);
        expect(app.remainingMs(expiresAt, browserNow, offset)).toBe(server20Min);
        // Time's up only when the server's clock passes the deadline, never because of the browser's.
        expect(app.isExpired(expiresAt, browserNow, offset)).toBe(false);
        const later = browserNow + server20Min + 1000;
        expect(app.isExpired(expiresAt, later, offset)).toBe(true);
    });

    it("a missing or broken serverNow means no correction, not NaN", () => {
        expect(app.clockOffset(undefined, 1000)).toBe(0);
        expect(app.clockOffset("not a date", 1000)).toBe(0);
    });
});
