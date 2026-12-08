import { mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import CheckoutSteps from "../src/mods/checkout/components/CheckoutSteps.vue";
import CheckoutStrip from "../src/mods/checkout/components/CheckoutStrip.vue";

const event = {
    title: "WAKAS AT SIMULA",
    acts: ["SB19", "Gloc-9"],
    startsAt: "2026-04-18T18:00:00+08:00",
    venue: "SMDC Festival Grounds, Parañaque",
};
const expiresAt = new Date(Date.now() + 20 * 60000).toISOString();
const source = (file) => readFileSync(resolve("src/mods/checkout/components", file), "utf8");

describe("CheckoutStrip", () => {
    const wrapper = mount(CheckoutStrip, { props: { event, expiresAt } });

    it("names the event on line 1: first act, then the show", () => {
        expect(wrapper.get("[data-test=strip-label]").text()).toBe("SB19 · WAKAS AT SIMULA");
    });

    it("writes line 2 in mixed case: date with year, time, venue name only", () => {
        expect(wrapper.get("[data-test=strip-when]").text()).toBe(
            "Sat, Apr 18, 2026 · 18:00 PHT · SMDC Festival Grounds",
        );
        const css = source("CheckoutStrip.vue");
        const rule = css.match(/\.strip-when\s*\{[^}]*\}/)[0];
        expect(rule).not.toMatch(/text-transform/);
    });

    it("has the three steps and the timer", () => {
        expect(wrapper.findAll(".checkout-step")).toHaveLength(3);
        expect(wrapper.get("[data-test=hold-time]").text()).toBe("20:00");
        expect(wrapper.text()).toContain("Tickets held for");
    });

    it("is 118px tall with a hairline across the window, and stacks on a phone", () => {
        const css = source("CheckoutStrip.vue");
        expect(css).toMatch(/min-height:\s*117px/);
        expect(css).toMatch(/margin-inline:\s*calc\(50% - 50vw\)/);
        expect(css).toMatch(/border-bottom:\s*1px solid var\(--ah-rule\)/);
        expect(css).toMatch(/max-width: 767\.98px[\s\S]*flex-direction:\s*column/);
    });

    it("leaves out the act when there is none", () => {
        const plain = mount(CheckoutStrip, { props: { event: { ...event, acts: [] }, expiresAt } });
        expect(plain.get("[data-test=strip-label]").text()).toBe("WAKAS AT SIMULA");
    });
});

describe("CheckoutSteps", () => {
    const classesOf = (current) =>
        mount(CheckoutSteps, { props: { current } })
            .findAll(".checkout-step")
            .map((li) => li.classes());

    it("marks the step you are on, and the steps before it as done", () => {
        const [one, two, three] = classesOf(2);
        expect(one).toContain("is-done");
        expect(one).not.toContain("is-active");
        expect(two).toContain("is-active");
        expect(two).not.toContain("is-done");
        expect(three).not.toContain("is-active");
        expect(three).not.toContain("is-done");
    });

    it("has no done step on step 01", () => {
        const [one, two, three] = classesOf(1);
        expect(one).toContain("is-active");
        expect(two).not.toContain("is-done");
        expect(three).not.toContain("is-done");
    });

    it("lists 01 Tickets, 02 Payment and 03 Done, current one flagged for screen readers", () => {
        const wrapper = mount(CheckoutSteps, { props: { current: 2 } });
        const items = wrapper.findAll(".checkout-step");
        expect(items.map((li) => li.text())).toEqual(["01 Tickets", "02 Payment", "03 Done"]);
        expect(items[1].attributes("aria-current")).toBe("step");
        expect(items[0].attributes("aria-current")).toBeUndefined();
    });

    it("draws 72px ticks for the current step and 32px for the others", () => {
        const css = source("CheckoutSteps.vue");
        expect(css).toMatch(/\.is-active \.checkout-tick\s*\{[^}]*width:\s*72px/);
        expect(css).toMatch(/\.checkout-tick\s*\{[^}]*width:\s*32px/);
    });
});
