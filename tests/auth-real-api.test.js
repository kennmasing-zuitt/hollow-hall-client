import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { storedKeys } from "./helpers.js";

// Real-API transport (VITE_USE_MOCKS=false) against a test double of the server's HTTP layer
// (hollow-hall-server v1.3.0, /auth/*). The mock adapter is replaced by one that counts and
// throws: every test ends by asserting it was never asked to handle a request.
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

const CSRF_MESSAGE = "Invalid CSRF token.";
const PASSWORD = "longenough1";

// The server's side: sessions by id, a cookie jar of one cookie, CSRF token per session.
function createServer() {
    const users = [
        {
            id: "u1",
            name: "Ana Reyes",
            email: "ana@example.com",
            role: "customer",
            password: PASSWORD,
        },
        {
            id: "u2",
            name: "Zed Admin",
            email: "zed@example.com",
            role: "admin",
            password: PASSWORD,
        },
    ];
    const sessions = new Map(); // sid -> { csrf, userId }
    let counter = 0;
    const token = () => `tok-${(counter += 1)}`;
    const server = {
        users,
        sessions,
        cookie: null, // the sid the browser would send
        log: [], // "METHOD /path" for every request that reached the server
        force: {}, // "METHOD /path" -> [status, data] | "network"
        gates: {}, // "METHOD /path" -> promise the answer waits for (delivery delay)
        alwaysBadCsrf: false,
        start() {
            const sid = `sid-${(counter += 1)}`;
            sessions.set(sid, { csrf: token(), userId: null });
            server.cookie = sid;
            return sessions.get(sid);
        },
        // Sign-in and register: a new session id and a new token (the old session is gone).
        regenerate(userId) {
            sessions.delete(server.cookie);
            const session = server.start();
            session.userId = userId;
        },
        // The server forgets the session (it expired) while the tab stays open.
        expire() {
            sessions.delete(server.cookie);
        },
        count(key) {
            return server.log.filter((entry) => entry === key).length;
        },
    };
    return server;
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

function handle(server, config) {
    const method = String(config.method).toUpperCase();
    const path = String(config.url).split("?")[0];
    const body = config.data ? JSON.parse(config.data) : {};
    // The cookie travels only when the client asks for credentials.
    const session = config.withCredentials ? server.sessions.get(server.cookie) : undefined;
    const user = server.users.find((u) => u.id === session?.userId);
    const publicUser = ({ id, name, email, role }) => ({ id, name, email, role });

    if (path === "/auth/csrf") {
        return answer(config, 200, { token: (session ?? server.start()).csrf });
    }
    if (method !== "GET") {
        const sent = config.headers.get("X-CSRF-Token");
        if (server.alwaysBadCsrf || !session || !sent || sent !== session.csrf) {
            return answer(config, 403, { message: CSRF_MESSAGE });
        }
    }
    if (path === "/auth/me") {
        if (!user) return answer(config, 401, { message: "Sign in required." });
        return answer(config, 200, { user: { ...publicUser(user), createdAt: "2026-01-01" } });
    }
    if (path === "/auth/lookup") {
        const email = String(body.email).trim().toLowerCase();
        return answer(config, 200, { exists: server.users.some((u) => u.email === email) });
    }
    if (path === "/auth/register") {
        const bytes = new TextEncoder().encode(String(body.password)).length;
        if (bytes < 8 || bytes > 72) {
            return answer(config, 422, {
                message: "Check the highlighted fields.",
                errors: { password: "Password must be 8 to 72 bytes long." },
            });
        }
        const email = String(body.email).trim().toLowerCase();
        if (server.users.some((u) => u.email === email)) {
            return answer(config, 409, {
                message: "An account with this email already exists.",
                errors: { email: "An account with this email already exists." },
            });
        }
        const created = {
            id: `u${server.users.length + 1}`,
            name: `${body.firstName} ${body.lastName}`,
            email,
            role: "customer",
            password: body.password,
        };
        server.users.push(created);
        server.regenerate(created.id);
        return answer(config, 201, { user: publicUser(created) });
    }
    if (path === "/auth/sign-in") {
        const found = server.users.find(
            (u) =>
                u.email === String(body.email).trim().toLowerCase() && u.password === body.password,
        );
        if (!found) return answer(config, 401, { message: "Wrong email or password." });
        server.regenerate(found.id);
        return answer(config, 200, { user: publicUser(found) });
    }
    if (path === "/auth/sign-out") {
        server.sessions.delete(server.cookie);
        server.cookie = null;
        return answer(config, 200, { ok: true });
    }
    if (path === "/admin/events") return answer(config, 403, { message: "Administrators only." });
    if (path === "/bookings") {
        return user ? answer(config, 200, { bookings: [] }) : answer(config, 401, {});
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
    const [apiModule, storeModule, pinia, signOutModule, notifyModule, guardsModule] =
        await Promise.all([
            import("../src/api.js"),
            import("../src/mods/auth/auth.store.js"),
            import("pinia"),
            import("../src/mods/auth/lib/signOut.js"),
            import("../src/lib/notify.js"),
            import("../src/router/guards.js"),
        ]);
    pinia.setActivePinia(pinia.createPinia());
    // The transport double replaces only the network call: interceptors, CSRF and the epoch
    // gate in api.js are the real ones.
    apiModule.api.defaults.adapter = async (config) => {
        const key = `${String(config.method).toUpperCase()} ${String(config.url).split("?")[0]}`;
        server.log.push(key);
        const forced = server.force[key];
        if (forced === "network") throw new AxiosError("Network Error", "ERR_NETWORK", config);
        const outcome = forced
            ? () => answer(config, forced[0], forced[1])
            : () => handle(server, config);
        // The answer is worked out when the request arrives, and delivered when the gate opens.
        let result;
        let failure;
        try {
            result = outcome();
        } catch (e) {
            failure = e;
        }
        if (server.gates[key]) await server.gates[key];
        if (failure) throw failure;
        return result;
    };
    app = {
        ...apiModule,
        auth: storeModule.useAuthStore(),
        signOutAndLeave: signOutModule.signOutAndLeave,
        notify: notifyModule.notify,
        authGuard: guardsModule.authGuard,
    };
});

afterEach(() => {
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.unstubAllEnvs();
});

function gate(key) {
    let open;
    server.gates[key] = new Promise((resolve) => {
        open = () => {
            delete server.gates[key];
            resolve();
        };
    });
    return open;
}

const credentials = { email: "ana@example.com", password: PASSWORD };

describe("auth over the real transport", () => {
    it("uses the real adapter and sends cookies", () => {
        expect(app.useMocks).toBe(false);
        expect(app.api.defaults.withCredentials).toBe(true);
    });

    it("lookup, register, me and sign-out work and use no mock", async () => {
        expect(await app.auth.lookupEmail("New.Person@Example.com")).toBe(false);
        expect(await app.auth.lookupEmail(" ANA@example.com ")).toBe(true);

        await app.auth.register({
            firstName: "Mia",
            lastName: "Cruz",
            email: "Mia@Example.com",
            password: "pässwörd-ñ1",
        });
        expect(app.auth.user).toMatchObject({ name: "Mia Cruz", email: "mia@example.com" });
        const me = await app.api.get("/auth/me");
        expect(me.data.user).toMatchObject({ name: "Mia Cruz", email: "mia@example.com" });

        const result = await app.auth.signOut();
        expect(result).toEqual({ serverSignedOut: true });
        expect(app.auth.user).toBeNull();
        await expect(app.api.get("/auth/me")).rejects.toMatchObject({ response: { status: 401 } });
        expect(storedKeys()).toEqual([]);
    });

    it("register sends firstName and lastName and never a single name", async () => {
        const seen = [];
        const adapter = app.api.defaults.adapter;
        app.api.defaults.adapter = (config) => {
            if (config.url === "/auth/register") seen.push(JSON.parse(config.data));
            return adapter(config);
        };
        await app.auth.register({
            firstName: "Mia",
            lastName: "Cruz",
            email: "mia@example.com",
            password: PASSWORD,
        });
        expect(seen).toEqual([
            { firstName: "Mia", lastName: "Cruz", email: "mia@example.com", password: PASSWORD },
        ]);
    });

    it("sign-in rotates the session and the next write uses the new token", async () => {
        await app.auth.signIn(credentials);
        const first = server.cookie;
        await app.auth.signOut();
        await app.auth.signIn(credentials);
        expect(server.cookie).not.toBe(first);
        expect(app.auth.user).toMatchObject({ email: "ana@example.com" });
        expect(server.count("POST /auth/sign-in")).toBe(2);
    });

    it("a 401 from /auth/me means signed out and does not redirect", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        await app.auth.loadSession();
        expect(app.auth.user).toBeNull();
        expect(app.auth.sessionChecked).toBe(true);
        expect(handler).not.toHaveBeenCalled();
    });

    it("a wrong password is a 401 that does not redirect", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        await expect(
            app.auth.signIn({ email: credentials.email, password: "nope" }),
        ).rejects.toMatchObject({ response: { status: 401 } });
        expect(handler).not.toHaveBeenCalled();
        expect(app.auth.user).toBeNull();
    });

    it("a 401 on another page's request does tell the app the session ended", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        await expect(app.api.get("/bookings")).rejects.toMatchObject({ response: { status: 401 } });
        expect(handler).toHaveBeenCalledTimes(1);
    });
});

