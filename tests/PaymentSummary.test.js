import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import PaymentSummary from "../src/mods/payments/components/PaymentSummary.vue";
import source from "../src/mods/payments/components/PaymentSummary.vue?raw";

const lines = [
    { label: "1 × General admission", amount: 2500 },
    { label: "Delivery · e-ticket", amount: 0 },
];

const make = () =>
    mount(PaymentSummary, {
        props: { lines, total: 2500, providerLabel: "PH payment provider" },
        slots: { default: '<button class="btn btn-primary">Pay</button>' },
    });

describe("PaymentSummary", () => {
    it("shows the secure line as a mono line, without a test-mode note", () => {
        const wrapper = make();
        const secure = wrapper.get("[data-test=pay-secure]");
        expect(secure.text()).toBe("Secure checkout · PH payment provider");
        expect(secure.classes()).toContain("mono");
        expect(wrapper.find("[data-test=test-mode]").exists()).toBe(false);
    });

    it("puts the button slot inside the panel", () => {
        const wrapper = make();
        expect(wrapper.get("[data-test=summary-panel] button.btn-primary").text()).toBe("Pay");
    });

    it("has no pinned bar at any width", () => {
        expect(source).not.toContain("position: fixed");
        expect(source).not.toContain("z-index");
    });
});
