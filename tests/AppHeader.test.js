import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import AppHeader from "../src/components/layout/AppHeader.vue";
import { useAuthStore } from "../src/stores/auth.js";
import { mountAt } from "./helpers.js";

beforeEach(() => localStorage.clear());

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
        auth.signIn();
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
        auth.signIn();
        await nextTick();
        await wrapper.get("button.ah-nav-button").trigger("click");
        expect(auth.isSignedIn).toBe(false);
        expect(wrapper.text()).toContain("Sign in");
    });

    it("restores the session from localStorage", async () => {
        const { pinia } = await mountAt(AppHeader);
        useAuthStore(pinia).signIn();
        const fresh = await mountAt(AppHeader);
        const auth = useAuthStore(fresh.pinia);
        expect(auth.isSignedIn).toBe(false);
        auth.init();
        expect(auth.user.name).toBe("Ana Reyes");
    });

    it("uses only links and buttons that can be reached with the keyboard", async () => {
        const { wrapper } = await mountAt(AppHeader);
        useAuthStore().signIn();
        await nextTick();
        const interactive = wrapper.findAll("a, button, input");
        expect(interactive.length).toBeGreaterThan(4);
        for (const el of interactive) {
            expect(el.attributes("tabindex")).not.toBe("-1");
        }
    });
});
