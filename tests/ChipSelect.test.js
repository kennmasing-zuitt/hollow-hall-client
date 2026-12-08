import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import ChipSelect from "../src/mods/events/components/ChipSelect.vue";

const options = [
    { value: "", label: "Any price" },
    { value: "free", label: "Free" },
];
const mountSelect = (props = {}) =>
    mount(ChipSelect, { props: { id: "p", label: "Price", options, ...props } });
const flat = (text) => text.replace(/\s+/g, " ").trim();

describe("ChipSelect", () => {
    it("shows the label and a caret when nothing is chosen", () => {
        const wrapper = mountSelect();
        expect(flat(wrapper.text())).toContain("Price ▾");
        expect(wrapper.classes()).toContain("chip-filter");
    });

    it("shows LABEL: choice once a value is chosen", () => {
        const wrapper = mountSelect({ modelValue: "free" });
        expect(flat(wrapper.get(".chip-select-text").text())).toBe("Price: Free ▾");
    });

    it("keeps a chosen value that the option list does not have yet", () => {
        const wrapper = mountSelect({ modelValue: "Jazz" });
        expect(flat(wrapper.get(".chip-select-text").text())).toBe("Price: Jazz ▾");
        expect(wrapper.get("select").element.value).toBe("Jazz");
    });

    it("uses a real labelled select and emits the new value", async () => {
        const wrapper = mountSelect();
        const select = wrapper.get("select");
        expect(select.attributes("id")).toBe("p");
        expect(select.attributes("aria-label")).toBe("Price");
        await select.setValue("free");
        expect(wrapper.emitted("update:modelValue")[0]).toEqual(["free"]);
    });

    it("the outline variant shows only the choice", () => {
        const wrapper = mountSelect({ variant: "outline", label: "Sort", modelValue: "free" });
        expect(wrapper.classes()).toContain("chip-select--outline");
        expect(flat(wrapper.get(".chip-select-text").text())).toBe("Free ▾");
    });
});
