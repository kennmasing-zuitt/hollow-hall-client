import { describe, expect, it } from "vitest";
import {
    STATUS_FILTERS,
    canRetry,
    parseRefundsQuery,
    UNKNOWN_RETRY_MESSAGE,
    reasonLabel,
    refundFilterLabel,
    retryMessage,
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

describe("retryMessage", () => {
    const answer = (status, data) => ({ response: { status, data } });

    it("gives the server's sentence for 404 and 409", () => {
        expect(retryMessage(answer(404, { message: "Refund not found." }))).toBe(
            "Refund not found.",
        );
        expect(
            retryMessage(
                answer(409, {
                    code: "not_failed",
                    message: "Only a failed refund can be retried.",
                }),
            ),
        ).toBe("Only a failed refund can be retried.");
        expect(
            retryMessage(
                answer(409, {
                    code: "over_paid",
                    message: "This refund is more than the amount paid, so it cannot be retried.",
                }),
            ),
        ).toBe("This refund is more than the amount paid, so it cannot be retried.");
    });

    it("says it could not confirm when there is no answer or a 5xx", () => {
        expect(UNKNOWN_RETRY_MESSAGE).toBe(
            "We could not confirm the retry. Checking the refund status.",
        );
        expect(retryMessage(new Error("Network Error"))).toBe(UNKNOWN_RETRY_MESSAGE);
        expect(retryMessage(undefined)).toBe(UNKNOWN_RETRY_MESSAGE);
        expect(retryMessage(answer(500, { message: "Something broke." }))).toBe(
            UNKNOWN_RETRY_MESSAGE,
        );
        expect(retryMessage(answer(503, undefined))).toBe(UNKNOWN_RETRY_MESSAGE);
    });

    it("falls back for everything else", () => {
        const fallback = "We could not retry this refund. Try again.";
        expect(retryMessage(answer(403, { message: "Invalid CSRF token." }))).toBe(fallback);
        expect(retryMessage(answer(409, {}))).toBe(fallback);
        expect(retryMessage(answer(404, { message: "" }))).toBe(fallback);
    });
});
