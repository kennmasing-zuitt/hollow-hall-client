import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { useAuthStore } from "../src/mods/auth/auth.store.js";
import { safeRedirect } from "../src/mods/auth/lib/redirect.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

const customer = { email: mockUsers[0].email, password: MOCK_PASSWORD };
const admin = { email: mockUsers[1].email, password: MOCK_PASSWORD };
const checkout = "/events/1/checkout?tier=ga&qty=2";

beforeEach(resetEnvironment);

async function go(router, path) {
    await router.push(path);
    await flushPromises();
    return router.currentRoute.value;
}

describe("router guard", () => {
    for (const path of ["/", "/events", "/events/1", "/sign-in"]) {
        it(`a guest can open ${path}`, async () => {
            const { router } = await createTestApp({ guard: true });
            const route = await go(router, path);
            expect(route.fullPath).toBe(path);
        });
    }

    it("a guest opening the profile lands on sign-in", async () => {
        const { router } = await createTestApp({ guard: true });
        const route = await go(router, "/account/profile");
        expect(route.name).toBe("SignIn");
        expect(route.query.redirect).toBe("/account/profile");
    });

    it("a guest going to checkout lands on sign-in and keeps the same link", async () => {
        const { router } = await createTestApp({ guard: true });
        const route = await go(router, checkout);
        expect(route.name).toBe("SignIn");
        expect(route.query.redirect).toBe(checkout);
    });

    it("a guest opening a booking confirmation lands on sign-in and keeps the link", async () => {
        const { router } = await createTestApp({ guard: true });
        const path = "/bookings/HHB-260418-0731/confirmation";
        const route = await go(router, path);
        expect(route.name).toBe("SignIn");
        expect(route.query.redirect).toBe(path);
    });

    it("a guest opening booking details lands on sign-in and keeps the link", async () => {
        const { router } = await createTestApp({ guard: true });
        const path = "/bookings/HHB-260418-0731";
        const route = await go(router, path);
        expect(route.name).toBe("SignIn");
        expect(route.query.redirect).toBe(path);
    });

    it("after sign-in the user is back on the same event, tier and quantity", async () => {
        const { router } = await createTestApp({ guard: true });
        await go(router, checkout);
        await useAuthStore().signIn(customer);
        await router.replace(safeRedirect(router.currentRoute.value.query.redirect));
        await flushPromises();
        const route = router.currentRoute.value;
        expect(route.fullPath).toBe(checkout);
        expect(route.params.id).toBe("1");
        expect(route.query).toEqual({ tier: "ga", qty: "2" });
    });

    // /admin forwards to the events list, so the guard sees that address.
    for (const path of [
        "/admin",
        "/admin/events",
        "/admin/events/a1/details",
        "/admin/bookings",
        "/admin/bookings/HHB-260418-0731",
        "/admin/enquiries",
        "/admin/enquiries/HHE-261202-0079",
        "/admin/reports",
        "/admin/settings",
    ]) {
        const opened = path === "/admin" ? "/admin/events" : path;

        it(`a guest going to ${path} is sent to sign-in`, async () => {
            const { router } = await createTestApp({ guard: true });
            const route = await go(router, path);
            expect(route.name).toBe("SignIn");
            expect(route.query.redirect).toBe(opened);
        });

        it(`a customer going to ${path} sees No access`, async () => {
            const { router } = await createTestApp({ guard: true });
            await useAuthStore().signIn(customer);
            const route = await go(router, path);
            expect(route.name).toBe("NoAccess");
        });

        it(`an admin can open ${path}`, async () => {
            const { router } = await createTestApp({ guard: true });
            await useAuthStore().signIn(admin);
            const route = await go(router, path);
            expect(route.fullPath).toBe(opened);
        });
    }

    it("an admin opening /admin lands on the events list", async () => {
        const { router } = await createTestApp({ guard: true });
        await useAuthStore().signIn(admin);
        const route = await go(router, "/admin");
        expect(route.name).toBe("AdminEvents");
    });

    it("a customer cannot open the new event page", async () => {
        const { router } = await createTestApp({ guard: true });
        await useAuthStore().signIn(customer);
        const route = await go(router, "/admin/events/new");
        expect(route.name).toBe("NoAccess");
    });

    it("a customer can open checkout", async () => {
        const { router } = await createTestApp({ guard: true });
        await useAuthStore().signIn(customer);
        const route = await go(router, checkout);
        expect(route.name).toBe("Checkout");
    });
});

describe("safeRedirect", () => {
    it("keeps paths inside the app", () => {
        expect(safeRedirect(checkout)).toBe(checkout);
        expect(safeRedirect("/my-bookings")).toBe("/my-bookings");
    });

    it("rejects other sites and odd values", () => {
        for (const bad of [
            "//evil.com",
            "https://x",
            "/\\evil.com",
            "javascript:alert(1)",
            "events",
            "/a\nb",
            "",
            null,
            undefined,
            ["/x"],
        ]) {
            expect(safeRedirect(bad)).toBe("/");
        }
        expect(safeRedirect("//evil.com", "/events")).toBe("/events");
    });
});
