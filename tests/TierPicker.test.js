import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import TierPicker from "../src/mods/events/components/TierPicker.vue";
import { mockEvents } from "../src/mocks/events.js";
import { formatMonthDay, formatPrice } from "../src/lib/format.js";
import { mountAt, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

const tiers = mockEvents.find((e) => e.id === "1").tiers;
const source = (file) => readFileSync(join(import.meta.dirname, "../src", file), "utf8");

// The picker inside a small parent that holds the quantities, like the panel does.
async function mountPicker(quantities = { vip: 0, ga: 1 }, list = tiers) {
    const Host = {
        components: { TierPicker },
        data: () => ({ tiers: list, quantities }),
        template: "<TierPicker :tiers='tiers' event-id='1' v-model='quantities' />",
    };
    return (await mountAt(Host, "/events/1")).wrapper;
}

const plusOf = (row) => row.get("[aria-label^='More']");
const minusOf = (row) => row.get("[aria-label^='Fewer']");

describe("TierPicker", () => {
    it("shows the four tiers in the administrator's order with price and meta line", async () => {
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
            `TIER 2 · SALES END ${formatMonthDay(tiers.find((t) => t.id === "ga").salesEndAt)}`,
            "ENDED MAR 02",
            "TOP TIER · LIMITED",
        ]);
        expect(rows[0].text()).toContain(formatPrice(12500));
        expect(rows[1].text()).toContain(formatPrice(2500));
        expect(wrapper.text().toLowerCase()).not.toContain("lounge");
    });

    it("does not change the list it is given", async () => {
        const before = tiers.map((t) => t.id);
        await mountPicker();
        expect(tiers.map((t) => t.id)).toEqual(before);
    });

    it("gives each open tier its own stepper and no shared Quantity label", async () => {
        const wrapper = await mountPicker();
        const rows = wrapper.findAll(".tier");
        expect(wrapper.findAll(".stepper")).toHaveLength(2);
        expect(rows[0].find(".stepper").exists()).toBe(true);
        expect(rows[1].find(".stepper").exists()).toBe(true);
        expect(wrapper.text()).not.toContain("Quantity");
        expect(rows[0].get("output").text()).toBe("0");
        expect(rows[1].get("output").text()).toBe("1");
    });

    it("steppers set their own tier and the tiers combine", async () => {
        const wrapper = await mountPicker();
        const rows = () => wrapper.findAll(".tier");
        await plusOf(rows()[0]).trigger("click");
        await plusOf(rows()[1]).trigger("click");
        expect(wrapper.vm.quantities).toEqual({ vip: 1, ga: 2 });
        await minusOf(rows()[0]).trigger("click");
        expect(wrapper.vm.quantities).toEqual({ vip: 0, ga: 2 });
        // A tier can go back to 0.
        expect(minusOf(rows()[0]).attributes("disabled")).toBeDefined();
    });

    it("stops at 6 tickets across all tiers", async () => {
        const wrapper = await mountPicker({ vip: 4, ga: 2 });
        const rows = wrapper.findAll(".tier");
        expect(plusOf(rows[0]).attributes("disabled")).toBeDefined();
        expect(plusOf(rows[1]).attributes("disabled")).toBeDefined();
        expect(minusOf(rows[1]).attributes("disabled")).toBeUndefined();
    });

    it("has no radio inputs and no selected highlight", async () => {
        const wrapper = await mountPicker();
        expect(wrapper.find("input[type=radio]").exists()).toBe(false);
        expect(wrapper.find("[role=radiogroup]").exists()).toBe(false);
        expect(wrapper.find(".is-selected").exists()).toBe(false);
        const css = source("mods/events/components/TierPicker.vue");
        expect(css).not.toMatch(/is-selected/);
        expect(css).not.toMatch(/--ah-haze/);
        expect(css).not.toMatch(/inset \d/);
    });

    it("keeps a sold-out tier visible: dim, price, chip and no stepper", async () => {
        const wrapper = await mountPicker();
        const gold = wrapper.findAll(".tier")[2];
        expect(gold.find(".chip-sold-out").text()).toBe("Sold out");
        expect(gold.text()).toContain("ENDED MAR 02");
        expect(gold.text()).toContain(formatPrice(7800));
        expect(gold.classes()).toContain("is-disabled");
        expect(gold.find(".stepper").exists()).toBe(false);
        expect(gold.find("button").exists()).toBe(false);
    });

    it("shows an on-request tier as white mono text with a signal Enquire link", async () => {
        const wrapper = await mountPicker();
        const sky = wrapper.get(".tier--request");
        expect(sky.get(".tier-price").text()).toBe("On request");
        expect(sky.get(".tier-price").classes()).toContain("mono");
        expect(sky.find(".stepper").exists()).toBe(false);
        expect(sky.find("button").exists()).toBe(false);
        const link = sky.get("a");
        expect(link.text()).toBe("Enquire →");
        expect(link.attributes("href")).toBe("/events/1/enquire/skybox");
        expect(sky.text()).not.toMatch(/₱/);
    });

    it("VIP meta is plain ash: no brass label, no red low-stock text", async () => {
        const wrapper = await mountPicker();
        const vip = wrapper.findAll(".tier")[0];
        expect(wrapper.find(".vip-label").exists()).toBe(false);
        expect(vip.get(".tier-meta").classes()).toEqual(["tier-meta", "mono"]);
        expect(vip.find(".tier-note--low").exists()).toBe(false);
        const css = source("mods/events/components/TierPicker.vue");
        const meta = css.match(/\.tier-meta \{[^}]*\}/)[0];
        expect(meta).toContain("var(--ah-ash)");
        expect(meta).not.toMatch(/brass|signal/);
    });

    it("disables the stepper of a tier before its sales start and shows the date", async () => {
        const bini = mockEvents.find((e) => e.id === "2").tiers;
        const wrapper = await mountPicker({ ga: 1, vip: 0 }, bini);
        const vip = wrapper.findAll(".tier").find((r) => r.text().includes("VIP"));
        expect(vip.text()).toContain("SALES OPEN");
        expect(vip.classes()).toContain("is-disabled");
        expect(vip.get("[aria-label^='More']").attributes("disabled")).toBeDefined();
    });

    it("disables the stepper of a tier after its sales end and shows the end date", async () => {
        const ben = mockEvents.find((e) => e.id === "3").tiers;
        const wrapper = await mountPicker({}, ben);
        const early = wrapper.findAll(".tier").find((r) => r.text().includes("Early bird"));
        expect(early.text()).toContain("ENDED");
        expect(early.get("[aria-label^='More']").attributes("disabled")).toBeDefined();
    });

    it("lays rows out on a grid with words that never break mid-word", () => {
        const css = source("mods/events/components/TierPicker.vue");
        expect(css).toMatch(/overflow-wrap: normal/);
        expect(css).not.toMatch(/overflow-wrap: anywhere/);
        expect(css).toMatch(/min-width: 0/);
        expect(css).toMatch(/grid-template-columns: minmax\(0, 1fr\) auto 118px/);
        expect(css).toMatch(/"price action"/);
    });

    it("shows a message when the event has no tiers", async () => {
        const wrapper = await mountPicker({}, []);
        expect(wrapper.text()).toContain("No tickets on sale yet.");
        expect(wrapper.find(".tier").exists()).toBe(false);
    });

    it("stops at a smaller order cap when asked, and keeps the event-page look without it", async () => {
        const Host = {
            components: { TierPicker },
            data: () => ({ tiers, quantities: { vip: 0, ga: 4 } }),
            template:
                "<TierPicker :tiers='tiers' event-id='1' v-model='quantities' :cap='4' variant='checkout' />",
        };
        const capped = (await mountAt(Host, "/events/1")).wrapper;
        expect(capped.get(".tiers").classes()).toContain("tiers--checkout");
        expect(
            capped
                .findAll("[aria-label^='More']")
                .every((b) => b.attributes("disabled") !== undefined),
        ).toBe(true);

        const plain = await mountPicker({ vip: 0, ga: 4 });
        expect(plain.get(".tiers").classes()).not.toContain("tiers--checkout");
        expect(
            plain
                .findAll("[aria-label^='More']")
                .some((b) => b.attributes("disabled") === undefined),
        ).toBe(true);
    });

    it("shows a price only for a tier that has one, and never says Free", async () => {
        const list = [
            { id: "ga", name: "General admission", price: 1200, inclusions: [] },
            { id: "open", name: "No price yet", price: null, inclusions: [] },
        ];
        const wrapper = await mountPicker({ ga: 1, open: 0 }, list);
        const [priced, unpriced] = wrapper.findAll(".tier");
        expect(priced.text()).toContain(formatPrice(1200));
        expect(unpriced.get(".tier-price").text()).toBe("");
        expect(wrapper.text()).not.toContain("Free");
    });
});
