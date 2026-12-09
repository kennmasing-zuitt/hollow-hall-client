import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import AdminSegmentToggle from "../src/components/ui/AdminSegmentToggle.vue";

const OPTIONS = [
    { key: "buyers", label: "Buyers" },
    { key: "attendees", label: "Attendees" },
];

describe("AdminSegmentToggle", () => {
    it("shows both buttons, the chosen one active and pressed", () => {
        const wrapper = mount(AdminSegmentToggle, {
            props: { modelValue: "buyers", options: OPTIONS },
        });
        const [buyers, attendees] = wrapper.findAll("button");
        expect(buyers.text()).toBe("Buyers");
        expect(buyers.classes()).toContain("is-active");
        expect(buyers.attributes("aria-pressed")).toBe("true");
        expect(attendees.classes()).not.toContain("is-active");
        expect(attendees.attributes("aria-pressed")).toBe("false");
        expect(wrapper.get("[role=group]").attributes("aria-label")).toBe("View");
    });

    it("reports the other button when it is clicked", async () => {
        const wrapper = mount(AdminSegmentToggle, {
            props: { modelValue: "buyers", options: OPTIONS },
        });
        await wrapper.findAll("button")[1].trigger("click");
        expect(wrapper.emitted("update:modelValue")).toEqual([["attendees"]]);
    });

    it("disables an option that says so and never reports it", async () => {
        const options = [OPTIONS[0], { ...OPTIONS[1], disabled: true }];
        const wrapper = mount(AdminSegmentToggle, { props: { modelValue: "buyers", options } });
        const [buyers, attendees] = wrapper.findAll("button");
        expect(attendees.attributes("disabled")).toBeDefined();
        expect(buyers.attributes("disabled")).toBeUndefined();
        await attendees.trigger("click");
        expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    });
});
