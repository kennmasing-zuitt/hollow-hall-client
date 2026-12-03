import { flushPromises, mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import App from "../src/App.vue";
import { createTestApp, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

let wrapper;
afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
});

async function mountApp(path) {
    const { pinia, router } = await createTestApp();
    router.push(path);
    await router.isReady();
    wrapper = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body });
    await flushPromises();
    return { router };
}

const toggle = () => wrapper.get("button.ah-search-toggle");
const band = () => wrapper.get("#search-band");
const isOpen = () => band().classes("search-panel--open");

describe("search toggle", () => {
    it("is a real button with an accessible name, aria-expanded and aria-controls", async () => {
        await mountApp("/");
        const button = toggle();
        expect(button.element.tagName).toBe("BUTTON");
        expect(button.attributes("type")).toBe("button");
        expect(button.attributes("aria-label")).toBe("Search");
        expect(button.attributes("aria-controls")).toBe("search-band");
        expect(button.attributes("aria-expanded")).toBe("false");
        expect(wrapper.find("#search-band").exists()).toBe(true);
    });

    it("sits after the account links, at the far right of the nav", async () => {
        await mountApp("/");
        const nav = wrapper.get("nav.ah-nav").element;
        expect(nav.lastElementChild).toBe(toggle().element);
    });

    it("the band is closed by default on Home and on another page", async () => {
        for (const path of ["/", "/events", "/venues"]) {
            await mountApp(path);
            expect(toggle().attributes("aria-expanded")).toBe("false");
            expect(isOpen()).toBe(false);
            expect(band().attributes("inert")).toBeDefined();
            wrapper.unmount();
        }
        wrapper = undefined;
    });

    it("the icon opens and closes the band and flips aria-expanded", async () => {
        await mountApp("/events");
        await toggle().trigger("click");
        expect(toggle().attributes("aria-expanded")).toBe("true");
        expect(toggle().classes()).toContain("ah-search-toggle--open");
        expect(isOpen()).toBe(true);
        expect(band().attributes("inert")).toBeUndefined();
        await toggle().trigger("click");
        expect(toggle().attributes("aria-expanded")).toBe("false");
        expect(toggle().classes()).not.toContain("ah-search-toggle--open");
        expect(isOpen()).toBe(false);
        expect(band().attributes("inert")).toBeDefined();
    });

    it("opening moves focus into the WHAT field", async () => {
        await mountApp("/");
        await toggle().trigger("click");
        await nextTick();
        expect(document.activeElement).toBe(wrapper.get("input[name=q]").element);
    });

    it("Escape closes the band and returns focus to the icon", async () => {
        await mountApp("/");
        await toggle().trigger("click");
        await nextTick();
        expect(document.activeElement).toBe(wrapper.get("input[name=q]").element);
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await nextTick();
        expect(isOpen()).toBe(false);
        expect(toggle().attributes("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(toggle().element);
    });

    it("Escape with the band closed does nothing", async () => {
        await mountApp("/");
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await nextTick();
        expect(isOpen()).toBe(false);
        expect(document.activeElement).not.toBe(toggle().element);
    });

    it("a route change closes it", async () => {
        const { router } = await mountApp("/");
        await toggle().trigger("click");
        expect(isOpen()).toBe(true);
        await router.push("/venues");
        await flushPromises();
        expect(isOpen()).toBe(false);
        expect(toggle().attributes("aria-expanded")).toBe("false");
    });

    it("searching from the open band opens /events with the query and closes the band", async () => {
        const { router } = await mountApp("/venues");
        await toggle().trigger("click");
        await wrapper.get("input[name=q]").setValue("bini");
        await wrapper.get("form").trigger("submit");
        await flushPromises();
        expect(router.currentRoute.value.path).toBe("/events");
        expect(router.currentRoute.value.query).toEqual({ q: "bini", when: "any" });
        expect(isOpen()).toBe(false);
    });

    it("is not in the admin layout", async () => {
        await mountApp("/admin/events");
        expect(wrapper.find("button.ah-search-toggle").exists()).toBe(false);
    });

    it("anchor jumps leave room for the 72px sticky nav", () => {
        const css = readFileSync("src/styles/amplified-hollow.css", "utf8");
        const html = css.match(/\nhtml \{([^}]*)\}/)[1];
        expect(html).toContain("scroll-padding-top: 72px");
    });

    it("the header is sticky at the top above the page, and the band slides in 300ms", () => {
        const css = readFileSync("src/styles/amplified-hollow.css", "utf8");
        const header = css.match(/\.ah-header \{([^}]*)\}/)[1];
        expect(header).toContain("position: sticky");
        expect(header).toContain("top: 0");
        expect(header).toContain("z-index: 45");
        expect(header).toContain("background: var(--ah-ink)");
        const band = readFileSync("src/components/layout/SearchBand.vue", "utf8");
        expect(band).toContain("transition: grid-template-rows 0.3s ease-out");
        expect(band).not.toContain("prefers-reduced-motion");
    });
});
