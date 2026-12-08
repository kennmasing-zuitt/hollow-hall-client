import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import HomeSearchBand from "../src/components/layout/SearchBand.vue";
import { mockEvents } from "../src/mocks/events.js";
import EventsPage from "../src/pages/public/EventsPage.vue";
import { searchEvents } from "../src/mods/events/lib/eventSearch.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

async function openBand() {
    const { pinia, router } = await createTestApp();
    router.push("/");
    await router.isReady();
    const wrapper = mount(HomeSearchBand, { global: { plugins: [pinia, router] } });
    return { wrapper, router };
}

async function submit(wrapper) {
    await wrapper.get("form").trigger("submit");
    await flushPromises();
}

describe("HomeSearchBand", () => {
    it("shows the What, Where and When fields with their defaults", async () => {
        const { wrapper } = await openBand();
        expect(wrapper.get("form").attributes("role")).toBe("search");
        const text = wrapper.text();
        expect(text).toContain("What");
        expect(text).toContain("Where");
        expect(text).toContain("When");
        expect(wrapper.get("input[name=q]").attributes("placeholder")).toBe(
            "Artist, event or venue",
        );
        const where = wrapper.get("select[name=where]");
        expect(where.findAll("option").map((o) => o.text())).toEqual(["Metro Manila"]);
        const when = wrapper.get("select[name=when]");
        expect(when.findAll("option").map((o) => o.text())).toEqual([
            "Any date",
            "Today",
            "This week",
            "This month",
        ]);
        expect(when.element.value).toBe("");
        expect(wrapper.get("button[type=submit]").text()).toContain("Search");
    });

    it("typing a word and submitting opens /events?q=...", async () => {
        const { wrapper, router } = await openBand();
        await wrapper.get("input[name=q]").setValue("bini");
        await submit(wrapper);
        expect(router.currentRoute.value.path).toBe("/events");
        expect(router.currentRoute.value.query).toEqual({ q: "bini", when: "any" });
    });

    it("the Events page then lists only the matching events", async () => {
        const { wrapper, router } = await openBand();
        await wrapper.get("input[name=q]").setValue("bini");
        await submit(wrapper);
        const events = mount(EventsPage, { global: { plugins: [router] } });
        await flushPromises();
        const shown = events
            .findAll(".event-card, .featured")
            .map((card) => card.attributes("href"));
        const expected = searchEvents(mockEvents, { q: "bini", when: "any" }, new Date()).map(
            (event) => `/events/${event.id}`,
        );
        expect(expected.length).toBeGreaterThan(0);
        expect(expected.length).toBeLessThan(mockEvents.length);
        expect([...shown].sort()).toEqual([...expected].sort());
        events.unmount();
    });

    it("choosing This week leaves when out, because This week is the Events page default", async () => {
        const { wrapper, router } = await openBand();
        await wrapper.get("select[name=when]").setValue("week");
        await submit(wrapper);
        expect(router.currentRoute.value.path).toBe("/events");
        expect(router.currentRoute.value.query).toEqual({});
    });

    it("an empty submit opens /events?when=any (every date)", async () => {
        const { wrapper, router } = await openBand();
        await submit(wrapper);
        expect(router.currentRoute.value.fullPath).toBe("/events?when=any");
    });
});
