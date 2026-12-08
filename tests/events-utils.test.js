import { describe, expect, it } from "vitest";
import { mockEvents } from "../src/mocks/events.js";
import {
    cardChip,
    FEW_LEFT_THRESHOLD,
    groupByWhen,
    isCancelled,
    isFewLeft,
    isSoldOut,
    lowestPrice,
    pickHero,
} from "../src/mods/events/lib/events.js";

const event = (id, startsAt, extra = {}) => ({
    id,
    title: id,
    startsAt,
    status: "scheduled",
    tiers: [{ id: "ga", price: 500 }],
    ...extra,
});

// Tue 2026-12-01 10:00 in Manila.
const now = new Date("2026-12-01T10:00:00+08:00");

describe("lowestPrice", () => {
    it("is the cheapest tier", () => {
        const tiers = [{ price: 2500 }, { price: 900 }, { price: 6500 }];
        expect(lowestPrice({ tiers })).toBe(900);
    });
    it("keeps a free tier as 0", () => {
        expect(lowestPrice({ tiers: [{ price: 0 }, { price: 300 }] })).toBe(0);
    });
    it("is null without tiers", () => {
        expect(lowestPrice({ tiers: [] })).toBeNull();
        expect(lowestPrice({})).toBeNull();
    });
});

describe("isSoldOut / isCancelled", () => {
    it("is sold out by flag or when every tier is sold out", () => {
        expect(isSoldOut({ soldOut: true, tiers: [{ price: 1 }] })).toBe(true);
        expect(isSoldOut({ tiers: [{ soldOut: true }, { soldOut: true }] })).toBe(true);
    });
    it("is not sold out while a tier is left, or with no tiers", () => {
        expect(isSoldOut({ tiers: [{ soldOut: true }, { soldOut: false }] })).toBe(false);
        expect(isSoldOut({ tiers: [] })).toBe(false);
    });
    it("knows cancelled", () => {
        expect(isCancelled({ status: "cancelled" })).toBe(true);
        expect(isCancelled({ status: "scheduled" })).toBe(false);
    });
});

describe("pickHero", () => {
    it("is the first upcoming event, not a past one", () => {
        const events = [
            event("later", "2026-12-05T20:00:00+08:00"),
            event("past", "2026-11-30T20:00:00+08:00"),
            event("soon", "2026-12-02T20:00:00+08:00"),
        ];
        expect(pickHero(events, now).id).toBe("soon");
    });
    it("skips cancelled and prefers an event that is not sold out", () => {
        const events = [
            event("cancelled", "2026-12-02T20:00:00+08:00", { status: "cancelled" }),
            event("full", "2026-12-03T20:00:00+08:00", { soldOut: true }),
            event("open", "2026-12-04T20:00:00+08:00"),
        ];
        expect(pickHero(events, now).id).toBe("open");
    });
    it("prefers the featured event over an earlier one, unless it is cancelled or sold out", () => {
        const soon = event("soon", "2026-12-02T20:00:00+08:00");
        const featured = event("star", "2026-12-04T20:00:00+08:00", { featured: true });
        expect(pickHero([soon, featured], now).id).toBe("star");
        const cancelled = { ...featured, status: "cancelled" };
        expect(pickHero([soon, cancelled], now).id).toBe("soon");
        const full = { ...featured, soldOut: true };
        expect(pickHero([soon, full], now).id).toBe("soon");
    });
    it("falls back to a sold-out event, then to null", () => {
        const full = event("full", "2026-12-03T20:00:00+08:00", { soldOut: true });
        expect(pickHero([full], now).id).toBe("full");
        expect(pickHero([], now)).toBeNull();
        expect(pickHero([event("past", "2026-11-01T20:00:00+08:00")], now)).toBeNull();
    });
    it("does not change the list it is given", () => {
        const events = [
            event("b", "2026-12-05T20:00:00+08:00"),
            event("a", "2026-12-02T20:00:00+08:00"),
        ];
        pickHero(events, now);
        expect(events.map((e) => e.id)).toEqual(["b", "a"]);
    });
});

describe("groupByWhen (Manila days)", () => {
    it("splits into tonight, this week and later", () => {
        const groups = groupByWhen(
            [
                event("tonight", "2026-12-01T21:00:00+08:00"),
                event("tomorrow", "2026-12-02T20:00:00+08:00"),
                event("day7", "2026-12-08T20:00:00+08:00"),
                event("day8", "2026-12-09T20:00:00+08:00"),
                event("day30", "2026-12-31T20:00:00+08:00"),
                event("day31", "2027-01-01T20:00:00+08:00"),
                event("started", "2026-12-01T09:00:00+08:00"),
            ],
            now,
        );
        expect(groups.tonight.map((e) => e.id)).toEqual(["tonight"]);
        expect(groups.thisWeek.map((e) => e.id)).toEqual(["tomorrow", "day7"]);
        expect(groups.laterThisMonth.map((e) => e.id)).toEqual(["day8", "day30"]);
    });

    it("uses the Manila day, not the UTC day", () => {
        // 18:00 UTC on Dec 1 is 02:00 on Dec 2 in Manila: tomorrow, not tonight.
        // 15:59 UTC on Dec 1 is 23:59 in Manila: still tonight.
        const groups = groupByWhen(
            [
                event("after-midnight", "2026-12-01T18:00:00Z"),
                event("before-midnight", "2026-12-01T15:59:00Z"),
            ],
            now,
        );
        expect(groups.tonight.map((e) => e.id)).toEqual(["before-midnight"]);
        expect(groups.thisWeek.map((e) => e.id)).toEqual(["after-midnight"]);
    });

    it("moves to the next Manila day when it is late evening UTC", () => {
        // 17:00 UTC on Dec 1 is 01:00 on Dec 2 in Manila, so "now" is Dec 2 there.
        const lateNow = new Date("2026-12-01T17:00:00Z");
        const groups = groupByWhen([event("e", "2026-12-02T14:00:00Z")], lateNow);
        expect(groups.tonight.map((e) => e.id)).toEqual(["e"]);
    });

    it("sorts each group by start time", () => {
        const groups = groupByWhen(
            [event("b", "2026-12-01T22:00:00+08:00"), event("a", "2026-12-01T21:00:00+08:00")],
            now,
        );
        expect(groups.tonight.map((e) => e.id)).toEqual(["a", "b"]);
    });
});

