import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { RouterView } from "vue-router";
import App from "../src/App.vue";
import { createTestApp, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

describe("header placeholder routes", () => {
    it.each([
        ["/venues", "Venues /"],
        ["/artists", "Artists /"],
        ["/gift-cards", "Gift cards /"],
        ["/cart", "Cart /"],
    ])("%s shows the coming soon page", async (path, title) => {
        const { pinia, router } = await createTestApp();
        router.push(path);
        await router.isReady();
        const wrapper = mount(RouterView, { global: { plugins: [pinia, router] } });
        await flushPromises();
        expect(wrapper.get("h1").text()).toBe(title);
        expect(wrapper.text()).toContain("Coming soon");
    });
});

describe("footer", () => {
    it("is left out of the VIP tickets page only", async () => {
        const { pinia, router } = await createTestApp();
        expect(router.resolve("/events/1/vip/tickets").meta.noFooter).toBe(true);
        expect(router.resolve("/events").meta.noFooter).toBeUndefined();
        router.push("/events/1/vip/tickets");
        await router.isReady();
        const wrapper = mount(App, { global: { plugins: [pinia, router] } });
        await flushPromises();
        expect(wrapper.find("footer").exists()).toBe(false);
        await router.push("/events");
        await flushPromises();
        expect(wrapper.find("footer").exists()).toBe(true);
        wrapper.unmount();
    });
});
