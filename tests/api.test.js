import { AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { api } from "../src/api.js";
import { mockAdapter } from "../src/mocks/adapter.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { createTestApp, resetEnvironment, storedKeys } from "./helpers.js";

const credentials = { email: mockUsers[0].email, password: MOCK_PASSWORD };
const original = api.defaults.adapter;
let seen;

// Record every request that reaches the (mock) adapter, after the interceptors ran.
beforeEach(() => {
    resetEnvironment();
    seen = [];
    api.defaults.adapter = (config) => {
        seen.push(config);
        return original(config);
    };
});

afterEach(() => {
    api.defaults.adapter = original;
});

describe("api client", () => {
    it("sends the session cookie (withCredentials)", async () => {
        expect(api.defaults.withCredentials).toBe(true);
        await api.get("/events");
        expect(seen[0].withCredentials).toBe(true);
    });

    it("is served by the mock adapter when mocks are on", async () => {
        expect(original).toBe(mockAdapter);
        const { data } = await api.get("/events");
        expect(data.length).toBeGreaterThan(0);
    });

    it("does not send a CSRF token or Authorization header on GET", async () => {
        await api.get("/events");
        expect(seen).toHaveLength(1);
        expect(seen[0].headers.get("X-CSRF-Token")).toBeFalsy();
        expect(seen[0].headers.get("Authorization")).toBeFalsy();
    });

    for (const method of ["post", "put", "patch", "delete"]) {
        it(`sends X-CSRF-Token on ${method.toUpperCase()}`, async () => {
            // The mock has no such route (404), but the header must be there.
            await api.request({ method, url: "/nothing-here", data: {} }).catch(() => {});
            const sent = seen.find((c) => c.url === "/nothing-here");
            expect(sent.headers.get("X-CSRF-Token")).toBeTruthy();
            expect(sent.headers.get("Authorization")).toBeFalsy();
        });
    }

    it("fetches the CSRF token once and reuses it", async () => {
        await api.put("/nothing-here", {}).catch(() => {});
        await api.delete("/nothing-here").catch(() => {});
        expect(seen.filter((c) => c.url === "/auth/csrf")).toHaveLength(1);
    });

    it("the mock refuses a data-changing request without the right CSRF token", async () => {
        const base = { method: "post", url: "/auth/sign-in", validateStatus: (s) => s < 400 };
        const data = JSON.stringify(credentials);
        await expect(
            mockAdapter({ ...base, data, headers: new AxiosHeaders() }),
        ).rejects.toMatchObject({ response: { status: 403 } });
        await expect(
            mockAdapter({ ...base, data, headers: new AxiosHeaders({ "X-CSRF-Token": "wrong" }) }),
        ).rejects.toMatchObject({ response: { status: 403 } });
    });

    it("signs in through the client and keeps nothing in web storage", async () => {
        const { data } = await api.post("/auth/sign-in", credentials);
        expect(data.user.email).toBe(credentials.email);
        expect(data.user.password).toBeUndefined();
        const me = await api.get("/auth/me");
        expect(me.data.user.id).toBe(data.user.id);
        expect(storedKeys()).toEqual([]);
    });

    it("uses a new CSRF token after sign-in", async () => {
        const { pinia } = await createTestApp();
        const { useAuthStore } = await import("../src/mods/auth/auth.store.js");
        const auth = useAuthStore(pinia);
        await auth.signIn(credentials);
        await api.post("/auth/sign-out");
        const tokens = seen
            .filter((c) => c.method === "post")
            .map((c) => c.headers.get("X-CSRF-Token"));
        expect(tokens).toHaveLength(2);
        expect(tokens[0]).not.toBe(tokens[1]);
    });

    it("lists upcoming events earliest first, with their photo", async () => {
        const { data } = await api.get("/events");
        expect(Array.isArray(data)).toBe(true);
        const times = data.map((event) => new Date(event.startsAt).getTime());
        expect(times).toEqual([...times].sort((a, b) => a - b));
        expect(times.every((time) => time >= Date.now())).toBe(true);
        expect(data[0].photo.src).toBeTruthy();
    });

    it("GET /events/pick returns the one picked event, or null", async () => {
        const { data } = await api.get("/events/pick");
        expect(data.event.pick).toBe(true);
        expect(data.event.photo.src).toBeTruthy();
        const all = (await api.get("/events")).data;
        expect(all.filter((event) => event.pick).map((event) => event.id)).toEqual([data.event.id]);
    });
});

describe("mock register and lookup", () => {
    const fresh = {
        firstName: "Mia",
        lastName: "Cruz",
        email: "mia@example.com",
        password: "longenough1",
    };
    const failure = (promise) =>
        promise.then(
            () => null,
            (e) => e.response,
        );

    it("POST /auth/lookup says whether an account exists", async () => {
        const known = await api.post("/auth/lookup", { email: " Kenneth@Example.com " });
        expect(known.data).toEqual({ exists: true });
        const unknown = await api.post("/auth/lookup", { email: fresh.email });
        expect(unknown.data).toEqual({ exists: false });
    });

    it("POST /auth/lookup answers 422 for a bad email", async () => {
        const response = await failure(api.post("/auth/lookup", { email: "nope" }));
        expect(response.status).toBe(422);
        expect(response.data.errors.email).toBeTruthy();
    });

    it("POST /auth/register answers 201, starts a session and hides the password", async () => {
        const { status, data } = await api.post("/auth/register", fresh);
        expect(status).toBe(201);
        expect(data.user).toMatchObject({ name: "Mia Cruz", email: fresh.email });
        expect(data.user.password).toBeUndefined();
        const me = await api.get("/auth/me");
        expect(me.data.user.email).toBe(fresh.email);
    });

    it("POST /auth/register answers 409 for a taken email", async () => {
        const response = await failure(
            api.post("/auth/register", { ...fresh, email: mockUsers[0].email }),
        );
        expect(response.status).toBe(409);
        expect(response.data.errors.email).toBeTruthy();
    });

    it("POST /auth/register answers 422 with a message per bad field", async () => {
        const response = await failure(
            api.post("/auth/register", {
                firstName: " ",
                lastName: "",
                email: "bad",
                password: "short",
            }),
        );
        expect(response.status).toBe(422);
        expect(Object.keys(response.data.errors).sort()).toEqual([
            "email",
            "firstName",
            "lastName",
            "password",
        ]);
    });

    it("register needs the CSRF token", async () => {
        const base = { method: "post", url: "/auth/register", validateStatus: (s) => s < 400 };
        await expect(
            mockAdapter({ ...base, data: JSON.stringify(fresh), headers: new AxiosHeaders() }),
        ).rejects.toMatchObject({ response: { status: 403 } });
    });

    it("a registered user can sign in again, and a server reset removes them", async () => {
        await api.post("/auth/register", fresh);
        await api.post("/auth/sign-out");
        const signedIn = await api.post("/auth/sign-in", {
            email: fresh.email,
            password: fresh.password,
        });
        expect(signedIn.data.user.email).toBe(fresh.email);

        resetEnvironment();
        const after = await api.post("/auth/lookup", { email: fresh.email });
        expect(after.data.exists).toBe(false);
    });
});

describe("mock account profile", () => {
    it("GET and PATCH /account/profile need a session (401)", async () => {
        await expect(api.get("/account/profile")).rejects.toMatchObject({
            response: { status: 401 },
        });
        await expect(api.patch("/account/profile", {})).rejects.toMatchObject({
            response: { status: 401 },
        });
    });

    it("PATCH /account/profile needs the CSRF token (403)", async () => {
        await api.post("/auth/sign-in", credentials);
        const config = {
            method: "patch",
            url: "/account/profile",
            data: JSON.stringify({ firstName: "A", lastName: "B" }),
            validateStatus: (s) => s < 400,
        };
        await expect(mockAdapter({ ...config, headers: new AxiosHeaders() })).rejects.toMatchObject(
            { response: { status: 403 } },
        );
    });

    it("PATCH answers 422 for bad fields and saves good ones", async () => {
        await api.post("/auth/sign-in", credentials);
        await expect(
            api.patch("/account/profile", { firstName: "", lastName: "Masing", mobile: "1" }),
        ).rejects.toMatchObject({
            response: { status: 422, data: { errors: { firstName: expect.any(String) } } },
        });
        const { data } = await api.patch("/account/profile", {
            firstName: "Anna",
            lastName: "Masing",
            mobile: "",
            city: "Pasig",
        });
        expect(data.profile).toMatchObject({ firstName: "Anna", city: "Pasig" });
        expect(data.user.name).toBe("Anna Masing");
        expect(data.user.password).toBeUndefined();
        const again = await api.get("/account/profile");
        expect(again.data.profile.city).toBe("Pasig");
    });

    it("a new account starts with its names and a join date of now", async () => {
        await api.post("/auth/register", {
            firstName: "Maria Clara",
            lastName: "Santos",
            email: "maria@example.com",
            password: "longenough1",
        });
        const { data } = await api.get("/account/profile");
        expect(data.profile).toMatchObject({ firstName: "Maria Clara", lastName: "Santos" });
        expect(Date.now() - new Date(data.profile.memberSince).getTime()).toBeLessThan(60000);
    });
});
