import { readFileSync } from "node:fs";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { mockEvents } from "../src/mocks/events.js";
import { getPhoto } from "../src/mocks/photos.js";
import VipCompare from "../src/components/vip/VipCompare.vue";
import { formatPrice } from "../src/utils/format.js";
import { vipTiers } from "../src/utils/vip.js";
import { createTestApp } from "./helpers.js";

const toasts = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("../src/notify.js", () => ({ notify: () => toasts }));

const event1 = {
    ...mockEvents.find((e) => e.id === "1"),
};
// The mock adapter adds the Skybox photo when it serves the event; do the same here.
event1.tiers = event1.tiers.map((t) => (t.photoId ? { ...t, photo: getPhoto(t.photoId) } : t));
const vip = vipTiers(event1)[0];

async function mountCompare(event = event1, tier = vip) {
    const { pinia, router } = await createTestApp();
    router.push("/events/1/vip");
    await router.isReady();
    const wrapper = mount(VipCompare, {
        props: { event, tier },
        global: { plugins: [pinia, router] },
    });
    await flushPromises();
    return wrapper;
}

describe("VipCompare rows", () => {
    it("has three rows in order: GA, VIP standing, Gold", async () => {
        const wrapper = await mountCompare();
        const rows = wrapper.findAll(".vip-row");
        expect(rows.map((r) => r.get(".vip-row-name").text())).toEqual([
            "General admission",
            "VIP standing",
            "Gold",
        ]);
        expect(wrapper.find("[data-kind=request]").exists()).toBe(false);
    });

    it("shows the summaries, prices and meta from Figma", async () => {
        const wrapper = await mountCompare();
        const rows = wrapper.findAll(".vip-row");
        const summaries = rows.map((r) => r.get(".vip-row-summary").text());
        expect(summaries).toEqual([
            "Festival grounds · All stages · Food village",
            "Front pit · Gate 1 · VIP bar and restrooms · Soundcheck · Merch pack",
            "Raised section · Own bars",
        ]);
        expect(rows.map((r) => r.get(".vip-row-amount").text())).toEqual(
            [2500, 12500, 7800].map(formatPrice),
        );
        expect(rows.map((r) => r.get(".vip-row-meta").text())).toEqual([
            "TIER 2",
            "TIER 1 · 38 LEFT",
            "SOLD OUT",
        ]);
    });

    it("marks the selected VIP row and says Selected above only there", async () => {
        const wrapper = await mountCompare();
        const rows = wrapper.findAll(".vip-row");
        expect(rows[1].classes()).toContain("is-selected");
        expect(rows[0].classes()).not.toContain("is-selected");
        expect(rows[2].classes()).not.toContain("is-selected");
        const selected = wrapper.findAll(".vip-row-selected");
        expect(selected).toHaveLength(1);
        expect(rows[1].get(".vip-row-selected").text()).toBe("Selected above");
        expect(rows[1].find(".text-link").exists()).toBe(false);
    });

    it("the selected row is a brass line on the left and at the bottom, no top or right edge", () => {
        const source = readFileSync("src/components/vip/VipCompare.vue", "utf8");
        const rule = source.match(/\.vip-row\.is-selected \{([^}]*)\}/)[1];
        expect(rule).toContain("border-top: 0");
        expect(rule).toContain("border-right: 0");
        expect(rule).toContain("border-left: 2px solid");
        // The bottom stays the 1px row border; the brass colour comes from .vip-line on all sides.
        expect(rule).not.toContain("border-bottom");
        expect(rule).not.toContain("margin-top");
        const css = readFileSync("src/styles/amplified-hollow.css", "utf8");
        expect(css).toMatch(/\.vip-line \{\s*border-color: var\(--ah-brass\) !important;/);
    });

    it("dims the sold-out row only", async () => {
        const wrapper = await mountCompare();
        const rows = wrapper.findAll(".vip-row");
        expect(rows.map((r) => r.classes().includes("is-dim"))).toEqual([false, false, true]);
    });

    it("Choose GA is a text link to the event page", async () => {
        const wrapper = await mountCompare();
        const link = wrapper.get(".vip-row[data-kind=ga] a.text-link");
        expect(link.text()).toBe("Choose GA");
        expect(link.attributes("href")).toBe("/events/1");
        expect(link.find(".text-link__arrow").exists()).toBe(true);
    });

    it("Join waitlist on Gold shows a demo toast and saves nothing", async () => {
        const wrapper = await mountCompare();
        const button = wrapper.get(".vip-row:nth-child(3) button.text-link");
        expect(button.text()).toBe("Join waitlist");
        await button.trigger("click");
        expect(toasts.open).toHaveBeenCalledTimes(1);
        expect(toasts.open.mock.calls[0][0].message).toBe("You are on the waitlist (demo)");
    });

    it("has no ghost link inside the comparison", async () => {
        const wrapper = await mountCompare();
        expect(wrapper.find(".ghost").exists()).toBe(false);
    });
});

describe("VipCompare Skybox block", () => {
    it("shows the label, title, body and an outlined Enquire link", async () => {
        const wrapper = await mountCompare();
        const box = wrapper.get("[data-test=vip-skybox]");
        expect(box.get(".vip-skybox-label").text()).toBe("SKYBOX · 2 OF 6 LEFT /");
        expect(box.get("h3").text()).toBe("A room above it all, for up to 8");
        expect(box.get(".vip-skybox-copy").text()).toBe(
            "Private box with a host, your own bar and restroom, and parking for two cars. 18 and up. Priced on request.",
        );
        const enquire = box.get("a.btn-outline");
        expect(enquire.text()).toBe("Enquire");
        expect(enquire.attributes("href")).toBe("/events/1/enquire/skybox");
        expect(box.find("img").exists()).toBe(true);
    });

    it("is left out for an event with no tier on request", async () => {
        const plain = { ...event1, tiers: event1.tiers.filter((t) => !t.onRequest) };
        const wrapper = await mountCompare(plain);
        expect(wrapper.find("[data-test=vip-skybox]").exists()).toBe(false);
    });
});

describe("VipCompare wristband lists", () => {
    it("lists the included and not included items with markers", async () => {
        const wrapper = await mountCompare();
        const included = wrapper.findAll("[data-test=vip-included]");
        expect(included.map((li) => li.text())).toEqual(vip.benefits);
        expect(included.every((li) => li.find(".vip-mark--plus").exists())).toBe(true);
        const out = wrapper.findAll("[data-test=vip-not-included]");
        expect(out.map((li) => li.text())).toEqual(event1.vipNotIncluded);
        expect(out.every((li) => li.find(".vip-mark").exists())).toBe(true);
        expect(out.some((li) => li.find(".vip-mark--plus").exists())).toBe(false);
        expect(wrapper.text()).toContain("In the VIP wristband /");
        expect(wrapper.text()).toContain("Not included /");
    });
});
