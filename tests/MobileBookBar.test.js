import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import MobileBookBar from "../src/components/event/MobileBookBar.vue";
import { formatPrice } from "../src/utils/format.js";

describe("MobileBookBar", () => {
    it("shows From and the price", () => {
        const wrapper = mount(MobileBookBar, { props: { amount: 2500 } });
        expect(wrapper.get(".label").text()).toBe("From");
        expect(wrapper.get(".bookbar-amount").text()).toBe(formatPrice(2500));
        expect(wrapper.get("button").text()).toBe("Book tickets");
    });

    it("is hidden when not visible and shown when visible", async () => {
        const wrapper = mount(MobileBookBar, { props: { amount: 2500, visible: false } });
        expect(wrapper.attributes("style")).toContain("display: none");
        expect(wrapper.classes()).not.toContain("visible");
        await wrapper.setProps({ visible: true });
        expect(wrapper.attributes("style") ?? "").not.toContain("display: none");
        expect(wrapper.classes()).toContain("visible");
    });

    it("is for phones only", () => {
        expect(mount(MobileBookBar).classes()).toContain("d-md-none");
    });

    it("emits book on click, but not when disabled", async () => {
        const wrapper = mount(MobileBookBar, { props: { amount: 1 } });
        await wrapper.get("button").trigger("click");
        expect(wrapper.emitted("book")).toHaveLength(1);
        await wrapper.setProps({ disabled: true });
        await wrapper.get("button").trigger("click");
        expect(wrapper.emitted("book")).toHaveLength(1);
    });
});
