import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import EventCard from "../src/components/events/EventCard.vue";
import { createTestApp } from "./helpers.js";

const base = {
    id: "42",
    title: "Test Show",
    venue: "The Basement, Manila",
    // 07:00 UTC is 15:00 in Manila.
    startsAt: "2026-04-18T07:00:00Z",
    tiers: [
        { id: "vip", name: "VIP", price: 3800 },
        { id: "ga", name: "General admission", price: 1500 },
    ],
    photo: { src: "/photo.jpg", alt: "A stage", credit: null },
};

const mountCard = async (event, props = {}) => {
    const { pinia, router } = await createTestApp();
    router.push("/");
    await router.isReady();
    return mount(EventCard, { props: { event, ...props }, global: { plugins: [pinia, router] } });
};

describe("EventCard", () => {
    it("shows name, date in Manila time, venue and the lowest price", async () => {
        const wrapper = await mountCard(base);
        const text = wrapper.text();
        expect(text).toContain("Test Show");
        expect(text).toContain("SAT, APR 18 · 15:00 PHT");
        expect(text).toContain("The Basement, Manila");
        expect(text).toContain("From ₱1,500");
    });

    it("shows the sold-out chip only when sold out", async () => {
        expect((await mountCard(base)).find(".chip-sold-out").exists()).toBe(false);
        const flagged = await mountCard({ ...base, soldOut: true });
        expect(flagged.get(".chip-sold-out").text()).toBe("Sold out");
        const tiers = base.tiers.map((tier) => ({ ...tier, soldOut: true }));
        expect((await mountCard({ ...base, tiers })).find(".chip-sold-out").exists()).toBe(true);
    });

    it("links to the event page", async () => {
        const wrapper = await mountCard(base);
        expect(wrapper.element.tagName).toBe("A");
        expect(wrapper.attributes("href")).toBe("/events/42");
    });

    it("uses the soft monochrome photo look", async () => {
        const wrapper = await mountCard(base);
        expect(wrapper.find(".photo--mono").exists()).toBe(true);
        expect(wrapper.find(".photo--duotone").exists()).toBe(false);
        expect(wrapper.find(".photo--faded").exists()).toBe(false);
    });

    it("says Free for a free event and shows no price without tiers", async () => {
        expect((await mountCard({ ...base, tiers: [{ id: "ga", price: 0 }] })).text()).toContain(
            "Free",
        );
        expect((await mountCard({ ...base, tiers: [] })).text()).not.toContain("From");
    });
});
