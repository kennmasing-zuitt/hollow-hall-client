import { AxiosError } from "axios";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { storedKeys } from "./helpers.js";

// Password recovery over the real transport (VITE_USE_MOCKS=false) against a test double of the
// server's HTTP layer (hollow-hall-server v1.3.0: POST /auth/forgot-password, /auth/reset-password).
// The mock adapter is replaced by one that counts and throws: every test ends by asserting it was
// never asked to handle a request.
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
const NEW_PASSWORD = "brand-new-pass1";
const TOKEN = "OpenLinkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA".slice(0, 43);
const TOKEN_B = "OpenLinkBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB".slice(0, 43);
const TOKEN_USED = "UsedLinkUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUU".slice(0, 43);
const TOKEN_OLD = "ExpiredLinkEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE".slice(0, 43);
const SENT = "We've sent a reset link.";

function createServer() {
    const users = [
        {
            id: "u1",
            name: "Ana Reyes",
            email: "ana@example.com",
            role: "customer",
            password: PASSWORD,
        },
    ];
    const links = new Map([
        [TOKEN, { userId: "u1", state: "open" }],
        [TOKEN_B, { userId: "u1", state: "open" }],
        [TOKEN_USED, { userId: "u1", state: "used" }],
        [TOKEN_OLD, { userId: "u1", state: "expired" }],
    ]);
    const sessions = new Map(); // sid -> { csrf, userId }
    let counter = 0;
    const server = {
        users,
        links,
        sessions,
        cookie: null,
        mails: [], // forgot-password for a known email
        log: [], // "METHOD /path" for every request that reached the server
        bodies: [], // [path, parsed body]
        urls: [], // every request URL and header value, to look for a token in them
        force: {},
        gates: {},
        start() {
            const sid = `sid-${(counter += 1)}`;
            sessions.set(sid, { csrf: `tok-${counter}`, userId: null });
            server.cookie = sid;
            return sessions.get(sid);
        },
        signIn(userId) {
            sessions.delete(server.cookie);
            server.start().userId = userId;
        },
        count: (key) => server.log.filter((entry) => entry === key).length,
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

const bytes = (value) => new TextEncoder().encode(String(value)).length;

function handle(server, config) {
    const path = String(config.url).split("?")[0];
    const method = String(config.method).toUpperCase();
    const body = config.data ? JSON.parse(config.data) : {};
    const session = config.withCredentials ? server.sessions.get(server.cookie) : undefined;
    if (path === "/auth/csrf")
        return answer(config, 200, { token: (session ?? server.start()).csrf });
    if (method !== "GET") {
        const sent = config.headers.get("X-CSRF-Token");
        if (!session || !sent || sent !== session.csrf) {
            return answer(config, 403, { message: CSRF_MESSAGE });
        }
    }
    const user = server.users.find((u) => u.id === session?.userId);
    if (path === "/auth/me") {
        if (!user) return answer(config, 401, { message: "Sign in required." });
        const { id, name, email, role } = user;
        return answer(config, 200, { user: { id, name, email, role, createdAt: "2026-01-01" } });
    }
    if (path === "/auth/sign-in") {
        const email = String(body.email).trim().toLowerCase();
        const found = server.users.find((u) => u.email === email && u.password === body.password);
        if (!found) return answer(config, 401, { message: "Wrong email or password." });
        server.signIn(found.id);
        const { id, name, role } = found;
        return answer(config, 200, { user: { id, name, email: found.email, role } });
    }
    if (path === "/auth/forgot-password") {
        const email = String(body.email ?? "")
            .trim()
            .toLowerCase();
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return answer(config, 422, {
                message: "Check the highlighted fields.",
                errors: { email: "Invalid email address" },
            });
        }
        if (server.users.some((u) => u.email === email)) server.mails.push(email);
        return answer(config, 200, { message: SENT });
    }
    if (path === "/auth/reset-password") {
        // Order of the server: token format 400, password 422, link 410.
        if (typeof body.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.token)) {
            return answer(config, 400, { message: "This reset link is not valid." });
        }
        if (
            typeof body.password !== "string" ||
            bytes(body.password) < 8 ||
            bytes(body.password) > 72
        ) {
            return answer(config, 422, {
                message: "Check the highlighted fields.",
                errors: { password: "Password must be 8 to 72 bytes long." },
            });
        }
        const link = server.links.get(body.token);
        if (!link || link.state !== "open") {
            return answer(config, 410, {
                message: "This reset link has expired or was already used.",
            });
        }
        const owner = server.users.find((u) => u.id === link.userId);
        owner.password = body.password;
        for (const other of server.links.values())
            if (other.userId === owner.id) other.state = "used";
        for (const [sid, s] of server.sessions)
            if (s.userId === owner.id) server.sessions.delete(sid);
        if (!server.sessions.has(server.cookie)) server.cookie = null;
        return answer(config, 200, {
            message: "Your password has been reset. Sign in with your new password.",
        });
    }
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
    const [apiModule, storeModule, pinia, forgot, setNew] = await Promise.all([
        import("../src/api.js"),
        import("../src/mods/auth/auth.store.js"),
        import("pinia"),
        import("../src/pages/public/ForgotPasswordPage.vue"),
        import("../src/pages/public/SetNewPasswordPage.vue"),
    ]);
    pinia.setActivePinia(pinia.createPinia());
    apiModule.api.defaults.adapter = async (config) => {
        const key = `${String(config.method).toUpperCase()} ${String(config.url).split("?")[0]}`;
        server.log.push(key);
        server.urls.push(config.url, config.baseURL ?? "", JSON.stringify(config.headers));
        if (config.data) server.bodies.push([key, JSON.parse(config.data)]);
        const forced = server.force[key];
        if (forced === "network") throw new AxiosError("Network Error", "ERR_NETWORK", config);
        let result;
        let failure;
        try {
            result = forced ? answer(config, forced[0], forced[1]) : handle(server, config);
        } catch (e) {
            failure = e;
        }
        if (server.gates[key]) await server.gates[key];
        if (failure) throw failure;
        return result;
    };
    app = {
        ...apiModule,
        pinia: pinia.getActivePinia(),
        auth: storeModule.useAuthStore(),
        ForgotPasswordPage: forgot.default,
        SetNewPasswordPage: setNew.default,
    };
});

