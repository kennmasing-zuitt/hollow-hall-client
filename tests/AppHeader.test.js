import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { flushPromises } from "@vue/test-utils";
import AppHeader from "../src/components/layout/AppHeader.vue";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { useAuthStore } from "../src/stores/auth.js";
import { mountAt, resetEnvironment, storedKeys } from "./helpers.js";

const customer = { email: mockUsers[0].email, password: MOCK_PASSWORD };

beforeEach(resetEnvironment);

describe("AppHeader", () => {
    it("signed out: shows logo, Events, VIP and Sign in", async () => {
        const { wrapper } = await mountAt(AppHeader);
        const text = wrapper.text();
        expect(text).toContain("Hollow Hall");
        expect(text).toContain("Events");
        expect(text).toContain("VIP");
        expect(text).toContain("Sign in");
        expect(text).not.toContain("My bookings");
        expect(wrapper.find(".btn-primary").exists()).toBe(false);
    });

    it("signed in: shows the user name and My bookings, hides Sign in", async () => {
        const { wrapper } = await mountAt(AppHeader);
        const auth = useAuthStore();
        await auth.signIn(customer);
        await nextTick();
        const text = wrapper.text();
        expect(text).toContain("Ana Reyes");
        expect(text).toContain("My bookings");
        expect(text).toContain("Sign out");
        expect(text).not.toContain("Sign in");
    });

    it("signing out brings back Sign in", async () => {
        const { wrapper } = await mountAt(AppHeader);
        const auth = useAuthStore();
        await auth.signIn(customer);
        await nextTick();
        await wrapper.get("button.ah-nav-button").trigger("click");
        await flushPromises();
        expect(auth.isSignedIn).toBe(false);
        expect(wrapper.text()).toContain("Sign in");
    });

    it("Sign out ends the session and opens Home", async () => {
        const { wrapper, router } = await mountAt(AppHeader, "/events");
        const auth = useAuthStore();
        await auth.signIn(customer);
        await nextTick();
        await wrapper.get("button.ah-nav-button").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("Home");
        expect(auth.isSignedIn).toBe(false);
        await expect(api.get("/auth/me")).rejects.toMatchObject({ response: { status: 401 } });
    });

    it("keeps no token anywhere: web storage stays empty after sign-in and sign-out", async () => {
        const { pinia } = await mountAt(AppHeader);
        const auth = useAuthStore(pinia);
        await auth.signIn(customer);
        expect(auth.token).toBeUndefined();
        expect(storedKeys()).toEqual([]);
        await auth.signOut();
        expect(storedKeys()).toEqual([]);
    });

    it("a fresh app starts signed out, and sign-out removes stale keys", async () => {
        localStorage.setItem("token", "old");
        localStorage.setItem("user", "{}");
        const { pinia } = await mountAt(AppHeader);
        const auth = useAuthStore(pinia);
        expect(auth.isSignedIn).toBe(false);
        await auth.signOut();
        expect(localStorage.getItem("token")).toBeNull();
        expect(localStorage.getItem("user")).toBeNull();
    });

    it("uses only links and buttons that can be reached with the keyboard", async () => {
        const { wrapper } = await mountAt(AppHeader);
        await useAuthStore().signIn(customer);
        await nextTick();
        const interactive = wrapper.findAll("a, button, input");
        expect(interactive.length).toBeGreaterThan(4);
        for (const el of interactive) {
            expect(el.attributes("tabindex")).not.toBe("-1");
        }
    });
});