describe("CSRF", () => {
    it("a stale token (session expired under an open tab) is replaced once and the write succeeds", async () => {
        await app.auth.signIn(credentials);
        await app.api.post("/auth/lookup", { email: "ana@example.com" }); // the token is now cached
        server.expire();
        const { data } = await app.api.post("/auth/lookup", { email: "ana@example.com" });
        expect(data).toEqual({ exists: true });
        expect(server.count("POST /auth/lookup")).toBe(3); // one good, one refused, one retried
        expect(server.count("GET /auth/csrf")).toBe(3); // sign-in, the first lookup, the retry
    });

    it("a second 403 is an error, not another retry", async () => {
        await app.auth.signIn(credentials);
        server.alwaysBadCsrf = true;
        await expect(
            app.api.post("/auth/lookup", { email: "ana@example.com" }),
        ).rejects.toMatchObject({ response: { status: 403, data: { message: CSRF_MESSAGE } } });
        expect(server.count("POST /auth/lookup")).toBe(2);
    });

    it("another 403 (administrators only) is not retried", async () => {
        await app.auth.signIn({ email: "zed@example.com", password: PASSWORD });
        await expect(app.api.post("/admin/events", {})).rejects.toMatchObject({
            response: { status: 403, data: { message: "Administrators only." } },
        });
        expect(server.count("POST /admin/events")).toBe(1);
    });

    it("a token fetched before the session changed is not kept", async () => {
        const open = gate("GET /auth/csrf");
        const pending = app.fetchCsrf();
        // The session changes while that request is on its way (sign-in on the server,
        // the client's session boundary), then the old answer arrives.
        server.regenerate("u1");
        app.clearCsrf();
        open();
        await pending;
        const { data } = await app.api.post("/auth/lookup", { email: "ana@example.com" });
        expect(data).toEqual({ exists: true });
        // One try: the old token was dropped, so a fresh one was fetched and used.
        expect(server.count("POST /auth/lookup")).toBe(1);
        expect(server.count("GET /auth/csrf")).toBe(2);
    });

    it("the token lives in memory only", async () => {
        await app.auth.signIn(credentials);
        expect(storedKeys()).toEqual([]);
        expect(document.cookie).toBe("");
    });
});

