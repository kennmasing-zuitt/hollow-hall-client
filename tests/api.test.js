import { AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { api } from "../src/api.js";
import { mockAdapter } from "../src/mocks/adapter.js";
import { mockEvents } from "../src/mocks/events.js";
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
        const { useAuthStore } = await import("../src/stores/auth.js");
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
        expect(mockEvents.filter((event) => event.pick)).toHaveLength(1);
    });
});