afterEach(() => {
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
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
const gone = { response: { status: 410 } };

// A router that knows only the three pages, with the memory history.
async function mountPage(component, location) {
    const stub = { render: () => null };
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: "/sign-in", component: stub },
            { path: "/forgot-password", component },
            { path: "/reset-password", component },
        ],
    });
    router.push(location);
    await router.isReady();
    const wrapper = mount(component, { global: { plugins: [app.pinia, router] } });
    await flushPromises();
    return { wrapper, router };
}

describe("forgot-password over the real transport", () => {
    it("a known and an unknown email get the same 200, with the CSRF header and the cookie", async () => {
        const known = await app.api.post("/auth/forgot-password", { email: "ana@example.com" });
        const unknown = await app.api.post("/auth/forgot-password", {
            email: "nobody@example.com",
        });
        expect(known.data).toEqual({ message: SENT });
        expect(unknown.data).toEqual(known.data);
        expect(app.api.defaults.withCredentials).toBe(true);
        expect(server.count("GET /auth/csrf")).toBe(1);
        expect(server.mails).toEqual(["ana@example.com"]);
    });

    it("the page shows the message for a known and an unknown email, the same markup", async () => {
        const html = [];
        for (const email of ["ana@example.com", "nobody@example.com"]) {
            const { wrapper } = await mountPage(app.ForgotPasswordPage, "/forgot-password");
            await wrapper.get("#forgot-email").setValue(email);
            await wrapper.get("form").trigger("submit");
            await flushPromises();
            expect(wrapper.get("[role=status]").text()).toBe(SENT);
            expect(wrapper.find("form").exists()).toBe(false);
            html.push(wrapper.html());
            wrapper.unmount();
        }
        expect(html[0]).toBe(html[1]);
        expect(server.mails).toEqual(["ana@example.com"]);
    });

    it("a 429 shows the server's message above the button and does not say sent", async () => {
        server.force["POST /auth/forgot-password"] = [
            429,
            { message: "Too many requests. Try again later." },
        ];
        const { wrapper } = await mountPage(app.ForgotPasswordPage, "/forgot-password");
        await wrapper.get("#forgot-email").setValue("ana@example.com");
        await wrapper.get("form").trigger("submit");
        await flushPromises();
        expect(wrapper.get(".signin-error").text()).toBe("Too many requests. Try again later.");
        expect(wrapper.text()).not.toContain(SENT);
        expect(wrapper.find("form").exists()).toBe(true);
    });

    it.each([
        ["a network failure", "network"],
        ["a 500", [500, { message: "Something went wrong." }]],
    ])("%s shows the network line and nothing about sending", async (_name, forced) => {
        server.force["POST /auth/forgot-password"] = forced;
        const { wrapper } = await mountPage(app.ForgotPasswordPage, "/forgot-password");
        await wrapper.get("#forgot-email").setValue("ana@example.com");
        await wrapper.get("form").trigger("submit");
        await flushPromises();
        expect(wrapper.get(".signin-error").text()).toBe(
            "We could not reach Hollow Hall. Check your connection and try again.",
        );
        expect(wrapper.text()).not.toMatch(/sent|delivered/i);
    });

    it("a 255-character email is stopped in the page; the server answers 422 to one that gets through", async () => {
        const long = `${"a".repeat(243)}@example.com`; // 255 characters
        expect(long).toHaveLength(255);
        const { wrapper } = await mountPage(app.ForgotPasswordPage, "/forgot-password");
        expect(wrapper.get("#forgot-email").attributes("maxlength")).toBe("254");
        await wrapper.get("#forgot-email").setValue(long);
        await wrapper.get("form").trigger("submit");
        await flushPromises();
        expect(server.count("POST /auth/forgot-password")).toBe(0);
        expect(wrapper.get(".field-error").text()).toMatch(/valid email/);

        await expect(app.api.post("/auth/forgot-password", { email: long })).rejects.toMatchObject({
            response: { status: 422, data: { errors: { email: expect.any(String) } } },
        });
    });

    it("a stale CSRF token is replaced once and the write goes through", async () => {
        await app.api.post("/auth/forgot-password", { email: "ana@example.com" });
        server.sessions.clear(); // the server forgot the anonymous session
        const { data } = await app.api.post("/auth/forgot-password", { email: "ana@example.com" });
        expect(data).toEqual({ message: SENT });
        expect(server.count("POST /auth/forgot-password")).toBe(3);
    });
});

