import { describe, expect, it } from "vitest";
import { mockEvents } from "../src/mocks/events.js";
import { orderedTiers } from "../src/mods/bookings/lib/booking.js";
import {
    backLabel,
    compareRows,
    defaultVipTierId,
    gaTier,
    hasVip,
    isVipTier,
    perkCaption,
    perkSteps,
    resolveVipTierId,
    rowMeta,
    skyboxTier,
    storyTime,
    stripLine,
    tierLine,
    tierNumber,
    vipTiers,
} from "../src/mods/vip/lib/vip.js";

const now = new Date("2026-12-01T00:00:00+08:00");
const byId = (id) => mockEvents.find((e) => e.id === id);
const event = {
    tiers: [
        { id: "ga", name: "GA", price: 2500, remaining: 40 },
        { id: "vip-lounge", name: "Lounge", price: 9500, vip: true, soldOut: true },
        { id: "vip", name: "VIP", price: 6500, vip: true, remaining: 3, benefits: ["Own gate"] },
        { id: "sky", name: "Skybox", price: null, onRequest: true },
    ],
};

describe("VIP helpers", () => {
    it("isVipTier and vipTiers pick the tiers marked vip", () => {
        expect(isVipTier(event.tiers[1])).toBe(true);
        expect(isVipTier(event.tiers[0])).toBe(false);
        expect(isVipTier(undefined)).toBe(false);
        expect(vipTiers(event).map((t) => t.id)).toEqual(["vip-lounge", "vip"]);
        expect(vipTiers(null)).toEqual([]);
    });

    it("hasVip is false for an event with general admission only", () => {
        expect(hasVip(event)).toBe(true);
        expect(hasVip(byId("4"))).toBe(false);
    });

    it("gaTier finds general admission", () => {
        expect(gaTier(event).id).toBe("ga");
        expect(gaTier({ tiers: [] })).toBeNull();
    });

    it("defaultVipTierId skips sold out and on-request tiers", () => {
        expect(defaultVipTierId(event, now)).toBe("vip");
        expect(defaultVipTierId(byId("10"), now)).toBe("");
        expect(defaultVipTierId(byId("4"), now)).toBe("");
    });

    it("resolveVipTierId only accepts a VIP tier that is on sale", () => {
        expect(resolveVipTierId(event, "vip", now)).toBe("vip");
        expect(resolveVipTierId(event, "vip-lounge", now)).toBe("vip");
        expect(resolveVipTierId(event, "ga", now)).toBe("vip");
        expect(resolveVipTierId(event, "nope", now)).toBe("vip");
    });

    it("compareRows lists the tiers that are not on request, in order", () => {
        const rows = compareRows(event, "vip", now);
        expect(rows.map((r) => [r.id, r.kind])).toEqual([
            ["ga", "ga"],
            ["vip-lounge", "vip"],
            ["vip", "vip"],
        ]);
        expect(rows[2].meta).toBe("TIER 3 · 3 LEFT");
        expect(rows[1].meta).toBe("SOLD OUT");
        expect(rows[1].selectable).toBe(false);
    });

    it("compareRows picks the CTA: selected, GA link or none (no waitlist)", () => {
        const rows = compareRows(event, "vip", now);
        expect(rows.map((r) => [r.id, r.cta, r.selected])).toEqual([
            ["ga", "ga", false],
            ["vip-lounge", null, false],
            ["vip", "selected", true],
        ]);
        expect(compareRows(event, "", now).map((r) => r.cta)).toEqual(["ga", null, null]);
        const gaSoldOut = { tiers: [{ id: "ga", name: "GA", price: 1, soldOut: true }] };
        expect(compareRows(gaSoldOut, "", now)[0].cta).toBeNull();
        expect(compareRows(null)).toEqual([]);
    });

    it("rowMeta: the given tier number, left count and sold out", () => {
        expect(rowMeta({}, 2)).toBe("TIER 2");
        expect(rowMeta({ remaining: 38 }, 1)).toBe("TIER 1 · 38 LEFT");
        expect(rowMeta({ soldOut: true }, 3)).toBe("SOLD OUT");
        expect(rowMeta({ remaining: 0 }, 3)).toBe("SOLD OUT");
        expect(rowMeta({ salesEndAt: "2026-12-05T10:00:00+08:00" }, 2)).toBe("TIER 2");
    });

    it("tierNumber is the admin order (sortOrder), else the place in the tier list", () => {
        const tiers = [
            { id: "ga", sortOrder: 1 },
            { id: "vip", sortOrder: 2 },
        ];
        expect(tierNumber(tiers[0], tiers)).toBe(1);
        expect(tierNumber(tiers[1], tiers)).toBe(2);
        // Without sortOrder the list position counts, including a tier that is on request.
        const plain = [{ id: "sky", onRequest: true }, { id: "ga" }, { id: "vip" }];
        expect(plain.map((t) => tierNumber(t, plain))).toEqual([1, 2, 3]);
        expect(compareRows({ tiers: plain }, "", now).map((r) => r.meta)).toEqual([
            "TIER 2",
            "TIER 3",
        ]);
        // sortOrder wins over the list position.
        const reversed = [
            { id: "vip", sortOrder: 2 },
            { id: "ga", sortOrder: 1 },
        ];
        expect(reversed.map((t) => tierNumber(t, reversed))).toEqual([2, 1]);
    });

    it("tierNumber never prints 0: the server sends sortOrder 0 for a tier the admin never saved", () => {
        const zeros = [
            { id: "ga", sortOrder: 0 },
            { id: "vip", sortOrder: 0, vip: true },
            { id: "sky", sortOrder: 0, vip: true, onRequest: true },
        ];
        expect(zeros.map((t) => tierNumber(t, zeros))).toEqual([1, 2, 3]);
        // VIP saved at 1 but listed after GA keeps TIER 1 in the hero and in its row.
        const late = [
            { id: "ga", sortOrder: 2 },
            { id: "vip", sortOrder: 1, vip: true },
        ];
        expect(tierNumber(late[1], late)).toBe(1);
        expect(compareRows({ tiers: late }, "vip", now)[1].meta).toBe("TIER 1");
        // Mixed 0 and numbers; a fraction or a negative is not an admin order.
        const mixed = [
            { id: "ga", sortOrder: 3 },
            { id: "vip", sortOrder: 0 },
            { id: "x", sortOrder: -1 },
        ];
        expect(mixed.map((t) => tierNumber(t, mixed))).toEqual([3, 2, 3]);
        expect(tierNumber({ id: "a", sortOrder: 1.5 }, [{ id: "a" }])).toBe(1);
        expect(tierNumber(undefined, [])).toBe(1);
    });

    it("vipTiers leaves out the Skybox: the server marks it vip but it is sold by enquiry", () => {
        const sky = { id: "sky", vip: true, onRequest: true, price: null };
        const event = { tiers: [{ id: "ga" }, { id: "vip", vip: true, price: 5000 }, sky] };
        expect(vipTiers(event).map((t) => t.id)).toEqual(["vip"]);
        expect(defaultVipTierId({ tiers: [sky] }, now)).toBe("");
        expect(resolveVipTierId(event, "sky", now)).toBe("vip");
        // Only a Skybox: no VIP tickets, so the event is not a VIP event.
        expect(hasVip({ tiers: [{ id: "ga" }, sky] })).toBe(false);
        expect(skyboxTier(event).id).toBe("sky");
    });

    it("the hero label, the row and the tickets page get the same number", () => {
        const e = {
            tiers: [
                { id: "ga", sortOrder: 0 },
                { id: "vip", sortOrder: 0, vip: true, name: "VIP", remaining: 4 },
            ],
        };
        const n = tierNumber(e.tiers[1], e.tiers);
        expect(tierLine(e.tiers[1], n, now)).toContain("TIER 2");
        expect(compareRows(e, "vip", now)[1].meta).toBe("TIER 2 · 4 LEFT");
    });

    it("skyboxTier is the first tier on request", () => {
        expect(skyboxTier(event).id).toBe("sky");
        expect(skyboxTier(byId("4"))).toBeNull();
        expect(skyboxTier(null)).toBeNull();
    });

    it("storyTime adds PHT to clock times only", () => {
        expect(storyTime("14:00")).toBe("14:00 PHT");
        expect(storyTime("After the show")).toBe("After the show");
    });
});

