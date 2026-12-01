import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatPrice, formatTime } from "../src/utils/format.js";

describe("date and time (Asia/Manila)", () => {
    it("converts a UTC instant to Manila time with the PHT label", () => {
        // 07:00 UTC = 15:00 in Manila (+8h)
        expect(formatDateTime("2026-04-18T07:00:00Z")).toBe("SAT, APR 18 · 15:00 PHT");
    });

    it("rolls the date over across midnight", () => {
        // 20:30 UTC on Apr 18 = 04:30 on Apr 19 in Manila
        expect(formatDateTime("2026-04-18T20:30:00Z")).toBe("SUN, APR 19 · 04:30 PHT");
    });

    it("shows midnight as 00:00, not 24:00", () => {
        expect(formatTime("2026-04-18T16:00:00Z")).toBe("00:00 PHT");
    });

    it("can leave out the time", () => {
        expect(formatDateTime("2026-04-18T07:00:00Z", { withTime: false })).toBe("SAT, APR 18");
        expect(formatDate("2026-04-18T07:00:00Z")).toBe("SAT, APR 18");
    });

    it("returns an empty string for an invalid date", () => {
        expect(formatDateTime("not a date")).toBe("");
    });
});

describe("formatPrice", () => {
    it("uses the peso sign and thousands separators", () => {
        expect(formatPrice(12500)).toBe("₱12,500");
        expect(formatPrice(1250000)).toBe("₱1,250,000");
    });

    it("handles zero", () => {
        expect(formatPrice(0)).toBe("₱0");
    });

    it("shows two decimals when there are centavos", () => {
        expect(formatPrice(1250.5)).toBe("₱1,250.50");
    });
});
