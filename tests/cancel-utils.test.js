import { describe, expect, it } from "vitest";
import {
    cancelState,
    canCancel,
    cancelCutoffMs,
    cancelClosed,
    cancelOutcome,
    refundLabel,
    refundView,
} from "../src/mods/refunds/lib/cancel.js";

const HOUR = 3600000;
const START = Date.parse("2026-12-10T12:00:00.000Z");
const booking = (extra = {}) => ({
    status: "confirmed",
    event: { startsAt: new Date(START).toISOString() },
    cancelUntil: new Date(START - 24 * HOUR).toISOString(),
    ...extra,
});

describe("canCancel", () => {
    it("is true 24 hours and 1 second before the start", () => {
        expect(canCancel(booking(), START - 24 * HOUR - 1000)).toBe(true);
    });

    it("is false at exactly 24 hours before the start", () => {
        expect(canCancel(booking(), START - 24 * HOUR)).toBe(false);
    });

    it("is false 23 hours before the start and after it", () => {
        expect(canCancel(booking(), START - 23 * HOUR)).toBe(false);
        expect(canCancel(booking(), START + HOUR)).toBe(false);
    });

    it("uses server time: the clock offset moves the browser clock", () => {
        const now = START - 25 * HOUR; // the browser thinks there is an hour left to cancel
        expect(canCancel(booking(), now, 0)).toBe(true);
        expect(canCancel(booking(), now, 2 * HOUR)).toBe(false); // the server is 2 h ahead
        expect(canCancel(booking(), now, -2 * HOUR)).toBe(true);
    });

    it("falls back to 24 h before the event start when cancelUntil is missing", () => {
        const plain = booking({ cancelUntil: undefined });
        expect(cancelCutoffMs(plain)).toBe(START - 24 * HOUR);
        expect(canCancel(plain, START - 25 * HOUR)).toBe(true);
        expect(canCancel(plain, START - 23 * HOUR)).toBe(false);
    });

    it("is never true when the booking is not confirmed", () => {
        for (const status of ["pending", "failed", "cancelled"]) {
            expect(canCancel(booking({ status }), START - 100 * HOUR)).toBe(false);
        }
    });

    it("is false when the server says it is not cancellable", () => {
        expect(canCancel(booking({ cancellable: false }), START - 100 * HOUR)).toBe(false);
    });
});

describe("canCancel and what was paid (EBS-96)", () => {
    it("ignores the total: paid, free and missing totals all follow the server", () => {
        for (const total of [0, 1500, 9000, undefined]) {
            expect(canCancel(booking({ total }), START - 30 * HOUR)).toBe(true);
            expect(canCancel(booking({ total, cancellable: false }), START - 30 * HOUR)).toBe(
                false,
            );
        }
    });
});

const fail = (status, data) => ({ response: status ? { status, data } : undefined });

describe("cancelOutcome", () => {
    it("sorts what the server answered", () => {
        expect(cancelOutcome(fail(409, { code: "cancel_closed" }))).toBe("refresh");
        expect(cancelOutcome(fail(409, { code: "not_cancellable" }))).toBe("refresh");
        expect(cancelOutcome(fail(404, { message: "Booking not found." }))).toBe("gone");
        expect(cancelOutcome(fail(401, {}))).toBe("session");
    });

    it("calls anything without a clear server answer unknown (the cancel may have happened)", () => {
        expect(cancelOutcome(fail(0))).toBe("unknown"); // no response: network, timeout
        expect(cancelOutcome(fail(500, {}))).toBe("unknown");
        expect(cancelOutcome(fail(502, {}))).toBe("unknown");
        expect(cancelOutcome(fail(503, {}))).toBe("unknown");
        expect(cancelOutcome(fail(403, { message: "Forbidden." }))).toBe("unknown");
        expect(cancelOutcome(fail(422, {}))).toBe("unknown");
        expect(cancelOutcome(fail(429, {}))).toBe("unknown");
        expect(cancelOutcome(new Error("boom"))).toBe("unknown");
        expect(cancelOutcome(undefined)).toBe("unknown");
    });
});

describe("cancelClosed", () => {
    it("is true only for 409 cancel_closed", () => {
        expect(cancelClosed(fail(409, { code: "cancel_closed" }))).toBe(true);
        expect(cancelClosed(fail(409, { code: "not_cancellable" }))).toBe(false);
        expect(cancelClosed(fail(404, { code: "cancel_closed" }))).toBe(false);
        expect(cancelClosed(fail(0))).toBe(false);
    });
});

describe("refundView", () => {
    const cancelled = (refund, extra = {}) => ({
        status: "cancelled",
        payment: { method: "Card" },
        refund,
        ...extra,
    });

    it("is null when there is no refund (nothing was paid) or no booking", () => {
        expect(refundView(cancelled(null))).toBeNull();
        expect(refundView(cancelled(undefined))).toBeNull();
        expect(refundView(null)).toBeNull();
    });

    it("reads each refund state from refund.status only", () => {
        expect(refundView(cancelled({ status: "pending", amount: 3000 }))).toEqual({
            status: "pending",
            label: "Refund pending",
            line: "Your refund of ₱3,000 is being processed.",
        });
        expect(refundView(cancelled({ status: "refunded", amount: 3000 }))).toEqual({
            status: "refunded",
            label: "Refunded",
            line: "₱3,000 was refunded to your Card.",
        });
        expect(refundView(cancelled({ status: "failed", amount: 3000 }))).toEqual({
            status: "failed",
            label: "Refund failed",
            line: "The refund of ₱3,000 did not go through.",
        });
    });

    it("never says Refunded because the booking is cancelled: a pending refund stays pending", () => {
        const view = refundView(cancelled({ status: "pending", amount: 3000 }));
        expect(view.label).not.toBe("Refunded");
        expect(view.line).not.toMatch(/was refunded/);
    });

    it("shows nothing for a status the server does not send", () => {
        for (const status of ["settled", "constructor", "", undefined]) {
            expect(refundView(cancelled({ status, amount: 3000 }))).toBeNull();
        }
        expect(refundLabel("constructor")).toBe("");
    });

    it("says it without the payment method when the server sent none", () => {
        const view = refundView(cancelled({ status: "refunded", amount: 3000 }, { payment: null }));
        expect(view.line).toBe("₱3,000 was refunded.");
    });
});

describe("cancelState", () => {
    it("is available, closed, cancelled or none", () => {
        expect(cancelState(booking(), START - 30 * HOUR)).toBe("available");
        expect(cancelState(booking(), START - 24 * HOUR)).toBe("closed");
        expect(cancelState(booking(), START - HOUR)).toBe("closed");
        expect(cancelState(booking({ status: "cancelled" }), START - 30 * HOUR)).toBe("cancelled");
        expect(cancelState(booking({ status: "pending" }), START - 30 * HOUR)).toBe("none");
        expect(cancelState(booking({ status: "failed" }), START - 30 * HOUR)).toBe("none");
        expect(cancelState(null)).toBe("none");
    });

    it("keeps a cancelled booking cancelled whatever its refund", () => {
        for (const status of ["pending", "refunded", "failed"]) {
            const cancelled = booking({ status: "cancelled", refund: { status } });
            expect(cancelState(cancelled, START - 30 * HOUR)).toBe("cancelled");
        }
    });
});

describe("refundLabel", () => {
    it("names each refund state", () => {
        expect(refundLabel("pending")).toBe("Refund pending");
        expect(refundLabel("refunded")).toBe("Refunded");
        expect(refundLabel("failed")).toBe("Refund failed");
        expect(refundLabel("other")).toBe("");
    });
});