describe("VIP page hero and price helpers", () => {
    it("backLabel is the lead act and the title in capitals, without a repeated act", () => {
        expect(backLabel(byId("1"))).toBe("SB19 · WAKAS AT SIMULA");
        expect(backLabel({ title: "SB19 · Wakas at Simula", acts: ["SB19"] })).toBe(
            "SB19 · WAKAS AT SIMULA",
        );
        expect(backLabel({ title: "Open mic" })).toBe("OPEN MIC");
        expect(backLabel(null)).toBe("");
    });

    it("tierLine is the tier name, its VIP number and what is left", () => {
        const vip = vipTiers(byId("1"))[0];
        expect(tierLine(vip, 1, now)).toBe("VIP STANDING · TIER 1 · 38 LEFT");
        expect(tierLine({ ...vip, remaining: undefined, soldOut: true }, 2, now)).toBe(
            "VIP STANDING · TIER 2 · SOLD OUT",
        );
    });
});

describe("VIP tier numbers agree (EBS-49)", () => {
    it("VIP sorted after GA: the hero label and the row both say TIER 2", () => {
        const tiers = [
            { id: "ga", name: "General admission", price: 2500, sortOrder: 1 },
            { id: "vip", name: "VIP", price: 6500, vip: true, sortOrder: 2 },
        ];
        const vip = tiers[1];
        const row = compareRows({ tiers }, "vip", now).find((r) => r.id === "vip");
        expect(tierLine(vip, tierNumber(vip, tiers), now)).toBe("VIP · TIER 2");
        expect(row.meta).toBe("TIER 2");
    });

    it("without sortOrder the number is the list position, in the hero and the row", () => {
        const tiers = [
            { id: "ga", name: "GA" },
            { id: "vip", name: "VIP", vip: true },
        ];
        const row = compareRows({ tiers }, "vip", now).find((r) => r.id === "vip");
        expect(tierLine(tiers[1], tierNumber(tiers[1], tiers), now)).toBe("VIP · TIER 2");
        expect(row.meta).toBe("TIER 2");
    });

    it("every seeded VIP tier gets the same number in the hero label and its row", () => {
        const withVip = mockEvents.filter(hasVip);
        expect(withVip.length).toBeGreaterThan(3);
        for (const e of withVip) {
            for (const tier of vipTiers(e)) {
                const row = compareRows(e, tier.id, now).find((r) => r.id === tier.id);
                const label = tierLine(tier, tierNumber(tier, e.tiers), now);
                const heroNumber = label.match(/TIER (\d+)/)?.[1];
                // A sold-out row says only "SOLD OUT" (Figma), so it has no number to compare.
                if (row.meta === "SOLD OUT") continue;
                const rowNumber = row.meta.match(/TIER (\d+)/)?.[1];
                expect(heroNumber, `event ${e.id}`).toBe(rowNumber);
            }
        }
    });

    it("the event page tier list (admin order) shows the same numbers as the rows", () => {
        for (const e of mockEvents.filter((ev) => ev.tiers?.length)) {
            const ordered = orderedTiers(e.tiers);
            ordered.forEach((tier, index) => {
                if (tier.onRequest) return;
                expect(tierNumber(tier, e.tiers), `event ${e.id} ${tier.id}`).toBe(index + 1);
            });
        }
    });
});

