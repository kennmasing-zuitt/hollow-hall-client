import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { h } from "vue";
import { RouterView } from "vue-router";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

// Mount the real route (through the sign-in guard) and return the page's display h1.
async function titleAt(path, user = 0) {
    if (user !== null) {
        await api.post("/auth/sign-in", { email: mockUsers[user].email, password: MOCK_PASSWORD });
    }
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(path);
    await router.isReady();
    const wrapper = mount(
        { render: () => h(RouterView) },
        { global: { plugins: [pinia, router] } },
    );
    await flushPromises();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await flushPromises();
    const h1 = wrapper.findAll("h1.display")[0];
    expect(h1, `h1.display at ${path}`).toBeTruthy();
    return h1;
}

describe("shared solid page titles", () => {
    it.each([
        ["/sign-in", null],
        ["/forgot-password", null],
        ["/reset-password", null],
        ["/events", 0],
        ["/my-bookings", 0],
        ["/account/profile", 0],
        ["/events/1/enquire/skybox", 0],
    ])("%s is page-title and not hollow", async (path, user) => {
        const h1 = await titleAt(path, user);
        expect(h1.classes()).toContain("page-title");
        expect(h1.classes()).not.toContain("hollow");
    });

    it("My bookings is the one display-lg title", async () => {
        const h1 = await titleAt("/my-bookings");
        expect(h1.classes()).toContain("page-title--lg");
    });

    it.each([
        "/admin/events",
        "/admin/bookings",
        "/admin/enquiries",
        "/admin/refunds",
        "/admin/events/a4/details",
        "/admin/events/a4/tickets",
        "/admin/events/a4/publish",
    ])("%s is an admin page-title and not hollow", async (path) => {
        const h1 = await titleAt(path, 1);
        expect(h1.classes()).toEqual(expect.arrayContaining(["page-title", "page-title--admin"]));
        expect(h1.classes()).not.toContain("hollow");
    });

    it("hero and confirmation titles stay hollow", async () => {
        expect((await titleAt("/", 0)).classes()).toContain("hollow");
        expect((await titleAt("/events/1", 0)).classes()).toContain("hollow");
    });
});
