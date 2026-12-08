import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import QtyStepper from "../src/mods/events/components/QtyStepper.vue";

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

describe("QtyStepper with min 0 and size sm", () => {
    it("can go down to 0 and stops there", async () => {
        const wrapper = mount(QtyStepper, { props: { modelValue: 1, min: 0 } });
        const [minus] = buttons(wrapper);
        expect(minus.attributes("disabled")).toBeUndefined();
        await minus.trigger("click");
        expect(wrapper.emitted("update:modelValue")).toEqual([[0]]);
        const zero = mount(QtyStepper, { props: { modelValue: 0, min: 0 } });
        expect(zero.get("output").text()).toBe("0");
        expect(buttons(zero)[0].attributes("disabled")).toBeDefined();
    });

    it("a max of 0 disables both buttons", () => {
        const wrapper = mount(QtyStepper, { props: { modelValue: 0, min: 0, max: 0 } });
        expect(buttons(wrapper).every((b) => b.attributes("disabled") !== undefined)).toBe(true);
    });

    it("size sm adds the small class, the default does not", () => {
        expect(mount(QtyStepper, { props: { modelValue: 1, size: "sm" } }).classes()).toContain(
            "stepper--sm",
        );
        expect(mount(QtyStepper, { props: { modelValue: 1 } }).classes()).not.toContain(
            "stepper--sm",
        );
    });
});

describe("QtyStepper size vip", () => {
    it("adds the vip class and leaves the other sizes alone", () => {
        const vip = mount(QtyStepper, { props: { modelValue: 1, size: "vip" } });
        expect(vip.classes()).toContain("stepper--vip");
        expect(vip.classes()).not.toContain("stepper--sm");
        expect(mount(QtyStepper, { props: { modelValue: 1 } }).classes()).not.toContain(
            "stepper--vip",
        );
    });
});
