import { describe, expect, it } from "vitest";
import {
    clampQty,
    defaultTierId,
    isSelectable,
    maxQtyFor,
    selectableTiers,
    tierAvailability,
    totalFor,
} from "../src/utils/booking.js";

const now = new Date("2026-12-01T00:00:00+08:00");
const event = {
    tiers: [
        { id: "sold", name: "Gold", price: 4000, soldOut: true },
        { id: "ga", name: "GA", price: 2500, remaining: 40 },
        { id: "vip", name: "VIP", price: 6500, remaining: 3 },
        { id: "sky", name: "Skybox", price: null, onRequest: true },
    ],
};

describe("clampQty", () => {
    it("keeps the quantity between 1 and 6", () => {
        expect(clampQty(0)).toBe(1);
        expect(clampQty(-4)).toBe(1);
        expect(clampQty(3)).toBe(3);
        expect(clampQty(7)).toBe(6);
        expect(clampQty(99)).toBe(6);
    });

    it("rounds down and falls back to 1 for junk", () => {
        expect(clampQty(2.9)).toBe(2);
        expect(clampQty("4")).toBe(4);
        expect(clampQty("abc")).toBe(1);
        expect(clampQty(undefined)).toBe(1);
    });

    it("accepts a lower maximum", () => {
        expect(clampQty(5, 3)).toBe(3);
    });
});

describe("tiers", () => {
    it("only offers tiers that are on sale", () => {
        expect(selectableTiers(event, now).map((t) => t.id)).toEqual(["ga", "vip"]);
    });

    it("picks the first tier on sale, or nothing", () => {
        expect(defaultTierId(event, now)).toBe("ga");
        expect(defaultTierId({ tiers: [{ id: "x", price: 1, soldOut: true }] }, now)).toBe("");
        expect(defaultTierId({}, now)).toBe("");
    });

    it("does not offer a tier whose sales have ended", () => {
        const tier = { id: "late", price: 100, salesEndAt: "2026-11-30T20:00:00+08:00" };
        expect(isSelectable(tier, now)).toBe(false);
        expect(tierAvailability(tier, now)).toBe("Sales ended");
    });

    it("does not offer a tier with no tickets left", () => {
        const tier = { id: "none", price: 100, remaining: 0 };
        expect(isSelectable(tier, now)).toBe(false);
        expect(tierAvailability(tier, now)).toBe("Sold out");
    });

    it("limits the quantity to the tickets left", () => {
        expect(maxQtyFor(event.tiers[2])).toBe(3);
        expect(maxQtyFor(event.tiers[1])).toBe(6);
        expect(maxQtyFor(null)).toBe(6);
    });

    it("total is price times quantity", () => {
        expect(totalFor(event.tiers[1], 2)).toBe(5000);
        expect(totalFor(event.tiers[1], 99)).toBe(15000);
        expect(totalFor(event.tiers[2], 6)).toBe(19500);
        expect(totalFor(null, 2)).toBe(0);
        expect(totalFor(event.tiers[3], 2)).toBe(0);
    });

    it("describes availability", () => {
        expect(tierAvailability(event.tiers[0], now)).toBe("Sold out");
        expect(tierAvailability(event.tiers[1], now)).toBe("40 left");
        expect(tierAvailability(event.tiers[3], now)).toBe("On request");
        expect(tierAvailability({ id: "a", price: 1 }, now)).toBe("Available");
        expect(
            tierAvailability({ id: "a", price: 1, salesEndAt: "2026-12-05T20:00:00+08:00" }, now),
        ).toBe("Sales end SAT, DEC 5");
    });
});
