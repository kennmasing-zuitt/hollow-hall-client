import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import EventCard from "../src/mods/events/components/EventCard.vue";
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

const manilaDate = (days) =>
    new Date(Date.now() + 8 * 3600 * 1000 + days * 86400000).toISOString().slice(0, 10);

const mountCard = async (event, props = {}) => {
    const { pinia, router } = await createTestApp();
    router.push("/");
    await router.isReady();
    return mount(EventCard, { props: { event, ...props }, global: { plugins: [pinia, router] } });
};

describe("EventCard", () => {
    it("shows date, name and venue in that order, with no price line", async () => {
        const wrapper = await mountCard(base);
        const lines = wrapper.get(".event-card-body").element.children;
        expect([...lines].map((el) => el.textContent.trim())).toEqual([
            "SAT, APR 18 · 15:00 PHT",
            "Test Show",
            "The Basement, Manila",
        ]);
        expect(wrapper.get("h3").text()).toBe("Test Show");
        expect(wrapper.text()).not.toContain("From ₱");
        expect(wrapper.find(".event-card-price").exists()).toBe(false);
    });

    it("says TODAY or TOMORROW for near dates", async () => {
        const today = await mountCard({ ...base, startsAt: `${manilaDate(0)}T21:00:00+08:00` });
        expect(today.get("time").text()).toBe("TODAY · 21:00 PHT");
        const tomorrow = await mountCard({ ...base, startsAt: `${manilaDate(1)}T20:00:00+08:00` });
        expect(tomorrow.get("time").text()).toBe("TOMORROW · 20:00 PHT");
    });

    it.each([
        ["price", base, "FROM ₱1,500", "chip-price"],
        ["free", { ...base, tiers: [{ id: "ga", price: 0 }] }, "FREE", "chip-price"],
        [
            "few left",
            { ...base, tiers: [{ id: "ga", price: 2200, remaining: 40 }] },
            "FEW LEFT · ₱2,200",
            null,
        ],
        ["sold out", { ...base, soldOut: true }, "SOLD OUT · WAITLIST", "chip-sold-out"],
        ["cancelled", { ...base, status: "cancelled" }, "CANCELLED", "chip-dim"],
    ])("shows one chip on the image for %s", async (_name, event, label, extraClass) => {
        const wrapper = await mountCard(event);
        const chips = wrapper.findAll(".chip");
        expect(chips).toHaveLength(1);
        expect(chips[0].text()).toBe(label);
        expect(wrapper.get(".photo .chip").exists()).toBe(true);
        if (extraClass) expect(chips[0].classes()).toContain(extraClass);
        else expect(chips[0].classes()).toEqual(expect.not.arrayContaining(["chip-price"]));
    });

    it("shows no chip without tiers", async () => {
        expect((await mountCard({ ...base, tiers: [] })).find(".chip").exists()).toBe(false);
    });

    it("strikes through a cancelled name", async () => {
        const wrapper = await mountCard({ ...base, status: "cancelled" });
        expect(wrapper.get("h3").classes()).toContain("is-cancelled");
    });

    it("has no panel and never shows the photo credit", async () => {
        const credit = { author: "A. Photographer", license: "CC BY 4.0" };
        const wrapper = await mountCard({ ...base, photo: { ...base.photo, credit } });
        expect(wrapper.find(".photo-credit").exists()).toBe(false);
        expect(wrapper.html()).not.toMatch(/stage|panel/);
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

    it("still renders beside the text when horizontal", async () => {
        const wrapper = await mountCard(base, { horizontal: true });
        expect(wrapper.classes()).toContain("event-card--horizontal");
        expect(wrapper.get(".photo").attributes("style")).toContain("269 / 180");
        expect(wrapper.get(".photo .chip").text()).toBe("FROM ₱1,500");
        expect(wrapper.get("h3").text()).toBe("Test Show");
    });
});
