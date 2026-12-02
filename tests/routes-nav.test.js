import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { RouterView } from "vue-router";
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
