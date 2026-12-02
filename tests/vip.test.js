import { describe, expect, it } from "vitest";
import { mockEvents } from "../src/mocks/events.js";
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
    vipTiers,
} from "../src/utils/vip.js";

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
        expect(rows[0].summary).toBe("");
        expect(rows[2].summary).toBe("Own gate");
        expect(rows[2].meta).toBe("TIER 3 · 3 LEFT");
        expect(rows[1].meta).toBe("SOLD OUT");
        expect(rows[1].selectable).toBe(false);
    });

    it("compareRows picks the CTA: selected, GA link, waitlist, or none", () => {
        const rows = compareRows(event, "vip", now);
        expect(rows.map((r) => [r.id, r.cta, r.selected])).toEqual([
            ["ga", "ga", false],
            ["vip-lounge", "waitlist", false],
            ["vip", "selected", true],
        ]);
        expect(compareRows(event, "", now).map((r) => r.cta)).toEqual(["ga", "waitlist", null]);
        const gaSoldOut = { tiers: [{ id: "ga", name: "GA", price: 1, soldOut: true }] };
        expect(compareRows(gaSoldOut, "", now)[0].cta).toBe("waitlist");
        expect(compareRows(null)).toEqual([]);
    });

    it("compareRows summary: own list, else benefits, else description, else empty", () => {
        const rows = compareRows(
            {
                tiers: [
                    { id: "a", name: "A", summary: ["One", "Two"], benefits: ["X"] },
                    { id: "b", name: "B", benefits: ["X", "Y"], description: "Desc" },
                    { id: "c", name: "C", description: "Desc" },
                    { id: "d", name: "D" },
                ],
            },
            "",
            now,
        );
        expect(rows.map((r) => r.summary)).toEqual(["One · Two", "X · Y", "Desc", ""]);
    });

    it("rowMeta: tier number, left count, sold out, and the row position when no sortOrder", () => {
        expect(rowMeta({ sortOrder: 2 })).toBe("TIER 2");
        expect(rowMeta({ sortOrder: 1, remaining: 38 })).toBe("TIER 1 · 38 LEFT");
        expect(rowMeta({ sortOrder: 3, soldOut: true })).toBe("SOLD OUT");
        expect(rowMeta({ sortOrder: 3, remaining: 0 })).toBe("SOLD OUT");
        expect(rowMeta({}, 2)).toBe("TIER 3");
        expect(rowMeta({ sortOrder: 2, salesEndAt: "2026-12-05T10:00:00+08:00" })).toBe("TIER 2");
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
