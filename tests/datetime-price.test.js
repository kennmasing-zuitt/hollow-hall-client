import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import DateTime from "../src/components/ui/DateTime.vue";
import Price from "../src/components/ui/Price.vue";
import { formatSubBarDate } from "../src/lib/format.js";

describe("DateTime", () => {
    it("renders a mono <time> with the ISO value and PHT text", () => {
        const wrapper = mount(DateTime, { props: { value: "2026-04-18T07:00:00Z" } });
        const time = wrapper.get("time");
        expect(time.classes()).toContain("mono");
        expect(time.attributes("datetime")).toBe("2026-04-18T07:00:00.000Z");
        expect(time.text()).toBe("SAT, APR 18 · 15:00 PHT");
    });

    it("says TODAY and TOMORROW with the relative prop, and keeps the ISO value", () => {
        const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
        const wrapper = mount(DateTime, {
            props: { value: `${today}T21:00:00+08:00`, relative: true },
        });
        expect(wrapper.get("time").text()).toBe("TODAY · 21:00 PHT");
        expect(wrapper.get("time").attributes("datetime")).toBe(`${today}T13:00:00.000Z`);
        const later = mount(DateTime, { props: { value: "2026-04-18T07:00:00Z", relative: true } });
        expect(later.get("time").text()).toBe("SAT, APR 18 · 15:00 PHT");
    });

    it("renders nothing for no date, an empty value or a bad date (never 1 Jan 1970)", () => {
        for (const value of [null, undefined, "", "not a date"]) {
            const wrapper = mount(DateTime, { props: { value } });
            expect(wrapper.find("time").exists()).toBe(false);
            expect(wrapper.text()).toBe("");
        }
        expect(mount(DateTime).find("time").exists()).toBe(false);
    });
});

describe("Price", () => {
    it("renders a mono price", () => {
        const wrapper = mount(Price, { props: { amount: 12500 } });
        expect(wrapper.classes()).toContain("mono");
        expect(wrapper.text()).toBe("₱12,500");
    });
});

describe("formatSubBarDate", () => {
    it("writes the sub-bar date with dots, in Manila time", () => {
        expect(formatSubBarDate("2026-04-18T18:00:00+08:00")).toBe("SAT. APR. 18");
        expect(formatSubBarDate("2026-04-18T23:30:00+08:00")).toBe("SAT. APR. 18");
        expect(formatSubBarDate("nope")).toBe("");
    });
});