describe("races", () => {
    it("two callers of loadSession share one GET /auth/me", async () => {
        await Promise.all([app.auth.loadSession(), app.auth.loadSession()]);
        expect(server.count("GET /auth/me")).toBe(1);
        await app.auth.loadSession();
        expect(server.count("GET /auth/me")).toBe(1);
    });

    it("a late /auth/me answer does not overwrite a newer sign-in", async () => {
        const open = gate("GET /auth/me"); // answered "no session", delivered late
        const loading = app.auth.loadSession();
        await app.auth.signIn(credentials);
        expect(app.auth.user).toMatchObject({ email: "ana@example.com" });
        open();
        await loading;
        expect(app.auth.user).toMatchObject({ email: "ana@example.com" });
        expect(app.auth.isSignedIn).toBe(true);
    });

    it("a late 401 from before a sign-in does not sign the new user out", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        server.force["GET /bookings"] = [401, {}];
        const open = gate("GET /bookings");
        const stale = app.api.get("/bookings").catch((e) => e);
        // Let the request leave before the session changes.
        await vi.waitFor(() => expect(server.count("GET /bookings")).toBe(1));
        await app.auth.signIn(credentials);
        open();
        expect((await stale).response.status).toBe(401);
        expect(handler).not.toHaveBeenCalled();
        expect(app.auth.user).toMatchObject({ email: "ana@example.com" });
    });

    it("a stale 403 CSRF answer from before a sign-in is not replayed on the new session", async () => {
        server.force["POST /auth/lookup"] = [403, { message: CSRF_MESSAGE }];
        const open = gate("POST /auth/lookup");
        const stale = app.api.post("/auth/lookup", { email: "x@example.com" }).catch((e) => e);
        await vi.waitFor(() => expect(server.count("POST /auth/lookup")).toBe(1));
        await app.auth.signIn(credentials);
        open();
        expect((await stale).response.status).toBe(403);
        expect(server.count("POST /auth/lookup")).toBe(1);
    });

    it("a late /auth/me answer from before a sign-out does not bring the user back", async () => {
        // A reloaded tab: the cookie is valid, the store has not asked who it is yet.
        server.regenerate("u1");
        expect(app.auth.sessionChecked).toBe(false);
        const open = gate("GET /auth/me"); // answered "Ana", delivered late
        const loading = app.auth.loadSession();
        await vi.waitFor(() => expect(server.count("GET /auth/me")).toBe(1));

        expect(await app.auth.signOut()).toEqual({ serverSignedOut: true });
        open();
        await loading;
        expect(app.auth.user).toBeNull();
        expect(app.auth.isSignedIn).toBe(false);
        expect(app.auth.sessionChecked).toBe(true);
    });

    it("a late 401 from before a sign-out does not tell the app the session ended", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        await app.auth.signIn(credentials);
        server.force["GET /bookings"] = [401, {}];
        const open = gate("GET /bookings");
        const stale = app.api.get("/bookings").catch((e) => e);
        await vi.waitFor(() => expect(server.count("GET /bookings")).toBe(1));

        expect(await app.auth.signOut()).toEqual({ serverSignedOut: true });
        open();
        expect((await stale).response.status).toBe(401);
        expect(handler).not.toHaveBeenCalled();
        expect(app.auth.user).toBeNull();
    });
});

