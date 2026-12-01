import { beforeEach, describe, expect, it } from "vitest";
import TierPicker from "../src/components/event/TierPicker.vue";
import { mockEvents } from "../src/mocks/events.js";
import { formatPrice } from "../src/utils/format.js";
import { mountAt, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

const tiers = mockEvents.find((e) => e.id === "1").tiers;

// The picker inside a small parent that holds the chosen tier, like the page does.
async function mountPicker(id = "ga") {
    const Host = {
        components: { TierPicker },
        data: () => ({ tiers, id }),
        template: "<TierPicker :tiers='tiers' v-model='id' />",
    };
    return (await mountAt(Host, "/events/1")).wrapper;
}

describe("TierPicker", () => {
    it("shows one row per tier with name, price and availability", async () => {
        const wrapper = await mountPicker();
        const rows = wrapper.findAll(".tier");
        expect(rows).toHaveLength(tiers.length);
        const ga = rows[0].text();
        expect(ga).toContain("General admission");
        expect(ga).toContain(formatPrice(2500));
        expect(ga).toContain("240 left");
        expect(rows[1].text()).toContain(formatPrice(6500));
        expect(rows[1].text()).toContain("12 left");
    });

    it("marks a sold-out tier with the sold-out chip and disables it", async () => {
        const wrapper = await mountPicker();
        const gold = wrapper.findAll(".tier")[2];
        expect(gold.find(".chip-sold-out").text()).toBe("Sold out");
        expect(gold.get("input").attributes("disabled")).toBeDefined();
    });

    it("shows an on-request tier as a text link, not a button or radio", async () => {
        const wrapper = await mountPicker();
        const sky = wrapper.get(".tier--request");
        expect(sky.text()).toContain("On request");
        expect(sky.find("input").exists()).toBe(false);
        expect(sky.find("button").exists()).toBe(false);
        expect(sky.get("a").text()).toBe("Enquire");
        expect(sky.get("a").attributes("href")).toContain("enquire=skybox");
    });

    it("is a radio group: picking a second tier replaces the first", async () => {
        const wrapper = await mountPicker();
        const radios = wrapper.findAll("input[type=radio]");
        expect(wrapper.find("[role=radiogroup]").exists()).toBe(true);
        expect(radios[0].element.checked).toBe(true);
        await radios[1].setValue(true);
        expect(wrapper.vm.id).toBe("vip");
        expect(wrapper.findAll("input[type=radio]").filter((r) => r.element.checked)).toHaveLength(
            1,
        );
        expect(wrapper.findAll(".tier")[0].classes()).not.toContain("is-selected");
        expect(wrapper.findAll(".tier")[1].classes()).toContain("is-selected");
    });
});
