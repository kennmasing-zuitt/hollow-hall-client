import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import QtyStepper from "../src/components/event/QtyStepper.vue";

const buttons = (wrapper) => wrapper.findAll("button");

describe("QtyStepper", () => {
    it("shows the value in a live region", () => {
        const wrapper = mount(QtyStepper, { props: { modelValue: 2 } });
        const out = wrapper.get("output");
        expect(out.text()).toBe("2");
        expect(out.attributes("aria-live")).toBe("polite");
    });

    it("cannot go below 1", async () => {
        const wrapper = mount(QtyStepper, { props: { modelValue: 1 } });
        const [minus, plus] = buttons(wrapper);
        expect(minus.attributes("disabled")).toBeDefined();
        expect(plus.attributes("disabled")).toBeUndefined();
        await minus.trigger("click");
        expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    });

    it("cannot go above 6", async () => {
        const wrapper = mount(QtyStepper, { props: { modelValue: 6 } });
        const [minus, plus] = buttons(wrapper);
        expect(plus.attributes("disabled")).toBeDefined();
        expect(minus.attributes("disabled")).toBeUndefined();
        await plus.trigger("click");
        expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    });

    it("steps by one", async () => {
        const wrapper = mount(QtyStepper, { props: { modelValue: 3 } });
        const [minus, plus] = buttons(wrapper);
        await plus.trigger("click");
        await minus.trigger("click");
        expect(wrapper.emitted("update:modelValue")).toEqual([[4], [2]]);
    });

    it("stops at a lower max", () => {
        const wrapper = mount(QtyStepper, { props: { modelValue: 3, max: 3 } });
        expect(buttons(wrapper)[1].attributes("disabled")).toBeDefined();
    });

    it("goes up to a higher ceiling", async () => {
        const wrapper = mount(QtyStepper, {
            props: { modelValue: 7, max: 8, ceiling: 8, label: "Party size", noun: "guests" },
        });
        const [minus, plus] = buttons(wrapper);
        expect(plus.attributes("disabled")).toBeUndefined();
        await plus.trigger("click");
        expect(wrapper.emitted("update:modelValue")).toEqual([[8]]);
        expect(wrapper.get("[role=group]").attributes("aria-label")).toBe("Party size");
        expect(plus.attributes("aria-label")).toBe("More guests");
        expect(minus.attributes("aria-label")).toBe("Fewer guests");
    });

    it("still stops at 6 when only max is raised", () => {
        const wrapper = mount(QtyStepper, { props: { modelValue: 6, max: 20 } });
        expect(buttons(wrapper)[1].attributes("disabled")).toBeDefined();
    });
});
