import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import CheckField from "../src/components/form/CheckField.vue";

describe("CheckField", () => {
    it("renders a real checkbox, the 20px box and the label", () => {
        const wrapper = mount(CheckField, {
            props: { modelValue: false, label: "Send me news", name: "news" },
        });
        const input = wrapper.get("input[type=checkbox]");
        expect(input.attributes("name")).toBe("news");
        expect(wrapper.find(".check__box").exists()).toBe(true);
        expect(wrapper.get(".check__label").text()).toBe("Send me news");
    });

    it("reflects modelValue and emits update:modelValue when toggled", async () => {
        const wrapper = mount(CheckField, { props: { modelValue: true, label: "News" } });
        const input = wrapper.get("input[type=checkbox]");
        expect(input.element.checked).toBe(true);
        await input.setValue(false);
        expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);
    });
});
