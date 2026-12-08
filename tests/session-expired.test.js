import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setUnauthorizedHandler } from "../src/api.js";
import { expireMockSession } from "../src/mocks/adapter.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { createUnauthorizedHandler } from "../src/router/guards.js";
import { useAuthStore } from "../src/mods/auth/auth.store.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

const customer = { email: mockUsers[0].email, password: MOCK_PASSWORD };

beforeEach(resetEnvironment);
afterEach(() => setUnauthorizedHandler(null));

async function signedInAt(path) {
    const { router } = await createTestApp({ guard: true });
    setUnauthorizedHandler(createUnauthorizedHandler(router));
    const auth = useAuthStore();
    await auth.signIn(customer);
    await router.push(path);
    await flushPromises();
    return { router, auth };
}

describe("session expired", () => {
    it("a 401 sends the user to sign-in and remembers the page", async () => {
        const { router, auth } = await signedInAt("/my-bookings");
        expect(router.currentRoute.value.name).toBe("MyBookings");

        expireMockSession();
        await expect(api.get("/bookings")).rejects.toMatchObject({ response: { status: 401 } });
        await flushPromises();

        const route = router.currentRoute.value;
        expect(route.name).toBe("SignIn");
        expect(route.query.redirect).toBe("/my-bookings");
        expect(auth.isSignedIn).toBe(false);
    });

    it("keeps the query of the page the user was on", async () => {
        const { router } = await signedInAt("/events/2/checkout?tier=vip&qty=3");
        expireMockSession();
        await api.get("/bookings").catch(() => {});
        await flushPromises();
        expect(router.currentRoute.value.query.redirect).toBe("/events/2/checkout?tier=vip&qty=3");
    });

    it("a 401 from /auth/me does not redirect", async () => {
        const { router } = await signedInAt("/my-bookings");
        expireMockSession();
        await expect(api.get("/auth/me")).rejects.toMatchObject({ response: { status: 401 } });
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("MyBookings");
    });

    it("a wrong password does not redirect", async () => {
        const { router } = await createTestApp({ guard: true });
        setUnauthorizedHandler(createUnauthorizedHandler(router));
        await router.push("/events");
        await flushPromises();
        await expect(
            useAuthStore().signIn({ email: customer.email, password: "nope" }),
        ).rejects.toMatchObject({ response: { status: 401 } });
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("Events");
    });

    it("a 401 that arrives after a new sign-in does not sign the new session out", async () => {
        const { router, auth } = await signedInAt("/my-bookings");
        const adapter = api.defaults.adapter;
        let release;
        const late = new Promise((resolve) => (release = resolve));
        let started = false;
        // The /bookings answer is worked out now (401: the session ended) and delivered later.
        api.defaults.adapter = async (config) => {
            if (config.url !== "/bookings") return adapter(config);
            const outcome = await adapter(config).catch((error) => error);
            started = true;
            await late;
            if (outcome instanceof Error) throw outcome;
            return outcome;
        };
        try {
            expireMockSession();
            const stale = api.get("/bookings").catch((error) => error);
            await vi.waitFor(() => expect(started).toBe(true));

            await auth.signIn(customer); // a new session begins
            release();
            expect((await stale).response.status).toBe(401);
            await flushPromises();

            expect(auth.isSignedIn).toBe(true);
            expect(router.currentRoute.value.name).toBe("MyBookings");
        } finally {
            api.defaults.adapter = adapter;
        }
    });
});