describe("reset-password over the real transport", () => {
    it("200: the store clears the user, nobody is signed in, the CSRF header was sent", async () => {
        await app.auth.signIn(credentials);
        expect(app.auth.isSignedIn).toBe(true);
        await app.auth.resetPassword({ token: TOKEN, password: NEW_PASSWORD });
        expect(app.auth.user).toBeNull();
        expect(app.auth.sessionChecked).toBe(true);
        expect(server.users[0].password).toBe(NEW_PASSWORD);
        expect(server.cookie).toBeNull();
        // The request for the new link was a write: it carried a token, in the body only.
        expect(server.bodies.at(-1)).toEqual([
            "POST /auth/reset-password",
            { token: TOKEN, password: NEW_PASSWORD },
        ]);
        expect(server.sessions.size).toBe(0);
    });

    it("200 cancels the user's other open links", async () => {
        await app.auth.resetPassword({ token: TOKEN, password: NEW_PASSWORD });
        await expect(
            app.auth.resetPassword({ token: TOKEN_B, password: NEW_PASSWORD }),
        ).rejects.toMatchObject(gone);
        await expect(
            app.auth.resetPassword({ token: TOKEN, password: NEW_PASSWORD }),
        ).rejects.toMatchObject(gone);
    });

    it.each([
        ["malformed", "short", NEW_PASSWORD, 400, "This reset link is not valid."],
        ["unknown", "U".repeat(43), NEW_PASSWORD, 410, undefined],
        ["used", TOKEN_USED, NEW_PASSWORD, 410, undefined],
        ["expired", TOKEN_OLD, NEW_PASSWORD, 410, undefined],
        ["short password", TOKEN, "1234567", 422, undefined],
        ["73 bytes", TOKEN, "ñ".repeat(36) + "a", 422, undefined],
    ])(
        "%s is %i and the user stays as they were",
        async (_name, token, password, status, message) => {
            await app.auth.signIn(credentials);
            const failure = await app.auth.resetPassword({ token, password }).catch((e) => e);
            expect(failure.response.status).toBe(status);
            if (message) expect(failure.response.data.message).toBe(message);
            expect(app.auth.isSignedIn).toBe(true);
            expect(server.users[0].password).toBe(PASSWORD);
            // The link of a 422 is still open.
            if (status === 422) expect(server.links.get(TOKEN).state).toBe("open");
        },
    );

    it("the password is checked before the link: a bad password on a used link is 422, not 410", async () => {
        await expect(
            app.auth.resetPassword({ token: TOKEN_USED, password: "x" }),
        ).rejects.toMatchObject({
            response: { status: 422 },
        });
    });

    it("72 bytes (36 × ñ) is accepted and never cut", async () => {
        const password = "ñ".repeat(36);
        await app.auth.resetPassword({ token: TOKEN, password });
        expect(server.users[0].password).toBe(password);
    });

    it("a refused write (403) is retried once with a new token", async () => {
        await app.fetchCsrf(); // the token is now cached
        server.sessions.clear();
        await app.auth.resetPassword({ token: TOKEN, password: NEW_PASSWORD });
        expect(server.count("POST /auth/reset-password")).toBe(2);
    });
});

