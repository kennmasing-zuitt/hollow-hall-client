import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import AccountPage from "../src/pages/account/AccountPage.vue";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { useAuthStore } from "../src/mods/auth/auth.store.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

const customer = { email: mockUsers[0].email, password: MOCK_PASSWORD };

beforeEach(resetEnvironment);

async function openAccount() {
    const { pinia, router } = await createTestApp({ guard: true });
    await useAuthStore().signIn(customer);
    router.push("/account");
    await router.isReady();
    const wrapper = mount(AccountPage, { global: { plugins: [pinia, router] } });
    await flushPromises();
    return { wrapper, router };
}

describe("AccountPage", () => {
    it("shows the avatar row with the name and member since, and a visually hidden title", async () => {
        const { wrapper } = await openAccount();
        expect(wrapper.text()).toContain("Kenneth Masing");
        expect(wrapper.text()).toContain("Member since NOV 2026");
        expect(wrapper.text()).not.toContain("Account /");
        const h1 = wrapper.get("h1");
        expect(h1.text()).toBe("Account");
        expect(h1.classes()).toContain("visually-hidden");
        const avatar = wrapper.get(".account-avatar");
        expect(avatar.text()).toBe("KM");
        expect(avatar.attributes("style")).toContain("56px");
    });

    it("lists five links in order, each with an arrow", async () => {
        const { wrapper } = await openAccount();
        const links = wrapper.findAll("a.account-nav-link");
        expect(links.map((a) => a.attributes("href"))).toEqual([
            "/account/profile",
            "/account/security",
            "/account/payment-methods",
            "/account/notifications",
            "/my-bookings",
        ]);
        expect(links.map((a) => a.get("span").text())).toEqual([
            "Profile",
            "Sign-in and security",
            "Payment methods",
            "Notifications",
            "My bookings",
        ]);
        for (const a of links) expect(a.text()).toContain("→");
    });

    it("has one My bookings link and a Sign out button", async () => {
        const { wrapper } = await openAccount();
        expect(wrapper.findAll("a").filter((a) => a.text().includes("My bookings"))).toHaveLength(
            1,
        );
        expect(wrapper.findAll("button").map((b) => b.text())).toEqual(["Sign out"]);
    });

    it("Sign out goes home and clears the user", async () => {
        const { wrapper, router } = await openAccount();
        const signOut = wrapper.findAll("button").find((b) => b.text() === "Sign out");
        await signOut.trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("Home");
        expect(useAuthStore().isSignedIn).toBe(false);
    });
});