describe("cardChip", () => {
    const at = "2026-12-05T20:00:00+08:00";

    it("says FROM with the lowest price", () => {
        const tiers = [{ price: 2500 }, { price: 650 }];
        expect(cardChip(event("e", at, { tiers }))).toEqual({
            kind: "price",
            label: "FROM ₱650",
        });
    });

    it("says FREE when the lowest price is 0", () => {
        const tiers = [{ price: 0 }];
        expect(cardChip(event("e", at, { tiers }))).toEqual({ kind: "price", label: "FREE" });
    });

    it("says FEW LEFT with the cheapest open tier price", () => {
        const tiers = [
            { price: 1500, soldOut: true },
            { price: 2200, remaining: FEW_LEFT_THRESHOLD },
            { price: 3800, remaining: 900 },
        ];
        expect(cardChip(event("e", at, { tiers }))).toEqual({
            kind: "fewLeft",
            label: "FEW LEFT · ₱2,200",
        });
    });

    it("does not say few left when the cheapest tier has plenty", () => {
        const tiers = [
            { price: 500, remaining: FEW_LEFT_THRESHOLD + 1 },
            { price: 900, remaining: 3 },
        ];
        expect(cardChip(event("e", at, { tiers })).kind).toBe("price");
    });

    it("honours a fewLeft flag on the event", () => {
        const flagged = event("e", at, { fewLeft: true, tiers: [{ price: 700 }] });
        expect(cardChip(flagged)).toEqual({ kind: "fewLeft", label: "FEW LEFT · ₱700" });
    });

    it("says SOLD OUT · WAITLIST when sold out", () => {
        const tiers = [{ price: 1200, soldOut: true }];
        expect(cardChip(event("e", at, { tiers }))).toEqual({
            kind: "soldOut",
            label: "SOLD OUT · WAITLIST",
        });
        expect(cardChip(event("e", at, { soldOut: true })).kind).toBe("soldOut");
    });

    it("says CANCELLED, ahead of everything else", () => {
        const cancelled = event("e", at, {
            status: "cancelled",
            soldOut: true,
            fewLeft: true,
        });
        expect(cardChip(cancelled)).toEqual({ kind: "cancelled", label: "CANCELLED" });
    });

    it("puts sold out ahead of few left", () => {
        const both = event("e", at, { soldOut: true, fewLeft: true });
        expect(cardChip(both).kind).toBe("soldOut");
    });

    it("is null without tiers", () => {
        expect(cardChip(event("e", at, { tiers: [] }))).toBeNull();
        expect(cardChip({ id: "e", startsAt: at })).toBeNull();
    });
});

describe("mock events", () => {
    it("cover every card chip state", () => {
        const kinds = new Set(mockEvents.map((e) => cardChip(e)?.kind));
        expect([...kinds].sort()).toEqual(["cancelled", "fewLeft", "price", "soldOut"]);
        const labels = mockEvents.map((e) => cardChip(e)?.label);
        expect(labels).toContain("FREE");
        expect(labels.some((l) => l?.startsWith("FROM ₱"))).toBe(true);
    });
});

describe("isFewLeft", () => {
    const at = "2026-12-05T20:00:00+08:00";
    const make = (extra) => event("e", at, extra);

    it("is true when the cheapest open tier is at or under the threshold", () => {
        expect(isFewLeft(make({ tiers: [{ price: 800, remaining: FEW_LEFT_THRESHOLD }] }))).toBe(
            true,
        );
        expect(isFewLeft(make({ tiers: [{ price: 800, remaining: 30 }] }))).toBe(true);
    });

    it("is true for the fewLeft flag on an open event", () => {
        expect(isFewLeft(make({ fewLeft: true, tiers: [{ price: 700 }] }))).toBe(true);
    });

    it("is false for sold out, cancelled, and plentiful or free events", () => {
        const soldOut = make({
            soldOut: true,
            fewLeft: true,
            tiers: [{ price: 800, remaining: 3 }],
        });
        const cancelled = make({ status: "cancelled", tiers: [{ price: 800, remaining: 3 }] });
        const plenty = make({ tiers: [{ price: 800, remaining: FEW_LEFT_THRESHOLD + 1 }] });
        expect(isFewLeft(soldOut)).toBe(false);
        expect(isFewLeft(cancelled)).toBe(false);
        expect(isFewLeft(plenty)).toBe(false);
        expect(isFewLeft(make({ tiers: [{ price: 0 }] }))).toBe(false);
        expect(isFewLeft(make({ tiers: [] }))).toBe(false);
    });
});
