import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { flushPromises } from "@vue/test-utils";
import AppHeader from "../src/components/layout/AppHeader.vue";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { useAuthStore } from "../src/mods/auth/auth.store.js";
import { mountAt, resetEnvironment, storedKeys } from "./helpers.js";

const customer = { email: mockUsers[0].email, password: MOCK_PASSWORD };

beforeEach(resetEnvironment);

const linkTexts = (wrapper, selector) =>
    wrapper.findAll(`${selector} a`).map((link) => link.text().replace(/\s+/g, " "));

describe("AppHeader", () => {
    it("signed out: shows the centre links in order, SIGN IN and CART · 02", async () => {
        const { wrapper } = await mountAt(AppHeader);
        expect(wrapper.text()).toContain("Hollow Hall");
        expect(linkTexts(wrapper, ".ah-nav-links")).toEqual([
            "What's on",
            "Venues",
            "Artists",
            "Gift cards",
            "VIP",
        ]);
        expect(linkTexts(wrapper, ".ah-nav-account")).toEqual(["Sign in", "Cart · 02"]);
        const text = wrapper.text();
        expect(text).not.toMatch(/\bEvents\b(?! ·)/);
        expect(text).not.toContain("Sign out");
        expect(text).not.toContain("My bookings");
        expect(wrapper.find(".btn-primary").exists()).toBe(false);
    });

    it("signed in: shows the first name and My bookings, no Sign in, no Sign out", async () => {
        const { wrapper } = await mountAt(AppHeader);
        await useAuthStore().signIn(customer);
        await nextTick();
        expect(linkTexts(wrapper, ".ah-nav-account")).toEqual(["Kenneth", "My bookings"]);
        expect(wrapper.get('a[href="/account"]').text()).toBe("Kenneth");
        const text = wrapper.text();
        expect(text).not.toContain("Masing");
        expect(text).not.toContain("Sign in");
        expect(text).not.toContain("Sign out");
        expect(wrapper.find("button.ah-nav-button").exists()).toBe(false);
    });

    it("signing out from the account menu brings back Sign in", async () => {
        const { wrapper } = await mountAt(AppHeader);
        const auth = useAuthStore();
        await auth.signIn(customer);
        await nextTick();
        await auth.signOut();
        await nextTick();
        expect(wrapper.text()).toContain("Sign in");
        expect(wrapper.text()).not.toContain("My bookings");
    });

    it("VIP is the last centre link, signed out and signed in, and opens /vip", async () => {
        for (const signedIn of [false, true]) {
            const { wrapper, router } = await mountAt(AppHeader);
            if (signedIn) {
                await useAuthStore().signIn(customer);
                await nextTick();
            }
            const links = wrapper.findAll(".ah-nav-links a");
            const vip = links.at(-1);
            expect(vip.text()).toBe("VIP");
            expect(vip.classes()).toContain("ah-nav-vip");
            expect(vip.attributes("href")).toBe("/vip");
            await vip.trigger("click");
            await flushPromises();
            expect(router.currentRoute.value.path).toBe("/vip");
        }
    });

    it("styles VIP in brass with a 1px brass outline and no signal red", () => {
        const css = readFileSync("src/styles/amplified-hollow.css", "utf8");
        const rule = css.match(/\.ah-nav \.nav-link\.ah-nav-vip \{([^}]*)\}/)[1];
        expect(rule).toContain("border: 1px solid var(--ah-brass)");
        expect(rule).toContain("padding: 7px 12px");
        const vipRules = [...css.matchAll(/([^{}]*\.ah-nav-vip[^{}]*)\{([^}]*)\}/g)];
        for (const [, , body] of vipRules) expect(body).not.toContain("--ah-signal");
    });

    it("the Cart link opens the placeholder cart page", async () => {
        const { wrapper, router } = await mountAt(AppHeader);
        const cart = wrapper.findAll(".ah-nav-account a").find((a) => a.text().includes("Cart"));
        expect(cart.attributes("href")).toBe("/cart");
        await cart.trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("Cart");
        expect(router.currentRoute.value.meta.title).toBe("Cart");
    });

    it("marks the current page without an underline", async () => {
        const { wrapper } = await mountAt(AppHeader, "/events");
        const active = wrapper.get("a.router-link-exact-active");
        expect(active.text()).toBe("What's on");
        const css = readFileSync("src/styles/amplified-hollow.css", "utf8");
        expect(css).not.toMatch(/\.nav-link[^{]*::after/);
        expect(css).not.toMatch(/router-link-exact-active::after/);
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
