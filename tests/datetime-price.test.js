import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import DateTime from "../src/components/DateTime.vue";
import Price from "../src/components/Price.vue";

describe("DateTime", () => {
    it("renders a mono <time> with the ISO value and PHT text", () => {
        const wrapper = mount(DateTime, { props: { value: "2026-04-18T07:00:00Z" } });
        const time = wrapper.get("time");
        expect(time.classes()).toContain("mono");
        expect(time.attributes("datetime")).toBe("2026-04-18T07:00:00.000Z");
        expect(time.text()).toBe("SAT, APR 18 · 15:00 PHT");
    });
});

describe("Price", () => {
    it("renders a mono price", () => {
        const wrapper = mount(Price, { props: { amount: 12500 } });
        expect(wrapper.classes()).toContain("mono");
        expect(wrapper.text()).toBe("₱12,500");
    });
});
