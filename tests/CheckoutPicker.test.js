import { mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import CheckoutPicker from "../src/mods/checkout/components/CheckoutPicker.vue";
import { mockEvents } from "../src/mocks/events.js";
import { formatMonthDay, formatPrice } from "../src/lib/format.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

const base = mockEvents.find((e) => e.id === "1");
const event = {
    id: "1",
    startsAt: "2026-04-18T18:00:00+08:00",
    doorsAt: "2026-04-18T15:00:00+08:00",
    tiers: base.tiers,
};

async function mountPicker(modelValue = { vip: 0, ga: 1 }, props = {}) {
    const { pinia, router } = await createTestApp();
    return mount(CheckoutPicker, {
        props: { event, modelValue, ...props },
        global: { plugins: [pinia, router] },
    });
}

const rowOf = (wrapper, name) =>
    wrapper.findAll(".tier").find((r) => r.get(".tier-name").text() === name);

describe("CheckoutPicker", () => {
    it("shows the DATE and TIME rows, each with a CHANGE link back to the event", async () => {
        const wrapper = await mountPicker();
        expect(wrapper.get("[data-test=picker-date]").text()).toContain("Date");
        expect(wrapper.get("[data-test=picker-date]").text()).toContain("Sat, Apr 18, 2026");
        expect(wrapper.get("[data-test=picker-time]").text()).toContain(
            "Gates 15:00 · Show 18:00 PHT",
        );
        const links = wrapper.findAll("a").filter((a) => a.text() === "Change");
        expect(links).toHaveLength(2);
        for (const link of links) expect(link.attributes("href")).toBe("/events/1");
        expect(wrapper.text()).toContain("Tickets /");
    });

    it("writes just the show time when the event has no gates time", async () => {
        const wrapper = await mountPicker({}, { event: { ...event, doorsAt: null } });
        expect(wrapper.get("[data-test=picker-time]").text()).toContain("Show 18:00 PHT");
        expect(wrapper.get("[data-test=picker-time]").text()).not.toContain("Gates");
    });

    it("lists the four tiers in order with their meta lines and prices", async () => {
        const wrapper = await mountPicker();
        const rows = wrapper.findAll(".tier");
        expect(rows.map((r) => r.get(".tier-name").text())).toEqual([
            "VIP standing",
            "General admission",
            "Gold",
            "Skybox",
        ]);
        expect(rows.map((r) => r.get(".tier-meta").text())).toEqual([
            "TIER 1 · 38 LEFT",
            `TIER 2 · SALES END ${formatMonthDay(base.tiers.find((t) => t.id === "ga").salesEndAt)}`,
            "ENDED MAR 02",
            "TOP TIER · LIMITED",
        ]);
        expect(rows[0].text()).toContain(formatPrice(12500));
        expect(rows[1].text()).toContain(formatPrice(2500));
        expect(wrapper.get(".tiers").classes()).toContain("tiers--checkout");
    });

    it("shows a boxed stepper per open tier with the choice carried over", async () => {
        const wrapper = await mountPicker({ vip: 0, ga: 1 });
        expect(wrapper.findAll(".stepper")).toHaveLength(2);
        expect(rowOf(wrapper, "General admission").get(".stepper-value").text()).toBe("1");
        expect(rowOf(wrapper, "VIP standing").get(".stepper-value").text()).toBe("0");
        const css = readFileSync(resolve("src/mods/events/components/QtyStepper.vue"), "utf8");
        expect(css).toMatch(/width:\s*118px/);
        expect(css).toMatch(/height:\s*38px/);
    });

    it("shows Gold as sold out with no stepper, and Skybox as On request with an Enquire link", async () => {
        const wrapper = await mountPicker();
        const gold = rowOf(wrapper, "Gold");
        expect(gold.classes()).toContain("is-disabled");
        expect(gold.get(".chip-sold-out").text()).toBe("Sold out");
        expect(gold.find(".stepper").exists()).toBe(false);
        const sky = rowOf(wrapper, "Skybox");
        expect(sky.text()).toContain("On request");
        const enquire = sky.get("a");
        expect(enquire.text()).toBe("Enquire →");
        expect(enquire.attributes("href")).toBe("/events/1/enquire/skybox");
    });

    it("says max 4 under the list, and stops every plus at 4 tickets", async () => {
        const wrapper = await mountPicker({ vip: 0, ga: 4 });
        expect(wrapper.get("[data-test=picker-note]").text()).toBe(
            "Max 4 tickets per account. VIP holders enter at Gate 1.",
        );
        for (const name of ["VIP standing", "General admission"]) {
            expect(
                rowOf(wrapper, name).get("[aria-label^='More']").attributes("disabled"),
            ).toBeDefined();
        }
    });

    it("lets a minus work and a plus stop when the order is full across tiers", async () => {
        const wrapper = await mountPicker({ vip: 2, ga: 2 });
        const vip = rowOf(wrapper, "VIP standing");
        expect(vip.get("[aria-label^='More']").attributes("disabled")).toBeDefined();
        expect(vip.get("[aria-label^='Fewer']").attributes("disabled")).toBeUndefined();
    });

    it("emits the new quantities when a stepper moves", async () => {
        const wrapper = await mountPicker({ vip: 0, ga: 1 });
        await rowOf(wrapper, "VIP standing").get("[aria-label^='More']").trigger("click");
        expect(wrapper.emitted("update:modelValue")[0][0]).toEqual({ vip: 1, ga: 1 });
    });

    it("sets the footnote in Instrument Sans ash 14px", () => {
        const css = readFileSync(
            resolve("src/mods/checkout/components/CheckoutPicker.vue"),
            "utf8",
        );
        const rule = css.match(/\.picker-note\s*\{[^}]*\}/)[0];
        expect(rule).toContain("var(--ah-ash)");
        expect(rule).toContain("0.875rem");
        expect(rule).toContain("var(--ah-font-sans)");
    });
});
