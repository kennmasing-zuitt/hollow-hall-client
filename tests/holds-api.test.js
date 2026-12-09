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
            email: "kenneth@example.com",
            mobile: "+639175550142",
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
        // Checkout takes 6 tickets per order: 6 is fine, 7 is not.
        expect((await post({ eventId: "1", tierId: "vip", qty: 6 })).status).toBe(201);
        const seven = await post({ eventId: "1", tierId: "vip", qty: 7 });
        expect(seven.status).toBe(422);
        expect(seven.data.message).toBe("Choose between 1 and 6 tickets.");
        expect(seven.data.errors.qty).toBe("Choose between 1 and 6 tickets.");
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

describe("POST /holds Idempotency-Key and purchaser mobile", () => {
    const withKey = (body, key) =>
        api.post("/holds", body, {
            headers: key === undefined ? {} : { "Idempotency-Key": key },
            validateStatus: () => true,
        });

    it("answers a repeated key from the same user with 200 and the SAME hold", async () => {
        await signIn();
        const first = await withKey({ eventId: "1", lines: [{ tierId: "ga", qty: 2 }] }, "k-1");
        expect(first.status).toBe(201);
        vi.setSystemTime(NOW.getTime() + 3 * MINUTE);
        const second = await withKey({ eventId: "1", lines: [{ tierId: "ga", qty: 2 }] }, "k-1");
        expect(second.status).toBe(200);
        expect(second.data.hold.id).toBe(first.data.hold.id);
        expect(second.data.hold.expiresAt).toBe(first.data.hold.expiresAt);
        expect(JSON.parse(sessionStorage.getItem("hh-mock-holds"))).toHaveLength(1);
        expect(second.data.hold).not.toHaveProperty("idempotencyKey");
    });

    it("makes a new hold for a new key, and for no key", async () => {
        await signIn();
        const body = { eventId: "1", lines: [{ tierId: "ga", qty: 1 }] };
        const ids = new Set();
        for (const key of ["k-1", "k-2", undefined, undefined]) {
            const { status, data } = await withKey(body, key);
            expect(status).toBe(201);
            ids.add(data.hold.id);
        }
        expect(ids.size).toBe(4);
    });

    it("does not share a key between users", async () => {
        await signIn();
        const body = { eventId: "1", lines: [{ tierId: "ga", qty: 1 }] };
        const mine = await withKey(body, "k-1");
        await api.post("/auth/sign-in", { email: mockUsers[1].email, password: MOCK_PASSWORD });
        const theirs = await withKey(body, "k-1");
        expect(theirs.status).toBe(201);
        expect(theirs.data.hold.id).not.toBe(mine.data.hold.id);
    });

    it("answers 422 for a blank or over-long key, as the server does", async () => {
        await signIn();
        const body = { eventId: "1", lines: [{ tierId: "ga", qty: 1 }] };
        for (const key of ["   ", "x".repeat(101)]) {
            const { status, data } = await withKey(body, key);
            expect(status).toBe(422);
            expect(data.errors["Idempotency-Key"]).toBe("Use 1 to 100 characters.");
        }
        expect((await withKey(body, "x".repeat(100))).status).toBe(201);
    });

    it("copies the profile mobile as stored, and leaves it out when there is none", async () => {
        await signIn();
        const stored = await post({ eventId: "1", tierId: "ga", qty: 1 });
        expect(stored.data.hold.purchaser.mobile).toBe(mockUsers[0].mobile);
        await api.post("/auth/sign-in", { email: mockUsers[1].email, password: MOCK_PASSWORD });
        const none = await post({ eventId: "1", tierId: "ga", qty: 1 });
        expect(none.data.hold.purchaser).toEqual({
            name: mockUsers[1].name,
            email: mockUsers[1].email,
        });
        expect(none.data.hold.purchaser).not.toHaveProperty("mobile");
    });
});

describe("POST /holds with several lines", () => {
    it("holds a mix of tiers with items, summary lines and a server total", async () => {
        await signIn();
        const { status, data } = await post({
            eventId: "1",
            lines: [
                { tierId: "vip", qty: 1 },
                { tierId: "ga", qty: 2 },
            ],
        });
        expect(status).toBe(201);
        const hold = data.hold;
        expect(hold.items).toEqual([
            { tierId: "vip", name: "VIP standing", qty: 1 },
            { tierId: "ga", name: "General admission", qty: 2 },
        ]);
        expect(hold.lines.map((l) => l.label)).toEqual([
            "1 × VIP standing",
            "2 × General admission",
            "Delivery · e-ticket",
        ]);
        expect(hold.total).toBe(12500 + 2 * 2500);
        // The first tier and all the tickets, for the pages that read one tier.
        expect(hold.tier.id).toBe("vip");
        expect(hold.qty).toBe(3);
        // VIP is in the order, so it runs for 30 minutes.
        expect(new Date(hold.expiresAt).getTime()).toBe(NOW.getTime() + 30 * MINUTE);
        // The tiers come with the hold so the page can draw the rows.
        expect(hold.event.tiers.map((t) => t.id)).toEqual(["ga", "vip", "gold", "skybox"]);
        expect(hold.event.acts[0]).toBe("SB19");
        expect(hold.event.doorsAt).toBeTruthy();
    });

    it("answers 422 for more than 6 tickets in all, and 409 for a sold-out or on-request tier", async () => {
        await signIn();
        const three = {
            eventId: "1",
            lines: [
                { tierId: "vip", qty: 3 },
                { tierId: "ga", qty: 3 },
            ],
        };
        expect((await post(three)).status).toBe(201);
        const seven = await post({
            eventId: "1",
            lines: [
                { tierId: "vip", qty: 3 },
                { tierId: "ga", qty: 4 },
            ],
        });
        expect(seven.status).toBe(422);
        expect(seven.data.message).toBe("Choose between 1 and 6 tickets.");
        expect(seven.data.errors.qty).toBe("Choose between 1 and 6 tickets.");
        expect((await post({ eventId: "1", lines: [{ tierId: "gold", qty: 1 }] })).status).toBe(
            409,
        );
        expect((await post({ eventId: "1", lines: [{ tierId: "skybox", qty: 1 }] })).status).toBe(
            409,
        );
        expect((await post({ eventId: "1", lines: [] })).status).toBe(422);
    });
});

