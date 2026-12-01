import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import AppHeader from "../src/components/layout/AppHeader.vue";
import { useAuthStore } from "../src/stores/auth.js";
import { mountAt } from "./helpers.js";

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
});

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

    it("keeps the token in memory only, never in web storage", async () => {
        const { pinia } = await mountAt(AppHeader);
        const auth = useAuthStore(pinia);
        auth.signIn();
        expect(auth.token).toBeTruthy();
        expect(localStorage.getItem("token")).toBeNull();
        expect(localStorage.getItem("user")).toBeNull();
        expect(localStorage.length).toBe(0);
        for (const store of [localStorage, sessionStorage]) {
            for (const key of Object.keys(store)) {
                expect(store.getItem(key)).not.toContain(auth.token);
            }
        }
    });

    it("a fresh app starts signed out, and sign-out removes stale keys", async () => {
        localStorage.setItem("token", "old");
        localStorage.setItem("user", "{}");
        const { pinia } = await mountAt(AppHeader);
        const auth = useAuthStore(pinia);
        expect(auth.isSignedIn).toBe(false);
        expect(auth.token).toBeNull();
        auth.signOut();
        expect(localStorage.getItem("token")).toBeNull();
        expect(localStorage.getItem("user")).toBeNull();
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
