import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import AccountPage from "../src/pages/AccountPage.vue";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { useAuthStore } from "../src/stores/auth.js";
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
    it("shows the name, member since and the links", async () => {
        const { wrapper } = await openAccount();
        const text = wrapper.text();
        expect(text).toContain("Kenneth Masing");
        expect(text).toContain("Member since NOV 2026");
        expect(wrapper.get('a[href="/account/profile"]').text()).toBe("Profile");
        expect(wrapper.get('a[href="/my-bookings"]').text()).toContain("My bookings");
        expect(text).toContain("Sign out");
    });

    it("does not show features that are not built", async () => {
        const { wrapper } = await openAccount();
        expect(wrapper.text()).not.toContain("Payment methods");
        expect(wrapper.text()).not.toContain("Notifications");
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
