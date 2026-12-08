import { describe, expect, it } from "vitest";
import { dateBadge, groupBookings, normalizeTab } from "../src/mods/bookings/lib/myBookings.js";

const make = (ref, startsAt, status = "confirmed") => ({ ref, status, event: { startsAt } });
// 2026-04-18 12:00 in Manila.
const NOW = new Date("2026-04-18T04:00:00.000Z");

describe("groupBookings", () => {
    it("keeps tonight's show upcoming and yesterday's show past (Manila day)", () => {
        const g = groupBookings(
            [
                make("tonight", "2026-04-18T12:00:00.000Z"), // 20:00 PHT today
                make("earlier-today", "2026-04-18T00:30:00.000Z"), // 08:30 PHT today
                make("yesterday", "2026-04-17T12:00:00.000Z"),
            ],
            NOW,
        );
        expect(g.upcoming.map((b) => b.ref)).toEqual(["earlier-today", "tonight"]);
        expect(g.past.map((b) => b.ref)).toEqual(["yesterday"]);
    });

    it("uses the Manila day at the UTC boundary", () => {
        // 16:30Z on the 17th is 00:30 PHT on the 18th: today.
        const g = groupBookings([make("late", "2026-04-17T16:30:00.000Z")], NOW);
        expect(g.upcoming).toHaveLength(1);
    });

    it("puts cancelled bookings in cancelled whatever the date", () => {
        const g = groupBookings(
            [
                make("c-future", "2026-05-01T12:00:00.000Z", "cancelled"),
                make("c-past", "2026-01-01T12:00:00.000Z", "cancelled"),
            ],
            NOW,
        );
        expect(g.cancelled).toHaveLength(2);
        expect(g.upcoming).toHaveLength(0);
        expect(g.past).toHaveLength(0);
    });

    it("sorts upcoming soonest first and past newest first", () => {
        const g = groupBookings(
            [
                make("u2", "2026-05-02T12:00:00.000Z"),
                make("u1", "2026-04-20T12:00:00.000Z"),
                make("p1", "2026-03-01T12:00:00.000Z"),
                make("p2", "2026-04-01T12:00:00.000Z"),
            ],
            NOW,
        );
        expect(g.upcoming.map((b) => b.ref)).toEqual(["u1", "u2"]);
        expect(g.past.map((b) => b.ref)).toEqual(["p2", "p1"]);
    });

    it("handles no bookings", () => {
        expect(groupBookings([], NOW)).toEqual({ upcoming: [], past: [], cancelled: [] });
        expect(groupBookings(undefined, NOW).upcoming).toEqual([]);
    });
});

describe("dateBadge", () => {
    it("gives month, day and weekday in Manila time", () => {
        expect(dateBadge("2026-04-18T07:00:00Z")).toEqual({
            month: "APR",
            day: "18",
            weekday: "SAT",
        });
    });

    it("pads a one-digit day, like the frame (MAY 09)", () => {
        expect(dateBadge("2026-05-09T12:00:00Z").day).toBe("09");
    });

    it("moves to the next day when PHT is past midnight", () => {
        expect(dateBadge("2026-04-17T16:30:00Z")).toEqual({
            month: "APR",
            day: "18",
            weekday: "SAT",
        });
    });

    it("returns empty strings for a bad date", () => {
        expect(dateBadge("nope")).toEqual({ month: "", day: "", weekday: "" });
    });
});

describe("normalizeTab", () => {
    it("accepts the three tabs and falls back to upcoming", () => {
        expect(normalizeTab("past")).toBe("past");
        expect(normalizeTab("cancelled")).toBe("cancelled");
        expect(normalizeTab(["past", "x"])).toBe("past");
        expect(normalizeTab("nope")).toBe("upcoming");
        expect(normalizeTab(undefined)).toBe("upcoming");
    });
});