describe("a reset ends the session for the whole client", () => {
    it("moves the session epoch on success only", async () => {
        const first = app.currentEpoch();
        await app.auth.resetPassword({ token: TOKEN_USED, password: NEW_PASSWORD }).catch(() => {});
        expect(app.currentEpoch()).toBe(first);
        await app.auth.resetPassword({ token: TOKEN, password: NEW_PASSWORD });
        expect(app.currentEpoch()).toBeGreaterThan(first);
    });

    it("a /auth/me answer that was on its way before the reset does not bring the user back", async () => {
        server.signIn("u1"); // a reloaded tab: the cookie is valid, the store has not asked yet
        const open = gate("GET /auth/me"); // answered "Ana", delivered late
        const loading = app.auth.loadSession();
        await vi.waitFor(() => expect(server.count("GET /auth/me")).toBe(1));
        await app.auth.resetPassword({ token: TOKEN, password: NEW_PASSWORD });
        open();
        await loading;
        expect(app.auth.user).toBeNull();
        expect(app.auth.isSignedIn).toBe(false);
    });

    it("a late 401 from before the reset is dropped; one after it tells the app", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        server.signIn("u1");
        server.force["GET /bookings"] = [401, {}];
        const open = gate("GET /bookings");
        const stale = app.api.get("/bookings").catch((e) => e);
        await vi.waitFor(() => expect(server.count("GET /bookings")).toBe(1));
        await app.auth.resetPassword({ token: TOKEN, password: NEW_PASSWORD });
        open();
        expect((await stale).response.status).toBe(401);
        expect(handler).not.toHaveBeenCalled();

        // Another page asks later: the session is gone, the app goes to sign-in.
        await app.api.get("/bookings").catch(() => {});
        expect(handler).toHaveBeenCalledTimes(1);
    });

    it("the next write fetches a new CSRF token", async () => {
        await app.auth.signIn(credentials);
        await app.auth.resetPassword({ token: TOKEN, password: NEW_PASSWORD });
        const before = server.count("GET /auth/csrf");
        await app.api.post("/auth/lookup", { email: "x@example.com" }).catch(() => {});
        expect(server.count("GET /auth/csrf")).toBe(before + 1);
    });

    it("signing in with the new password works, the old one is 401 and does not redirect", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        await app.auth.resetPassword({ token: TOKEN, password: NEW_PASSWORD });
        await expect(app.auth.signIn(credentials)).rejects.toMatchObject({
            response: { status: 401 },
        });
        await app.auth.signIn({ email: credentials.email, password: NEW_PASSWORD });
        expect(app.auth.user).toMatchObject({ email: "ana@example.com" });
        expect(handler).not.toHaveBeenCalled();
    });
});

