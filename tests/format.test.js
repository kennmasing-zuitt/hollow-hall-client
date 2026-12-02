import { describe, expect, it } from "vitest";
import {
    formatDate,
    formatDateMixed,
    formatDateYear,
    formatDateTime,
    formatMonthDay,
    formatPaidDate,
    formatPrice,
    formatRelativeDateTime,
    formatTime,
} from "../src/utils/format.js";

describe("formatPaidDate", () => {
    it("is the month and day in mixed case, with no zero, in Manila time", () => {
        expect(formatPaidDate("2026-04-01T02:00:00Z")).toBe("Apr 1");
        expect(formatPaidDate("2026-03-31T17:00:00Z")).toBe("Apr 1"); // 01:00 in Manila
        expect(formatPaidDate("nope")).toBe("");
    });
});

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

describe("formatRelativeDateTime", () => {
    // Tue 2026-12-01 10:00 in Manila.
    const now = new Date("2026-12-01T10:00:00+08:00");

    it("says TODAY for the same Manila day", () => {
        expect(formatRelativeDateTime("2026-12-01T21:00:00+08:00", now)).toBe("TODAY · 21:00 PHT");
    });

    it("says TOMORROW for the next Manila day", () => {
        expect(formatRelativeDateTime("2026-12-02T20:00:00+08:00", now)).toBe(
            "TOMORROW · 20:00 PHT",
        );
    });

    it("uses the weekday and date after that", () => {
        expect(formatRelativeDateTime("2026-12-03T20:00:00+08:00", now)).toBe(
            "THU, DEC 3 · 20:00 PHT",
        );
    });

    it("compares Manila days, not UTC days", () => {
        // 17:00 UTC on Dec 1 is already 01:00 on Dec 2 in Manila.
        const lateNow = new Date("2026-12-01T17:00:00Z");
        expect(formatRelativeDateTime("2026-12-02T14:00:00Z", lateNow)).toBe("TODAY · 22:00 PHT");
        expect(formatRelativeDateTime("2026-12-03T14:00:00Z", lateNow)).toBe(
            "TOMORROW · 22:00 PHT",
        );
    });

    it("is empty for an invalid date", () => {
        expect(formatRelativeDateTime("nope", now)).toBe("");
    });
});

describe("formatMonthDay", () => {
    it("is the short month and a two-digit day in Manila time", () => {
        expect(formatMonthDay("2026-04-17T12:00:00+08:00")).toBe("APR 17");
        expect(formatMonthDay("2026-03-02T23:59:00+08:00")).toBe("MAR 02");
        // 20:30 UTC on Apr 17 is already Apr 18 in Manila.
        expect(formatMonthDay("2026-04-17T20:30:00Z")).toBe("APR 18");
        expect(formatMonthDay("nope")).toBe("");
    });
});

describe("formatDateYear", () => {
    it("is mixed case with the year, in Manila time", () => {
        expect(formatDateYear("2026-04-18T18:00:00+08:00")).toBe("Sat, Apr 18, 2026");
        expect(formatDateYear("2026-04-17T20:30:00Z")).toBe("Sat, Apr 18, 2026");
        expect(formatDateYear("nope")).toBe("");
    });
});

describe("formatDateMixed", () => {
    it("is weekday, month and day in mixed case in Manila time", () => {
        expect(formatDateMixed("2026-04-18T18:00:00+08:00")).toBe("Sat, Apr 18");
        // 20:30 UTC on Apr 17 is already Sat Apr 18 in Manila.
        expect(formatDateMixed("2026-04-17T20:30:00Z")).toBe("Sat, Apr 18");
        expect(formatDateMixed("nope")).toBe("");
    });
});
