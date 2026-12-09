import { describe, expect, it } from "vitest";
import { mockEvents } from "../src/mocks/events.js";
import { mapMockupEvent } from "../scripts/verify/seed-mockup.mjs";

describe("mock-up seed mapping", () => {
    it("maps pesos, dates, venue and photo ids without changing mock data", () => {
        const source = mockEvents[0];
        const before = JSON.stringify(source);
        const { payload, skipped } = mapMockupEvent(source);
        expect(payload).toMatchObject({
            title: source.title,
            gatesAt: source.doorsAt,
            startsAt: source.startsAt,
            photoId: source.photoId,
            venue: source.venue,
            city: source.city,
        });
        expect(payload.tiers.find((t) => t.name === "General admission")).toMatchObject({
            name: "General admission",
            price: 2500,
            quantity: 100,
        });
        expect(payload.tiers.find((t) => t.name === "VIP standing")).toMatchObject({
            price: 12500,
            quantity: 3,
        });
        expect(payload.tiers.find((t) => t.name === "Skybox")).toMatchObject({
            type: "enquire",
            photoId: "skybox",
        });
        // The mock Skybox party is 6 (the server order cap), so it is sent as it is.
        expect(payload.tiers.find((t) => t.name === "Skybox")).toMatchObject({ maxParty: 6 });
        expect(skipped.some((s) => s.includes("maxParty"))).toBe(false);
        expect(JSON.stringify(source)).toBe(before);
    });
    it("never manufactures a price or sends a zero-price tier", () => {
        const { payload, skipped } = mapMockupEvent({
            ...mockEvents[0],
            tiers: [
                { name: "Free", type: "ga", price: 0 },
                { name: "Missing", type: "ga" },
            ],
        });
        expect(payload.tiers).toEqual([]);
        expect(skipped).toContain("tiers.Free: paid tier requires a price above 0 (not invented)");
        for (const event of mockEvents) {
            for (const tier of mapMockupEvent(event).payload.tiers) {
                if (tier.type !== "enquire") expect(tier.price).toBeGreaterThan(0);
            }
        }
    });
});