describe("the set-new-password page over the real transport", () => {
    const at = (token) => `/reset-password${token === null ? "" : `#token=${token}`}`;

    async function openPage(token = TOKEN) {
        window.history.replaceState(null, "", at(token));
        const order = [];
        const original = window.history.replaceState.bind(window.history);
        vi.spyOn(window.history, "replaceState").mockImplementation((state, title, url) => {
            order.push({ url, requestsBefore: server.log.length });
            return original(state, title, url);
        });
        const mounted = await mountPage(app.SetNewPasswordPage, at(token));
        return { ...mounted, order };
    }

    async function submit(wrapper, password) {
        await wrapper.get("#reset-password").setValue(password);
        await wrapper.get("form").trigger("submit");
        await flushPromises();
    }

    it("takes the token out of the address before any request, and sends it only in the body", async () => {
        const { wrapper, router, order } = await openPage();
        expect(order[0]).toEqual({ url: "/reset-password", requestsBefore: 0 });
        expect(window.location.hash).toBe("");
        expect(router.currentRoute.value.fullPath).toBe("/reset-password");

        await submit(wrapper, NEW_PASSWORD);
        expect(server.bodies.at(-1)).toEqual([
            "POST /auth/reset-password",
            { token: TOKEN, password: NEW_PASSWORD },
        ]);
        expect(server.urls.join("\n")).not.toContain(TOKEN);
        expect(wrapper.get("h1").text()).toBe("Password reset");
    });

    it("keeps the token out of console, storage, cookie, history state and the route", async () => {
        const spies = ["log", "info", "warn", "error", "debug"].map((name) =>
            vi.spyOn(console, name),
        );
        const { wrapper, router } = await openPage();
        await submit(wrapper, NEW_PASSWORD);
        const seen = [
            JSON.stringify(spies.map((spy) => spy.mock.calls)),
            JSON.stringify(localStorage),
            JSON.stringify(sessionStorage),
            document.cookie,
            JSON.stringify(window.history.state),
            router.currentRoute.value.fullPath,
            window.location.href,
            wrapper.html(),
        ].join("\n");
        expect(seen).not.toContain(TOKEN);
        expect(storedKeys()).toEqual([]);
    });

    it("200: done state, no sign-in, no /auth/me", async () => {
        const { wrapper } = await openPage();
        await submit(wrapper, NEW_PASSWORD);
        expect(wrapper.text()).toContain("Your password has changed. Sign in again.");
        expect(wrapper.text()).not.toMatch(/everywhere|all sessions/i);
        expect(app.auth.isSignedIn).toBe(false);
        expect(server.count("GET /auth/me")).toBe(0);
        expect(wrapper.get("a.btn-primary").text()).toBe("Sign in again");
    });

    it.each([
        ["no token", null, "Invalid reset link"],
        ["a 400", "short", "Invalid reset link"],
        ["a 410", "U".repeat(43), "Link used or expired"],
    ])("%s gives its own state", async (_name, token, title) => {
        const { wrapper } = await openPage(token);
        if (token !== null) await submit(wrapper, NEW_PASSWORD);
        expect(wrapper.get("h1").text()).toBe(title);
        expect(wrapper.find("form").exists()).toBe(false);
        expect(wrapper.get("a.btn-primary").text()).toBe("Request a new link");
        expect(server.count("POST /auth/reset-password")).toBe(token === null ? 0 : 1);
    });

    it('a 422 shows "Password is too long." and keeps the form; the link is still usable', async () => {
        const { wrapper } = await openPage();
        // The client check would stop this; the server is asked directly through a forced answer.
        server.force["POST /auth/reset-password"] = [
            422,
            {
                message: "Check the highlighted fields.",
                errors: { password: "Password must be 8 to 72 bytes long." },
            },
        ];
        await submit(wrapper, "ñ".repeat(36));
        expect(wrapper.get("h1").text()).toBe("Password not accepted");
        expect(wrapper.get("[role=alert]").text()).toBe("Use 8–72 characters.");
        delete server.force["POST /auth/reset-password"];
        await submit(wrapper, NEW_PASSWORD);
        expect(wrapper.get("h1").text()).toBe("Password reset");
    });

    it("37 × ñ is stopped in the page as too long, without a request; the hint never says bytes", async () => {
        const { wrapper } = await openPage();
        expect(wrapper.get(".field-hint").text()).toBe("8–72 characters");
        await submit(wrapper, "ñ".repeat(37));
        expect(wrapper.get(".field-error").text()).toBe("Password is too long.");
        expect(server.count("POST /auth/reset-password")).toBe(0);
        expect(wrapper.text()).not.toMatch(/bytes/i);
    });

    it("a network failure keeps the form and says nothing was changed to claim", async () => {
        const { wrapper } = await openPage();
        server.force["POST /auth/reset-password"] = "network";
        await submit(wrapper, NEW_PASSWORD);
        expect(wrapper.get(".signin-error").text()).toMatch(/could not reach/i);
        expect(wrapper.find("form").exists()).toBe(true);
    });
});