describe("PUT /holds/:id", () => {
    const put = (id, lines) => api.put(`/holds/${id}`, { lines }, { validateStatus: () => true });
    async function makeHold() {
        await signIn();
        return (await post({ eventId: "1", lines: [{ tierId: "ga", qty: 1 }] })).data.hold;
    }

    it("changes the tickets and the total, and keeps the deadline", async () => {
        const hold = await makeHold();
        vi.setSystemTime(NOW.getTime() + 5 * MINUTE);
        const { status, data } = await put(hold.id, [
            { tierId: "ga", qty: 2 },
            { tierId: "vip", qty: 1 },
        ]);
        expect(status).toBe(200);
        expect(data.hold.expiresAt).toBe(hold.expiresAt);
        expect(data.hold.id).toBe(hold.id);
        expect(data.hold.total).toBe(2 * 2500 + 12500);
        expect(data.hold.qty).toBe(3);
        const again = await api.get(`/holds/${hold.id}`);
        expect(again.data.hold.total).toBe(2 * 2500 + 12500);
    });

    it("refuses an edit that leaves no tickets, as the server does, and keeps the hold", async () => {
        const hold = await makeHold();
        for (const lines of [[], [{ tierId: "ga", qty: 0 }]]) {
            const { status, data } = await put(hold.id, lines);
            expect(status).toBe(422);
            expect(data.message).toBe("Choose between 1 and 6 tickets.");
            expect(data.errors.qty).toBe("Choose between 1 and 6 tickets.");
        }
        const again = await api.get(`/holds/${hold.id}`);
        expect(again.data.hold.qty).toBe(1);
        expect(again.data.hold.total).toBe(2500);
    });

    it("edits 1 to 6 tickets, and answers 422 for a seventh", async () => {
        const hold = await makeHold();
        expect((await put(hold.id, [{ tierId: "ga", qty: 6 }])).status).toBe(200);
        const seven = await put(hold.id, [{ tierId: "ga", qty: 7 }]);
        expect(seven.status).toBe(422);
        expect(seven.data.errors.qty).toBe("Choose between 1 and 6 tickets.");
        expect(
            (
                await put(hold.id, [
                    { tierId: "ga", qty: 3 },
                    { tierId: "vip", qty: 4 },
                ])
            ).status,
        ).toBe(422);
        // The refused edit left the six tickets as they were.
        expect((await api.get(`/holds/${hold.id}`)).data.hold.qty).toBe(6);
    });

    it("answers 422 for a tier above what is left even when the total is under 6", async () => {
        const hold = await makeHold();
        const vip = mockEvents.find((e) => e.id === "1").tiers.find((t) => t.id === "vip");
        const left = vip.remaining;
        vip.remaining = 2;
        try {
            const over = await put(hold.id, [{ tierId: "vip", qty: 3 }]);
            expect(over.status).toBe(422);
            expect(over.data.message).toBe("Choose between 1 and 2 tickets.");
            expect((await put(hold.id, [{ tierId: "vip", qty: 2 }])).status).toBe(200);
        } finally {
            vip.remaining = left;
        }
    });

    it("answers 410 after the deadline, and 404 for another user or an unknown hold", async () => {
        const hold = await makeHold();
        expect((await put("nope", [])).status).toBe(404);
        await api.post("/auth/sign-in", { email: mockUsers[1].email, password: MOCK_PASSWORD });
        expect((await put(hold.id, [{ tierId: "ga", qty: 2 }])).status).toBe(404);
        await signIn();
        vi.setSystemTime(NOW.getTime() + 20 * MINUTE + 1000);
        expect((await put(hold.id, [{ tierId: "ga", qty: 2 }])).status).toBe(410);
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

    it("DELETE on an overdue hold ends it as expired, twice is fine, and GET shows expired", async () => {
        const hold = await makeHold();
        vi.setSystemTime(NOW.getTime() + 20 * MINUTE + 1000);
        expect((await api.delete(`/holds/${hold.id}`)).status).toBe(204);
        expect((await api.delete(`/holds/${hold.id}`)).status).toBe(204);
        const { data } = await api.get(`/holds/${hold.id}`);
        expect(data.hold.status).toBe("expired");
    });

    it("a PUT after DELETE answers 410", async () => {
        const hold = await makeHold();
        await api.delete(`/holds/${hold.id}`);
        const put = await api.put(
            `/holds/${hold.id}`,
            { lines: [{ tierId: "ga", qty: 1 }] },
            { validateStatus: () => true },
        );
        expect(put.status).toBe(410);
    });

    it("keeps holds in sessionStorage for a reload, and resetting clears them", async () => {
        const hold = await makeHold();
        expect(sessionStorage.getItem("hh-mock-holds")).toContain(hold.id);
        resetEnvironment();
        expect(sessionStorage.getItem("hh-mock-holds")).toBeNull();
    });
});
