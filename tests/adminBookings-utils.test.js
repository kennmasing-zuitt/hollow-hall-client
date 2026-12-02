import { describe, expect, it } from "vitest";
import {
    bookingDateRange,
    parseBookingsQuery,
    statusLabel,
    ticketsLabel,
    toBookingsQuery,
} from "../src/utils/adminBookings.js";

describe("parseBookingsQuery / toBookingsQuery", () => {
    it("gives defaults for an empty or junk address", () => {
        const empty = { q: "", event: "", date: "", status: "", page: 1 };
        expect(parseBookingsQuery({})).toEqual(empty);
        expect(parseBookingsQuery()).toEqual(empty);
        expect(
            parseBookingsQuery({ date: "yesterday", status: "refunded", page: "-3", q: 5 }),
        ).toEqual(empty);
        expect(parseBookingsQuery({ page: "2.5" }).page).toBe(1);
    });

    it("trims the search and keeps valid values", () => {
        expect(
            parseBookingsQuery({
                q: "  ana  ",
                event: "2",
                date: "7d",
                status: "pending",
                page: "3",
            }),
        ).toEqual({ q: "ana", event: "2", date: "7d", status: "pending", page: 3 });
    });

    it("takes the first value when a key is repeated", () => {
        expect(parseBookingsQuery({ status: ["failed", "pending"] }).status).toBe("failed");
    });

    it("leaves defaults out of the address", () => {
        expect(toBookingsQuery({})).toEqual({});
        expect(toBookingsQuery({ q: "x", page: 1, status: "bogus" })).toEqual({ q: "x" });
        expect(
            toBookingsQuery({ q: "a", event: "1", date: "today", status: "failed", page: 2 }),
        ).toEqual({ q: "a", event: "1", date: "today", status: "failed", page: "2" });
    });
});

describe("labels", () => {
    it("writes tickets as quantity × tier", () => {
        expect(ticketsLabel(2, { name: "VIP standing", vip: true })).toBe("2 × VIP");
        expect(ticketsLabel(1, { name: "General admission", vip: false })).toBe("1 × GA");
        expect(ticketsLabel(3, { name: "Balcony", vip: false })).toBe("3 × Balcony");
    });

    it("names the four statuses", () => {
        expect(["confirmed", "pending", "failed", "cancelled"].map(statusLabel)).toEqual([
            "Confirmed",
            "Pending",
            "Failed",
            "Cancelled",
        ]);
        expect(statusLabel("other")).toBe("");
    });
});

describe("bookingDateRange (Manila days)", () => {
    // 2026-12-02 00:30 PHT is still 2026-12-01 in UTC.
    const justAfterMidnight = new Date("2026-12-01T16:30:00Z");
    // 2026-12-02 23:30 PHT is 15:30 UTC the same day.
    const justBeforeMidnight = new Date("2026-12-02T15:30:00Z");
    const midnightPht = (day) => Date.parse(`${day}T00:00:00+08:00`);

    it("is null for any time or an unknown key", () => {
        expect(bookingDateRange("", justAfterMidnight)).toBeNull();
        expect(bookingDateRange("year", justAfterMidnight)).toBeNull();
    });

    it("today runs from midnight PHT to the next midnight", () => {
        for (const now of [justAfterMidnight, justBeforeMidnight]) {
            expect(bookingDateRange("today", now)).toEqual({
                from: midnightPht("2026-12-02"),
                to: midnightPht("2026-12-03"),
            });
        }
    });

    it("counts today as one of the last 7 and 30 days", () => {
        expect(bookingDateRange("7d", justBeforeMidnight)).toEqual({
            from: midnightPht("2026-11-26"),
            to: midnightPht("2026-12-03"),
        });
        expect(bookingDateRange("30d", justAfterMidnight)).toEqual({
            from: midnightPht("2026-11-03"),
            to: midnightPht("2026-12-03"),
        });
    });
});
