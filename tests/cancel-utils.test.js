import { describe, expect, it } from "vitest";
import {
    cancelState,
    canCancel,
    cancelCutoffMs,
    refundLabel,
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
