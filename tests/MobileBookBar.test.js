import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import MobileBookBar from "../src/mods/events/components/MobileBookBar.vue";
import source from "../src/mods/events/components/MobileBookBar.vue?raw";
import { formatPrice } from "../src/lib/format.js";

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

    it("keeps the button at x 96-366 at 390 wide (Figma 39-1043)", () => {
        // jsdom does not apply scoped CSS, so check the rules in the source.
        const rule = (selector) =>
            source.match(new RegExp(`${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`))[1];
        const bar = rule(".bookbar");
        const btn = rule(".bookbar-btn");
        const padding = Number(bar.match(/padding:\s*\d+px\s+(\d+)px/)[1]);
        const gap = Number(bar.match(/gap:\s*(\d+)/)[1]);

        expect(btn).toMatch(/flex:\s*0 0 270px/);
        expect(btn).toMatch(/margin-left:\s*auto/);
        expect(btn).toMatch(/height:\s*56px/);
        // Button right edge sits 24px from the right, so it spans x 96-366.
        expect(padding).toBe(24);
        expect(390 - padding - 270).toBe(96);
        // Price column (about 67px) + gap + button must fit in the 342px content width.
        expect(gap + 67 + 270).toBeLessThanOrEqual(390 - 2 * padding);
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
