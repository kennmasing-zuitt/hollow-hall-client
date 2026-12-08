import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "../src/layouts/AdminLayout.vue";
import { useAuthStore } from "../src/mods/auth/auth.store.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

const mounted = [];
async function open(path = "/admin/events", props = {}) {
    const { pinia, router } = await createTestApp({ guard: false });
    router.push(path);
    await router.isReady();
    const wrapper = mount(AdminLayout, {
        props,
        slots: { default: "<p>Page</p>" },
        global: { plugins: [pinia, router] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    return { wrapper, router, pinia };
}

beforeEach(() => resetEnvironment());
afterEach(() => {
    mounted.splice(0).forEach((w) => w.unmount());
    vi.restoreAllMocks();
});

describe("Admin layout navigation", () => {
    it("lists Events, Bookings, Reports and Settings, and nothing else", async () => {
        const { wrapper } = await open();
        const links = wrapper.findAll("nav[aria-label=Organiser] a");
        expect(links.map((a) => a.text())).toEqual(["Events", "Bookings", "Reports", "Settings"]);
        expect(links.map((a) => a.attributes("href"))).toEqual([
            "/admin/events",
            "/admin/bookings",
            "/admin/reports",
            "/admin/settings",
        ]);
        expect(wrapper.text()).not.toMatch(/Refunds|Enquiries/);
    });

    it("shows Reports and Settings like the other items, not dimmed or disabled", async () => {
        const { wrapper } = await open();
        expect(wrapper.find(".is-soon").exists()).toBe(false);
        expect(wrapper.find("[aria-disabled]").exists()).toBe(false);
    });

    it("marks the current page", async () => {
        const { wrapper } = await open("/admin/bookings");
        const active = wrapper.findAll("nav a.router-link-active").map((a) => a.text());
        expect(active).toEqual(["Bookings"]);
    });

    it("has Help centre and Sign out under the navigation", async () => {
        const { wrapper } = await open();
        const foot = wrapper.get(".admin-side-foot");
        expect(foot.text()).toContain("Help centre →");
        expect(foot.text()).toContain("Sign out");
    });

    it("has the page slot and the View site link", async () => {
        const { wrapper } = await open();
        expect(wrapper.get(".admin-content").text()).toBe("Page");
        const site = wrapper
            .get("[data-test=admin-bar]")
            .findAll("a")
            .find((a) => a.text() === "View site →");
        expect(site.attributes("href")).toBe("/");
    });
});

describe("Admin layout top bar", () => {
    const create = (wrapper) => wrapper.find("[data-test=admin-create]");

    it("shows a red Create event button for create=primary", async () => {
        const { wrapper } = await open("/admin/events", { create: "primary" });
        expect(create(wrapper).text()).toBe("+ Create event");
        expect(create(wrapper).classes()).toContain("btn-primary");
        expect(create(wrapper).attributes("href")).toBe("/admin/events/new");
    });

    it("shows an outlined button by default and none for create=none", async () => {
        const first = await open("/admin/bookings");
        expect(create(first.wrapper).classes()).toContain("btn-outline");
        const second = await open("/admin/events", { create: "none" });
        expect(create(second.wrapper).exists()).toBe(false);
    });

    it("opens and closes the organiser menu", async () => {
        const { wrapper } = await open();
        const button = wrapper.get("[data-test=admin-menu-button]");
        expect(button.text()).toContain("Live Nation PH");
        expect(button.attributes("aria-expanded")).toBe("false");
        expect(wrapper.find("[data-test=admin-menu]").exists()).toBe(false);

        await button.trigger("click");
        expect(button.attributes("aria-expanded")).toBe("true");
        expect(wrapper.get("[data-test=admin-menu]").text()).toContain("Sign out");

        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        await flushPromises();
        expect(wrapper.find("[data-test=admin-menu]").exists()).toBe(false);
    });

    it("shows the signed-in name in the menu", async () => {
        const { wrapper, pinia } = await open();
        useAuthStore(pinia).user = { name: "Hollow Hall Admin", role: "admin" };
        await wrapper.get("[data-test=admin-menu-button]").trigger("click");
        expect(wrapper.get("[data-test=admin-menu]").text()).toContain("Hollow Hall Admin");
    });

    it("Sign out in the menu and in the side navigation calls the auth store and leaves", async () => {
        for (const pick of [
            (w) => w.get("[data-test=admin-side-signout]"),
            async (w) => {
                await w.get("[data-test=admin-menu-button]").trigger("click");
                return w.get("[data-test=admin-menu-signout]");
            },
        ]) {
            const { wrapper, router, pinia } = await open();
            const signOut = vi
                .spyOn(useAuthStore(pinia), "signOut")
                .mockResolvedValue({ serverSignedOut: true });
            await (await pick(wrapper)).trigger("click");
            await flushPromises();
            expect(signOut).toHaveBeenCalledTimes(1);
            expect(router.currentRoute.value.path).toBe("/");
        }
    });
});