describe("VIP tickets page helpers", () => {
    it("stripLine is mixed case with the lead act, date and gate time", () => {
        const event = mockEvents.find((e) => e.id === "1");
        expect(stripLine(event)).toMatch(
            /^SB19 · Wakas at Simula · [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2} · Gate 1 from 15:00 PHT$/,
        );
        expect(stripLine(null)).toBe("");
    });

    it("stripLine keeps a mixed-case title and leaves out a missing gate time", () => {
        const line = stripLine({
            title: "SB19 · Wakas at Simula",
            acts: ["SB19"],
            startsAt: "2026-04-18T18:00:00+08:00",
        });
        expect(line).toBe("SB19 · Wakas at Simula · Sat, Apr 18");
    });

    it("perkSteps keeps the first four timed steps; perkCaption prefers the short caption", () => {
        const event = mockEvents.find((e) => e.id === "1");
        const steps = perkSteps(event);
        expect(steps).toHaveLength(4);
        expect(steps.map(perkCaption)).toEqual([
            "Soundcheck 14:00",
            "Gate 1",
            "VIP bar",
            "Front pit",
        ]);
        expect(perkCaption({ title: "Long title" })).toBe("Long title");
    });
});

describe("VIP mock data", () => {
    it("every VIP tier has a description, benefits and includes admission", () => {
        for (const e of mockEvents) {
            for (const tier of vipTiers(e)) {
                expect(tier.description, `${e.id}/${tier.id}`).toBeTruthy();
                expect(tier.benefits.length).toBeGreaterThan(0);
                expect(tier.includesAdmission).toBe(true);
            }
        }
    });
});
