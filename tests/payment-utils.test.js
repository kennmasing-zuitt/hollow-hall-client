import { describe, expect, it } from "vitest";
import {
    failureReasonText,
    METHOD_LABELS,
    PAYMENT_POLL_MS,
    PAYMENT_UNKNOWN_MS,
    payButtonText,
    usableMethods,
} from "../src/mods/payments/lib/payment.js";

describe("payment helpers", () => {
    it("labels the three ways to pay", () => {
        expect(METHOD_LABELS).toEqual({
            gcash: "GCash",
            maya: "Maya",
            card: "Credit or debit card",
        });
    });

    it("writes the pay button text", () => {
        expect(payButtonText("gcash", 2500)).toBe("Pay ₱2,500 with GCash");
        expect(payButtonText("maya", 2500)).toBe("Pay ₱2,500 with Maya");
        expect(payButtonText("card", 2500)).toBe("Pay ₱2,500 by card");
    });

    it("says Try again after a failure", () => {
        expect(payButtonText("gcash", 2500, { retry: true })).toBe("Try GCash again");
        expect(payButtonText("card", 2500, { retry: true })).toBe("Try card again");
    });

    it("turns a failure code into words", () => {
        expect(failureReasonText("card_declined")).toBe("Card declined by your bank");
        expect(failureReasonText("cancelled_in_app")).toBe("Cancelled in app");
        expect(failureReasonText("insufficient_funds")).toBe("Insufficient funds");
        expect(failureReasonText("something_new")).toBe("The payment did not go through");
    });

    it("asks the server every 2 seconds", () => {
        expect(PAYMENT_POLL_MS).toBe(2000);
    });
});

describe("usable methods (EBS-93)", () => {
    it("keeps the order GCash, Maya, card and only what the server lists", () => {
        expect(usableMethods(["card", "gcash"])).toEqual(["gcash", "card"]);
        expect(usableMethods([])).toEqual([]);
        expect(usableMethods(["card"])).toEqual(["card"]);
    });

    it("drops card when this build has no card form for the provider", () => {
        expect(usableMethods(["gcash", "card"], false)).toEqual(["gcash"]);
    });

    it("ignores a method it does not know", () => {
        expect(usableMethods(["paypal", "gcash"])).toEqual(["gcash"]);
    });

    it("maps the server's cancelled code and keeps the generic reason for others", () => {
        expect(failureReasonText("cancelled")).toBe("Cancelled in app");
        expect(failureReasonText("payment_failed")).toBe("The payment did not go through");
        expect(failureReasonText("amount_mismatch")).toBe("The payment did not go through");
    });

    it("waits 90 seconds before a payment is unknown", () => {
        expect(PAYMENT_UNKNOWN_MS).toBe(90000);
    });
});
