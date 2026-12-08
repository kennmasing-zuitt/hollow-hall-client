import { describe, expect, it } from "vitest";
import {
    STATUS_FILTERS,
    canRetry,
    parseRefundsQuery,
    reasonLabel,
    refundFilterLabel,
    toRefundsQuery,
} from "../src/mods/admin-refunds/lib/adminRefunds.js";

describe("reasonLabel", () => {
    it("names each reason", () => {
        expect(["buyer_cancel", "event_cancelled", "late_payment"].map(reasonLabel)).toEqual([
            "Buyer cancel",
            "Event cancelled",
            "Late payment",
        ]);
        expect(reasonLabel("nope")).toBe("");
        expect(reasonLabel(undefined)).toBe("");
    });
});

describe("status filters", () => {
    it("are All, Pending, Refunded and Failed", () => {
        expect(STATUS_FILTERS.map((item) => item.label)).toEqual([
            "All",
            "Pending",
            "Refunded",
            "Failed",
        ]);
        expect(refundFilterLabel("failed")).toBe("Failed");
        expect(refundFilterLabel("")).toBe("");
    });
});

describe("canRetry", () => {
    it("is true only for a failed refund", () => {
        expect(canRetry({ status: "failed", amount: 1800, paid: 1800 })).toBe(true);
        for (const status of ["pending", "refunded"]) {
            expect(canRetry({ status, amount: 1800, paid: 1800 })).toBe(false);
        }
        expect(canRetry(null)).toBe(false);
    });

    it("is false when the refund is more than was paid", () => {
        expect(canRetry({ status: "failed", amount: 1801, paid: 1800 })).toBe(false);
        expect(canRetry({ status: "failed", amount: 900, paid: 1800 })).toBe(true);
    });

    it("is false when an amount is missing", () => {
        expect(canRetry({ status: "failed", amount: 1800 })).toBe(false);
        expect(canRetry({ status: "failed", paid: 1800 })).toBe(false);
    });
});

describe("refunds query", () => {
    it("falls back to defaults for junk", () => {
        expect(parseRefundsQuery({ status: "paid", page: "-3" })).toEqual({ status: "", page: 1 });
        expect(parseRefundsQuery({ status: ["failed", "x"], page: ["2"] })).toEqual({
            status: "failed",
            page: 2,
        });
        expect(parseRefundsQuery({ page: "1.5" }).page).toBe(1);
        expect(parseRefundsQuery()).toEqual({ status: "", page: 1 });
    });

    it("leaves out defaults in the address", () => {
        expect(toRefundsQuery({})).toEqual({});
        expect(toRefundsQuery({ status: "failed", page: 1 })).toEqual({ status: "failed" });
        expect(toRefundsQuery({ status: "x", page: 3 })).toEqual({ page: "3" });
    });
});
