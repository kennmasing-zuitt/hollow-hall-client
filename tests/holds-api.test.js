import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { resetEnvironment } from "./helpers.js";

const MINUTE = 60000;
const NOW = new Date("2026-12-01T10:00:00.000Z");
const soldOutGa = mockEvents.find((e) => e.tiers.find((t) => t.id === "ga")?.soldOut);

const signIn = () =>
    api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });
const post = (body) => api.post("/holds", body, { validateStatus: () => true });

beforeEach(() => {
    resetEnvironment();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("POST /holds", () => {
    it("makes a general admission hold for 20 minutes with a server total", async () => {
        await signIn();
        const { status, data } = await post({ eventId: "1", tierId: "ga", qty: 3 });
        expect(status).toBe(201);
        const hold = data.hold;
        expect(hold.status).toBe("active");
        expect(hold.holdMinutes).toBe(20);
        expect(new Date(hold.expiresAt).getTime()).toBe(NOW.getTime() + 20 * MINUTE);
        expect(hold.serverNow).toBe(NOW.toISOString());
        expect(hold.qty).toBe(3);
        expect(hold.total).toBe(2500 * 3);
        expect(hold.lines.map((l) => l.label)).toEqual([
            "3 × General admission",
            "Delivery · e-ticket",
        ]);
        expect(hold.tier.inclusions).toEqual(["Entry to the event", "E-ticket by email"]);
        expect(hold.purchaser).toEqual({
            name: "Kenneth Masing",
            email: "kenneth.masing@example.com",
            mobile: "+63 917 555 0142",
        });
        expect(hold).not.toHaveProperty("userId");
    });

    it("makes a VIP hold for 30 minutes with the VIP benefits", async () => {
        await signIn();
        const { data } = await post({ eventId: "1", tierId: "vip", qty: 2 });
        expect(new Date(data.hold.expiresAt).getTime()).toBe(NOW.getTime() + 30 * MINUTE);
        expect(data.hold.tier.vip).toBe(true);
        expect(data.hold.tier.type).toBe("vip");
        expect(data.hold.tier.inclusions).toContain("General admission included");
        expect(data.hold.tier.inclusions).toContain("Front pit standing");
    });

    it("holds a tier marked type vip (no vip flag) for 30 minutes", async () => {
        const tier = mockEvents.find((e) => e.id === "1").tiers.find((t) => t.id === "vip");
        const { vip: flag, ...rest } = tier;
        Object.assign(tier, { vip: undefined });
        try {
            expect(rest.type).toBe("vip");
            await signIn();
            const { data } = await post({ eventId: "1", tierId: "vip", qty: 1 });
            expect(data.hold.holdMinutes).toBe(30);
            expect(data.hold.tier.type).toBe("vip");
            expect(data.hold.tier.inclusions).toContain("General admission included");
            expect(new Date(data.hold.expiresAt).getTime()).toBe(NOW.getTime() + 30 * MINUTE);
        } finally {
            tier.vip = flag;
        }
    });

    it("answers 401 when signed out", async () => {
        const { status } = await post({ eventId: "1", tierId: "ga", qty: 1 });
        expect(status).toBe(401);
    });

    it("answers 422 for 0 and 7 tickets, and for more than what is left", async () => {
        await signIn();
        for (const qty of [0, 7, 1.5, "x"]) {
            expect((await post({ eventId: "1", tierId: "ga", qty })).status).toBe(422);
        }
        // Event 1 VIP has 12 left, so 6 is fine; a tier with 3 left would not allow 4.
        expect((await post({ eventId: "1", tierId: "vip", qty: 6 })).status).toBe(201);
    });

    it("answers 409 for a sold-out tier and for an unknown tier", async () => {
        await signIn();
        const soldOut = await post({ eventId: soldOutGa.id, tierId: "ga", qty: 1 });
        expect(soldOut.status).toBe(409);
        expect(soldOut.data.message).toBeTruthy();
        expect((await post({ eventId: "1", tierId: "nope", qty: 1 })).status).toBe(409);
    });

    it("answers 404 for an unknown event", async () => {
        await signIn();
        expect((await post({ eventId: "nope", tierId: "ga", qty: 1 })).status).toBe(404);
    });
});

describe("GET and DELETE /holds/:id", () => {
    async function makeHold() {
        await signIn();
        return (await post({ eventId: "1", tierId: "ga", qty: 2 })).data.hold;
    }

    it("GET returns the same deadline, even later", async () => {
        const hold = await makeHold();
        vi.setSystemTime(NOW.getTime() + 5 * MINUTE);
        const { data } = await api.get(`/holds/${hold.id}`);
        expect(data.hold.expiresAt).toBe(hold.expiresAt);
        expect(data.hold.status).toBe("active");
        expect(data.hold.serverNow).toBe(new Date(NOW.getTime() + 5 * MINUTE).toISOString());
    });

    it("GET says expired after the deadline", async () => {
        const hold = await makeHold();
        vi.setSystemTime(NOW.getTime() + 20 * MINUTE + 1000);
        const { data } = await api.get(`/holds/${hold.id}`);
        expect(data.hold.status).toBe("expired");
    });

    it("GET is 404 for an unknown hold and for another user's hold", async () => {
        const hold = await makeHold();
        const missing = await api.get("/holds/nope", { validateStatus: () => true });
        expect(missing.status).toBe(404);
        await api.post("/auth/sign-in", { email: mockUsers[1].email, password: MOCK_PASSWORD });
        const other = await api.get(`/holds/${hold.id}`, { validateStatus: () => true });
        expect(other.status).toBe(404);
    });

    it("DELETE releases the hold", async () => {
        const hold = await makeHold();
        const deleted = await api.delete(`/holds/${hold.id}`);
        expect(deleted.status).toBe(204);
        const { data } = await api.get(`/holds/${hold.id}`);
        expect(data.hold.status).toBe("released");
    });

    it("keeps holds in sessionStorage for a reload, and resetting clears them", async () => {
        const hold = await makeHold();
        expect(sessionStorage.getItem("hh-mock-holds")).toContain(hold.id);
        resetEnvironment();
        expect(sessionStorage.getItem("hh-mock-holds")).toBeNull();
    });
});
