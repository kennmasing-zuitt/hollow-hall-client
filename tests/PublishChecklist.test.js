import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import PublishChecklist from "../src/mods/admin-events/components/PublishChecklist.vue";
import { isReady, readyCheck } from "../src/mods/admin-events/lib/adminEvents.js";

const NOW = Date.parse("2026-03-01T00:00:00+08:00"); // the fixtures are dated spring 2026
const mounted = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

const tier = {
    id: "t1",
    name: "General admission",
    type: "ga",
    price: 2500,
    quantity: 100,
    sold: 0,
    salesStartAt: "2026-03-01T10:00:00+08:00",
    salesEndAt: "2026-04-17T12:00:00+08:00",
    benefits: [],
};
const event = (extra = {}) => ({
    title: "SB19",
    startsAt: "2026-04-18T18:00:00+08:00",
    gatesAt: "2026-04-18T15:00:00+08:00",
    venue: "SMDC",
    city: "Parañaque",
    ageLimit: "All ages",
    photoId: "sb19-crimzone",
    tiers: [tier, { ...tier, id: "t2" }, { ...tier, id: "t3" }, { ...tier, id: "t4" }],
    ...extra,
});

function show(items) {
    const wrapper = mount(PublishChecklist, { props: { items } });
    mounted.push(wrapper);
    return wrapper;
}

describe("PublishChecklist", () => {
    it("shows READY CHECK / and the five lines, with the tier count in the label", () => {
        const wrapper = show(readyCheck(event(), { now: NOW }));
        expect(wrapper.get(".form-section-label").text()).toBe("Ready check /");
        expect(wrapper.findAll(".checklist-label").map((i) => i.text())).toEqual([
            "Cover photo and credit",
            "Date, gates and venue",
            "4 tiers, prices all-in",
            "Cancellation policy: paid tickets via organiser",
            "Seat map (optional, not used)",
        ]);
        // The 390 frame says "Cancellation policy" and has no seat map line.
        expect(wrapper.findAll(".checklist-short").map((i) => i.text())).toEqual([
            "Cancellation policy",
        ]);
    });

    it("done lines have a green tick; the seat map line is a neutral dash", () => {
        const wrapper = show(readyCheck(event(), { now: NOW }));
        const items = wrapper.findAll("[data-test=ready-item]");
        for (const item of items.slice(0, 4)) {
            expect(item.classes()).toContain("is-ok");
            expect(item.get("i").classes()).toContain("bi-check2");
        }
        expect(items[4].classes()).toContain("is-neutral");
        expect(items[4].find("i").exists()).toBe(false);
        expect(items[4].get(".checklist-icon").text()).toBe("–");
    });

    it("the neutral line never blocks Publish", () => {
        expect(isReady(readyCheck(event(), { now: NOW }))).toBe(true);
        const items = readyCheck(event({ photoId: "" }), { now: NOW });
        expect(isReady(items)).toBe(false);
        expect(items.find((i) => i.key === "seatmap").ok).toBe(true);
    });

    it("a missing line has a cross, and there are no dividers or extra sentence", () => {
        const wrapper = show(readyCheck(event({ photoId: "" }), { now: NOW }));
        const first = wrapper.get("[data-test=ready-item]");
        expect(first.classes()).toContain("is-missing");
        expect(first.get("i").classes()).toContain("bi-x");
        expect(wrapper.find(".checklist-note, .mono").exists()).toBe(false);
        expect(wrapper.find("[class*=border], hr").exists()).toBe(false);
        expect(wrapper.findAll("p")).toHaveLength(0);
    });
});
