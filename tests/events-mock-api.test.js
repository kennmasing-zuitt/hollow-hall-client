import { beforeEach, describe, expect, it } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { resetEnvironment } from "./helpers.js";

// Mock mode answers like hollow-hall-server v1.3.0 (EBS-90).
const get = (url, params) => api.get(url, { params, validateStatus: () => true });

beforeEach(resetEnvironment);

describe("mock GET /events/search", () => {
    it("answers a bad query with a 422 { message, errors }, as the server does", async () => {
        for (const [params, field] of [
            [{ when: "soon" }, "when"],
            [{ date: "2026-02-30" }, "date"],
            [{ page: "0" }, "page"],
            [{ sort: "random" }, "sort"],
            [{ price: "cheap" }, "price"],
            [{ q: "a".repeat(101) }, "q"],
        ]) {
            const response = await get("/events/search", params);
            expect(response.status, field).toBe(422);
            expect(response.data.message).toBe("Check the highlighted fields.");
            expect(Object.keys(response.data.errors)).toEqual([field]);
        }
    });

    it("keeps the envelope and ignores the area", async () => {
        const response = await get("/events/search", { when: "any", area: "metro-manila" });
        expect(response.status).toBe(200);
        expect(Object.keys(response.data).sort()).toEqual(
            ["categories", "items", "page", "pageSize", "total", "totalPages", "venues"].sort(),
        );
        expect(response.data.pageSize).toBe(12);
    });

    it("accepts the free band and finds nothing: no event is free", async () => {
        const response = await get("/events/search", { when: "any", price: "free" });
        expect(response.status).toBe(200);
        expect(response.data.items).toEqual([]);
        expect(response.data.total).toBe(0);
    });

    it("has no free event, no Free category and no zero-price tier", async () => {
        const prices = mockEvents.flatMap((event) => event.tiers.map((tier) => tier.price));
        expect(prices.filter((price) => price === 0)).toEqual([]);
        const response = await get("/events/search", { when: "any" });
        expect(response.data.categories).not.toContain("Free");
    });
});

describe("mock GET /events/:id", () => {
    it("answers an unknown id with a 404 { message } and no code", async () => {
        const response = await get("/events/not-an-id");
        expect(response.status).toBe(404);
        expect(response.data).toEqual({ message: "Event not found." });
    });

    it("sends status past once the show has started, like the server", async () => {
        const past = await get("/events/past-1");
        expect(past.status).toBe(200);
        expect(past.data.status).toBe("past");
        const upcoming = await get(`/events/${mockEvents[0].id}`);
        expect(upcoming.data.status).toBe("scheduled");
    });
});