describe("loading", () => {
    const guarded = { fullPath: "/bookings", matched: [{ meta: { requiresAuth: true } }] };

    it("sessionChecked stays false while /auth/me is in flight, and a guarded route waits for it", async () => {
        server.regenerate("u1");
        const open = gate("GET /auth/me");
        let decided = null;
        const decision = app.authGuard(guarded).then((result) => (decided = result));
        await vi.waitFor(() => expect(server.count("GET /auth/me")).toBe(1));
        await Promise.resolve();

        expect(app.auth.sessionChecked).toBe(false);
        expect(app.auth.user).toBeNull();
        expect(decided).toBeNull();

        open();
        await decision;
        expect(app.auth.sessionChecked).toBe(true);
        expect(app.auth.user).toMatchObject({ email: "ana@example.com" });
        expect(decided).toBe(true);
        expect(server.count("GET /auth/me")).toBe(1);
    });

    it("the guard and boot share the one pending /auth/me", async () => {
        const open = gate("GET /auth/me");
        const boot = app.auth.loadSession();
        const decision = app.authGuard(guarded);
        await vi.waitFor(() => expect(server.count("GET /auth/me")).toBe(1));
        open();
        const [, result] = await Promise.all([boot, decision]);
        expect(server.count("GET /auth/me")).toBe(1);
        // No session: the guard sends the visitor to sign-in, remembering the page.
        expect(result).toEqual({ name: "SignIn", query: { redirect: "/bookings" } });
    });
});

describe("sign-out", () => {
    it("a failed call keeps the user signed in and says so", async () => {
        await app.auth.signIn(credentials);
        server.force["POST /auth/sign-out"] = "network";
        const error = vi.spyOn(app.notify(), "error").mockReturnValue(null);
        const router = { push: vi.fn() };

        const result = await app.auth.signOut();
        expect(result).toEqual({ serverSignedOut: false });
        expect(app.auth.user).toMatchObject({ email: "ana@example.com" });

        const left = await app.signOutAndLeave(app.auth, router, "/");
        expect(left).toBe(false);
        expect(router.push).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalledTimes(1);
        expect(app.auth.isSignedIn).toBe(true);
        error.mockRestore();
    });

    it("a server error (500) also keeps the user signed in", async () => {
        await app.auth.signIn(credentials);
        server.force["POST /auth/sign-out"] = [500, { message: "Something went wrong." }];
        expect(await app.auth.signOut()).toEqual({ serverSignedOut: false });
        expect(app.auth.isSignedIn).toBe(true);
    });

    it("success clears the user and leaves for the page asked", async () => {
        await app.auth.signIn(credentials);
        const router = { push: vi.fn() };
        const left = await app.signOutAndLeave(app.auth, router, "/");
        expect(left).toBe(true);
        expect(router.push).toHaveBeenCalledWith("/");
        expect(app.auth.isSignedIn).toBe(false);
        expect(server.sessions.size).toBe(0);
    });
});
