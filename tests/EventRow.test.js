import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import EventRow from "../src/mods/events/components/EventRow.vue";
import { createTestApp } from "./helpers.js";

const base = {
    id: "42",
    title: "Test Show",
    venue: "The Basement",
    // 06:00 UTC is 14:00 in Manila.
    startsAt: "2026-04-25T06:00:00Z",
    status: "scheduled",
    tiers: [{ id: "ga", name: "General admission", price: 800 }],
};

const mountRow = async (event, props = {}) => {
    const { pinia, router } = await createTestApp();
    router.push("/");
    await router.isReady();
    return mount(EventRow, { props: { event, ...props }, global: { plugins: [pinia, router] } });
};

const flat = (text) => text.replace(/\s+/g, " ").trim();

describe("EventRow compact (Home)", () => {
    it("shows the date as two mono lines, without weekday or PHT", async () => {
        const wrapper = await mountRow(base, { compact: true });
        expect(wrapper.get(".event-row-day").text()).toBe("APR 25");
        expect(wrapper.get(".event-row-clock").text()).toBe("14:00");
        const when = wrapper.get(".event-row-when");
        expect(when.text()).not.toMatch(/PHT|SAT|SUN|MON|TUE|WED|THU|FRI/);
        expect(when.get("time").classes()).toContain("mono");
    });

    it("puts the admission tag after the venue in a sans line", async () => {
        const wrapper = await mountRow({ ...base, admission: "Standing" }, { compact: true });
        const venue = wrapper.get(".event-row-venue");
        expect(flat(venue.text())).toBe("The Basement · Standing");
        expect(venue.classes()).toContain("event-row-venue--sans");
        expect(venue.classes()).not.toContain("mono");
    });

    it("shows only the venue when there is no admission tag", async () => {
        const wrapper = await mountRow(base, { compact: true });
        expect(flat(wrapper.get(".event-row-venue").text())).toBe("The Basement");
    });

    it("marks a cancelled event: tag, dimmed row class and the status text", async () => {
        const wrapper = await mountRow(
            { ...base, venue: "BGC, Taguig", status: "cancelled" },
            { compact: true },
        );
        expect(wrapper.classes()).toContain("is-cancelled");
        expect(flat(wrapper.get(".event-row-venue").text())).toBe("BGC, Taguig · Cancelled");
        expect(wrapper.get(".event-row-status").text()).toBe("Cancelled");
        expect(wrapper.find(".event-row-tag--cancelled").exists()).toBe(true);
        expect(wrapper.find(".chip").exists()).toBe(false);
    });

    it("shows the price under a plain event, with no few-left line", async () => {
        const wrapper = await mountRow(base, { compact: true });
        expect(flat(wrapper.get(".event-row-status").text())).toBe("₱800");
        expect(wrapper.find(".event-row-few-left").exists()).toBe(false);
    });

    it("puts FEW LEFT under the price, in signal red, without underline", async () => {
        const tiers = [{ id: "ga", name: "General admission", price: 800, remaining: 30 }];
        const wrapper = await mountRow({ ...base, tiers }, { compact: true });
        const status = wrapper.get(".event-row-status");
        expect(flat(status.text())).toBe("₱800 Few left");
        expect(status.get(".mono").text()).toBe("₱800");
        const note = status.get(".event-row-few-left");
        expect(note.text()).toBe("Few left");
        expect(note.element.previousElementSibling.textContent).toBe("₱800");
        // On a phone the row's CSS turns this into one signal line, "₱800 · FEW LEFT" (Figma 62-1734).
        expect(wrapper.classes()).toContain("event-row--few-left");
    });

    it("does not mark a plain or sold-out compact row as few left", async () => {
        expect((await mountRow(base, { compact: true })).classes()).not.toContain(
            "event-row--few-left",
        );
    });

    it("shows the price, not the sold-out chip, for a sold-out event", async () => {
        const tiers = [{ id: "ga", name: "General admission", price: 1200, soldOut: true }];
        const wrapper = await mountRow({ ...base, tiers }, { compact: true });
        expect(flat(wrapper.get(".event-row-status").text())).toBe("₱1,200");
        expect(wrapper.find(".chip-sold-out").exists()).toBe(false);
    });

    it("shows no price for an event without a priced tier", async () => {
        const tiers = [{ id: "sky", name: "Skybox", price: null, onRequest: true }];
        const wrapper = await mountRow({ ...base, tiers }, { compact: true });
        expect(wrapper.get(".event-row-status").text()).toBe("");
    });

    it("keeps the sold-out chip in the default row", async () => {
        const tiers = [{ id: "ga", name: "General admission", price: 1200, soldOut: true }];
        const wrapper = await mountRow({ ...base, tiers });
        expect(wrapper.find(".chip-sold-out").exists()).toBe(true);
    });

    it("keeps the full date and the mono venue in the default row", async () => {
        const wrapper = await mountRow(base);
        expect(wrapper.classes()).not.toContain("event-row--compact");
        expect(wrapper.get(".event-row-when").text()).toContain("PHT");
        expect(wrapper.get(".event-row-venue").classes()).toContain("mono");
    });
});
