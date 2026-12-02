import { describe, expect, it } from "vitest";
import {
    clampQty,
    defaultTierId,
    isSelectable,
    maxQtyFor,
    orderedTiers,
    salesWindow,
    selectableTiers,
    tierAvailability,
    tierType,
    tierTypeLabel,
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
        expect(tierAvailability(tier, now)).toBe("Sales ended MON, NOV 30");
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

describe("tier order and type", () => {
    it("orders tiers by the administrator's sortOrder without changing the input", () => {
        const tiers = [
            { id: "c", sortOrder: 3 },
            { id: "a", sortOrder: 1 },
            { id: "b", sortOrder: 2 },
        ];
        expect(orderedTiers(tiers).map((t) => t.id)).toEqual(["a", "b", "c"]);
        expect(tiers.map((t) => t.id)).toEqual(["c", "a", "b"]);
    });

    it("keeps the array order when there is no sortOrder", () => {
        const tiers = [{ id: "x" }, { id: "y" }, { id: "z" }];
        expect(orderedTiers(tiers).map((t) => t.id)).toEqual(["x", "y", "z"]);
        expect(orderedTiers(undefined)).toEqual([]);
    });

    it("puts tiers without a sortOrder after the ordered ones, in array order", () => {
        const tiers = [
            { id: "x" },
            { id: "b", sortOrder: 2 },
            { id: "y" },
            { id: "a", sortOrder: 1 },
        ];
        expect(orderedTiers(tiers).map((t) => t.id)).toEqual(["a", "b", "x", "y"]);
    });

    it("picks the first tier on sale in the administrator's order", () => {
        const ordered = {
            tiers: [
                { id: "ga", price: 1, sortOrder: 2 },
                { id: "vip", price: 2, sortOrder: 1 },
            ],
        };
        expect(defaultTierId(ordered, now)).toBe("vip");
        expect(selectableTiers(ordered, now).map((t) => t.id)).toEqual(["vip", "ga"]);
    });

    it("reads the type from type or the older vip flag", () => {
        expect(tierType({ type: "vip" })).toBe("vip");
        expect(tierType({ vip: true })).toBe("vip");
        expect(tierType({ type: "ga" })).toBe("ga");
        expect(tierType({})).toBe("ga");
        expect(tierTypeLabel({ type: "vip" })).toBe("VIP");
        expect(tierTypeLabel({ type: "ga" })).toBe("General admission");
    });
});

describe("sales window", () => {
    const tier = {
        id: "w",
        price: 100,
        remaining: 38,
        salesStartAt: "2026-12-05T10:00:00+08:00",
        salesEndAt: "2026-12-20T10:00:00+08:00",
    };

    it("is before, open or after the sales dates", () => {
        expect(salesWindow(tier, new Date("2026-12-04T10:00:00+08:00"))).toBe("before");
        expect(salesWindow(tier, new Date("2026-12-10T10:00:00+08:00"))).toBe("open");
        expect(salesWindow(tier, new Date("2026-12-21T10:00:00+08:00"))).toBe("after");
        expect(salesWindow({ id: "n", price: 1 }, now)).toBe("open");
    });

    it("cannot be picked before it starts or after it ends", () => {
        expect(isSelectable(tier, new Date("2026-12-04T10:00:00+08:00"))).toBe(false);
        expect(isSelectable(tier, new Date("2026-12-10T10:00:00+08:00"))).toBe(true);
        expect(isSelectable(tier, new Date("2026-12-21T10:00:00+08:00"))).toBe(false);
    });

    it("says when sales open, when they ended and when they end", () => {
        expect(tierAvailability(tier, new Date("2026-12-04T10:00:00+08:00"))).toBe(
            "Sales open SAT, DEC 5",
        );
        expect(tierAvailability(tier, new Date("2026-12-21T10:00:00+08:00"))).toBe(
            "Sales ended SUN, DEC 20",
        );
        expect(tierAvailability(tier, new Date("2026-12-10T10:00:00+08:00"))).toBe(
            "38 left · Sales end SUN, DEC 20",
        );
    });
});
