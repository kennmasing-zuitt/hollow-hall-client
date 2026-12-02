import { beforeEach, describe, expect, it } from "vitest";
import TierPicker from "../src/components/event/TierPicker.vue";
import { mockEvents } from "../src/mocks/events.js";
import { formatPrice } from "../src/utils/format.js";
import { mountAt, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

const tiers = mockEvents.find((e) => e.id === "1").tiers;

// The picker inside a small parent that holds the chosen tier, like the page does.
async function mountPicker(id = "ga", list = tiers) {
    const Host = {
        components: { TierPicker },
        data: () => ({ tiers: list, id }),
        template: "<TierPicker :tiers='tiers' event-id='1' v-model='id' />",
    };
    return (await mountAt(Host, "/events/1")).wrapper;
}

describe("TierPicker", () => {
    it("shows tiers in the administrator's order with type, price and availability", async () => {
        const wrapper = await mountPicker();
        const rows = wrapper.findAll(".tier");
        expect(rows).toHaveLength(tiers.length);
        expect(rows.map((r) => r.get(".tier-name").text())).toEqual([
            "VIP standing",
            "General admission",
            "Gold",
            "VIP lounge",
            "Skybox",
        ]);
        const vip = rows[0].text();
        expect(vip).toContain("Tier 1");
        expect(vip).toContain("VIP");
        expect(vip).toContain(formatPrice(6500));
        expect(vip).toContain("12 left");
        const ga = rows[1].text();
        expect(ga).toContain("Tier 2");
        expect(ga).toContain("General admission");
        expect(ga).toContain(formatPrice(2500));
        expect(ga).toContain("240 left");
    });

    it("does not change the list it is given", async () => {
        const before = tiers.map((t) => t.id);
        await mountPicker();
        expect(tiers.map((t) => t.id)).toEqual(before);
    });

    it("marks the VIP word brass and the general admission word not", async () => {
        const wrapper = await mountPicker();
        const rows = wrapper.findAll(".tier");
        expect(rows[0].find(".tier-note .vip-label").text()).toBe("VIP");
        expect(rows[1].find(".vip-label").exists()).toBe(false);
    });

    it("keeps a sold-out tier visible with the chip, its price and a disabled input", async () => {
        const wrapper = await mountPicker();
        const gold = wrapper.findAll(".tier")[2];
        expect(gold.find(".chip-sold-out").text()).toBe("Sold out");
        expect(gold.text()).toContain(formatPrice(4200));
        expect(gold.get("input").attributes("disabled")).toBeDefined();
        expect(gold.attributes("aria-disabled")).toBe("true");
        await gold.get("input").trigger("change");
        expect(wrapper.vm.id).toBe("ga");
    });

    it("shows an on-request tier as a text link, not a button or radio", async () => {
        const wrapper = await mountPicker();
        const sky = wrapper.get(".tier--request");
        expect(sky.text()).toContain("On request");
        expect(sky.find("input").exists()).toBe(false);
        expect(sky.find("button").exists()).toBe(false);
        expect(sky.get("a").text()).toBe("Enquire");
        expect(sky.get("a").attributes("href")).toBe("/events/1/enquire/skybox");
        expect(sky.text()).not.toMatch(/₱/);
    });

    it("disables a tier before its sales start and shows the date", async () => {
        const bini = mockEvents.find((e) => e.id === "2").tiers;
        const wrapper = await mountPicker("ga", bini);
        const vip = wrapper.findAll(".tier").find((r) => r.text().includes("VIP"));
        expect(vip.text()).toContain("Sales open");
        expect(vip.get("input").attributes("disabled")).toBeDefined();
        expect(vip.attributes("aria-disabled")).toBe("true");
        await vip.get("input").trigger("change");
        expect(wrapper.vm.id).toBe("ga");
    });

    it("disables a tier after its sales end and shows the end date", async () => {
        const ben = mockEvents.find((e) => e.id === "3").tiers;
        const wrapper = await mountPicker("ga", ben);
        const early = wrapper.findAll(".tier").find((r) => r.text().includes("Early bird"));
        expect(early.text()).toContain("Sales ended");
        expect(early.get("input").attributes("disabled")).toBeDefined();
    });

    it("is a radio group: picking a second tier replaces the first", async () => {
        const wrapper = await mountPicker();
        const radios = wrapper.findAll("input[type=radio]");
        expect(wrapper.find("[role=radiogroup]").exists()).toBe(true);
        expect(radios[1].element.checked).toBe(true); // "ga" is second in the admin order
        await radios[0].setValue(true);
        expect(wrapper.vm.id).toBe("vip");
        expect(wrapper.findAll("input[type=radio]").filter((r) => r.element.checked)).toHaveLength(
            1,
        );
        expect(wrapper.findAll(".tier")[0].classes()).toContain("is-selected");
        expect(wrapper.findAll(".tier")[1].classes()).not.toContain("is-selected");
    });

    it("shows a message when the event has no tiers", async () => {
        const wrapper = await mountPicker("", []);
        expect(wrapper.text()).toContain("No tickets on sale yet.");
        expect(wrapper.find(".tier").exists()).toBe(false);
    });
});
