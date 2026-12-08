import { describe, expect, it } from "vitest";
import {
    clampQty,
    defaultQuantities,
    defaultTierId,
    isSelectable,
    clampLines,
    lineMax,
    maxQtyFor,
    ORDER_MAX,
    orderedTiers,
    parseLines,
    salesWindow,
    selectableTiers,
    tierAvailability,
    tierMeta,
    tierType,
    tierShortLabel,
    tierTypeLabel,
    ticketCount,
    totalFor,
    totalForQuantities,
} from "../src/mods/bookings/lib/booking.js";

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

    it("gives a short tier name: GA, VIP, or the tier's own name", () => {
        expect(tierShortLabel({ id: "ga", name: "General admission" })).toBe("GA");
        expect(tierShortLabel({ name: "General admission" })).toBe("GA");
        expect(tierShortLabel({ id: "vip", name: "VIP standing", vip: true })).toBe("VIP");
        expect(tierShortLabel({ type: "vip", name: "Front pit" })).toBe("VIP");
        expect(tierShortLabel({ id: "gold", name: "Gold" })).toBe("Gold");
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

describe("clampQty with a minimum", () => {
    it("lets a stepper go down to 0", () => {
        expect(clampQty(-1, 6, 0)).toBe(0);
        expect(clampQty(0, 6, 0)).toBe(0);
        expect(clampQty(3, 6, 0)).toBe(3);
        expect(clampQty(9, 6, 0)).toBe(6);
        expect(clampQty("abc", 6, 0)).toBe(0);
        expect(clampQty(1, 0, 0)).toBe(0);
    });
});

describe("quantities per tier", () => {
    const ev = {
        tiers: [
            { id: "vip", price: 12500, remaining: 38, sortOrder: 1 },
            { id: "ga", price: 2500, sortOrder: 2 },
            { id: "gold", price: 7800, soldOut: true, sortOrder: 3 },
            { id: "sky", price: null, onRequest: true, sortOrder: 4 },
        ],
    };

    it("starts the cheapest tier on sale at 1 and every other tier at 0", () => {
        expect(defaultQuantities(ev, now)).toEqual({ vip: 0, ga: 1, gold: 0, sky: 0 });
        expect(defaultQuantities({ tiers: [{ id: "x", price: 1, soldOut: true }] }, now)).toEqual({
            x: 0,
        });
        expect(defaultQuantities({}, now)).toEqual({});
    });

    it("counts tickets and sums the price across tiers", () => {
        const q = { vip: 1, ga: 2, gold: 0, sky: 0 };
        expect(ticketCount(q)).toBe(3);
        expect(totalForQuantities(ev, q)).toBe(12500 + 5000);
        expect(totalForQuantities(ev, { vip: 0, ga: 0 })).toBe(0);
        expect(ticketCount(undefined)).toBe(0);
    });

    it("caps a line at the tickets left and at 6 across all tiers", () => {
        expect(lineMax(ev.tiers[0], { vip: 0, ga: 1 })).toBe(5);
        expect(lineMax(ev.tiers[1], { vip: 4, ga: 1 })).toBe(2);
        expect(lineMax(ev.tiers[1], { vip: 6, ga: 0 })).toBe(0);
        expect(lineMax({ id: "few", remaining: 2 }, {})).toBe(2);
        expect(lineMax({ id: "none", remaining: 0 }, {})).toBe(0);
    });

    it("caps a line at 6 across all tiers when checkout asks for it", () => {
        expect(ORDER_MAX).toBe(6);
        expect(lineMax(ev.tiers[0], { vip: 0, ga: 1 }, ORDER_MAX)).toBe(5);
        expect(lineMax(ev.tiers[1], { vip: 2, ga: 2 }, ORDER_MAX)).toBe(4);
        expect(lineMax(ev.tiers[0], { vip: 3, ga: 3 }, ORDER_MAX)).toBe(3);
        expect(lineMax(ev.tiers[1], { vip: 3, ga: 3 }, ORDER_MAX)).toBe(3);
        expect(lineMax(ev.tiers[1], { vip: 6, ga: 0 }, ORDER_MAX)).toBe(0);
        expect(lineMax(ev.tiers[0], { vip: 0, ga: 6 }, ORDER_MAX)).toBe(0);
        expect(lineMax(ev.tiers[1], { vip: 0, ga: 6 }, ORDER_MAX)).toBe(6);
        expect(lineMax({ id: "few", remaining: 2 }, {}, ORDER_MAX)).toBe(2);
    });
});

describe("parseLines and clampLines", () => {
    it("reads vip:1,ga:2 and drops bad parts", () => {
        expect(parseLines("vip:1,ga:2")).toEqual([
            { tierId: "vip", qty: 1 },
            { tierId: "ga", qty: 2 },
        ]);
        expect(parseLines("vip:0,:2,ga:x,gold,ga:3")).toEqual([{ tierId: "ga", qty: 3 }]);
        expect(parseLines(undefined)).toEqual([]);
        expect(parseLines("")).toEqual([]);
    });

    it("keeps the first 6 tickets, in the order given", () => {
        const lines = [
            { tierId: "vip", qty: 4 },
            { tierId: "ga", qty: 4 },
        ];
        expect(clampLines(lines)).toEqual([
            { tierId: "vip", qty: 4 },
            { tierId: "ga", qty: 2 },
        ]);
        expect(clampLines([{ tierId: "ga", qty: 9 }], 6)).toEqual([{ tierId: "ga", qty: 6 }]);
        expect(
            clampLines([
                { tierId: "vip", qty: 6 },
                { tierId: "ga", qty: 2 },
            ]),
        ).toEqual([{ tierId: "vip", qty: 6 }]);
        expect(clampLines([{ tierId: "ga", qty: 0 }])).toEqual([]);
        expect(clampLines(undefined)).toEqual([]);
    });
});

describe("tierMeta", () => {
    const at = new Date("2026-12-01T00:00:00+08:00");

    it("shows the tier number and what is left", () => {
        expect(tierMeta({ id: "v", price: 1, remaining: 38 }, 0, at)).toBe("TIER 1 · 38 LEFT");
    });

    it("shows when sales end, with a two-digit day", () => {
        expect(
            tierMeta({ id: "g", price: 1, salesEndAt: "2026-04-07T23:59:00+08:00" }, 1, at),
        ).toBe("ENDED APR 07");
        expect(
            tierMeta({ id: "g", price: 1, salesEndAt: "2026-12-17T23:59:00+08:00" }, 1, at),
        ).toBe("TIER 2 · SALES END DEC 17");
    });

    it("says ENDED for a tier whose sales are over, even when sold out", () => {
        const gold = { id: "gold", soldOut: true, salesEndAt: "2026-03-02T23:59:00+08:00" };
        expect(tierMeta(gold, 2, at)).toBe("ENDED MAR 02");
    });

    it("says TOP TIER · LIMITED for an on-request tier", () => {
        expect(tierMeta({ id: "s", onRequest: true, price: null }, 3, at)).toBe(
            "TOP TIER · LIMITED",
        );
    });

    it("says when sales open, and SOLD OUT for a sold-out tier still in its window", () => {
        expect(tierMeta({ id: "b", salesStartAt: "2026-12-05T10:00:00+08:00" }, 1, at)).toBe(
            "TIER 2 · SALES OPEN DEC 05",
        );
        expect(tierMeta({ id: "x", soldOut: true }, 0, at)).toBe("TIER 1 · SOLD OUT");
    });
});
