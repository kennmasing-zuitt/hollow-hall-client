import { beforeEach, describe, expect, it } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { resetEnvironment } from "./helpers.js";

const signIn = (user) => api.post("/auth/sign-in", { email: user.email, password: MOCK_PASSWORD });
const [customer, admin] = mockUsers;

// The status of a failed call.
const statusOf = (promise) =>
    promise.then(
        () => 200,
        (error) => error.response.status,
    );

beforeEach(resetEnvironment);

describe("admin events API: access", () => {
    it("answers 401 to a guest", async () => {
        expect(await statusOf(api.get("/admin/events"))).toBe(401);
        expect(await statusOf(api.post("/admin/events"))).toBe(401);
    });

    it("answers 403 to a customer on every route", async () => {
        await signIn(customer);
        for (const call of [
            () => api.get("/admin/events"),
            () => api.post("/admin/events"),
            () => api.get("/admin/events/a1"),
            () => api.patch("/admin/events/a1", { title: "Hacked" }),
            () => api.post("/admin/events/a4/publish"),
            () => api.post("/admin/events/a1/cancel"),
        ]) {
            expect(await statusOf(call())).toBe(403);
        }
    });

    it("lets an administrator in", async () => {
        await signIn(admin);
        expect((await api.get("/admin/events")).status).toBe(200);
    });
});

describe("admin events API: list", () => {
    beforeEach(() => signIn(admin));

    it("returns the five seeded events with the numbers the server works out", async () => {
        const { data } = await api.get("/admin/events");
        expect(data.total).toBe(5);
        expect(data.counts).toEqual({ all: 5, on_sale: 3, draft: 1, past: 0, cancelled: 1 });
        const sb19 = data.items.find((e) => e.id === "a1");
        expect(sb19).toMatchObject({ sold: 18420, capacity: 25000, status: "on_sale" });
        expect(sb19.gross).toBe(17000 * 2500 + 1420 * 7000);
    });

    it("filters by status and by search text", async () => {
        const drafts = await api.get("/admin/events", { params: { status: "draft" } });
        expect(drafts.data.items.map((e) => e.title)).toEqual(["Hollow Sessions 05"]);
        const found = await api.get("/admin/events", { params: { q: "bini" } });
        expect(found.data.items.map((e) => e.id)).toEqual(["a2"]);
        // Counts follow the search text, not the status.
        expect(found.data.counts.all).toBe(1);
    });

    it("pages 12 at a time", async () => {
        for (let i = 0; i < 9; i += 1) await api.post("/admin/events");
        const first = await api.get("/admin/events");
        expect(first.data.items).toHaveLength(12);
        expect(first.data.totalPages).toBe(2);
        const second = await api.get("/admin/events", { params: { page: 2 } });
        expect(second.data.items).toHaveLength(2);
        expect(second.data.page).toBe(2);
    });

    it("answers 404 for an unknown event", async () => {
        expect(await statusOf(api.get("/admin/events/nope"))).toBe(404);
    });
});

describe("admin events API: create, save, publish, cancel", () => {
    beforeEach(() => signIn(admin));

    it("creates an empty draft", async () => {
        const { data, status } = await api.post("/admin/events");
        expect(status).toBe(201);
        expect(data.event).toMatchObject({ status: "draft", title: "", tiers: [], capacity: 0 });
        const read = await api.get(`/admin/events/${data.event.id}`);
        expect(read.data.event.id).toBe(data.event.id);
    });

    it("PATCH saves details and tiers and keeps the status", async () => {
        const { data } = await api.post("/admin/events");
        const id = data.event.id;
        const tier = {
            id: "t1",
            name: "GA",
            type: "ga",
            price: 500,
            quantity: 40,
            sold: 999,
            salesStartAt: "2026-05-01T10:00:00+08:00",
            salesEndAt: "2026-05-30T10:00:00+08:00",
            benefits: ["Entry", " "],
        };
        const saved = await api.patch(`/admin/events/${id}`, {
            title: "  New Show ",
            acts: ["A", "B"],
            startsAt: "2026-06-01T20:00:00+08:00",
            gatesAt: "2026-06-01T19:00:00+08:00",
            venue: "The Basement",
            ageLimit: "All ages",
            photoId: "band",
            tiers: [tier],
        });
        expect(saved.data.event).toMatchObject({
            title: "New Show",
            acts: ["A", "B"],
            status: "draft",
            capacity: 40,
            sold: 0, // the client cannot set tickets sold
            venue: "The Basement",
        });
        expect(saved.data.event.tiers[0].benefits).toEqual(["Entry"]);
        expect(saved.data.event.photo.id).toBe("band");
    });

    it("PATCH saves sortOrder 1..n in the order of the tier list", async () => {
        const { data } = await api.post("/admin/events");
        const mk = (id) => ({ id, name: id, type: "ga", price: 100, quantity: 10 });
        const saved = await api.patch(`/admin/events/${data.event.id}`, {
            tiers: [mk("c"), mk("a"), mk("b")],
        });
        expect(saved.data.event.tiers.map((t) => [t.id, t.sortOrder])).toEqual([
            ["c", 1],
            ["a", 2],
            ["b", 3],
        ]);
    });

    it("PATCH refuses a blank title", async () => {
        const res = await api.patch("/admin/events/a4", { title: " " }).catch((e) => e.response);
        expect(res.status).toBe(422);
        expect(res.data.errors.title).toBeTruthy();
    });

    it("does not remove a tier that has sales", async () => {
        expect(await statusOf(api.patch("/admin/events/a1", { tiers: [] }))).toBe(409);
    });

    it("publish is blocked, with the problems, when the event is not ready", async () => {
        const { data } = await api.post("/admin/events");
        const res = await api
            .post(`/admin/events/${data.event.id}/publish`)
            .catch((e) => e.response);
        expect(res.status).toBe(422);
        expect(res.data.problems.length).toBeGreaterThan(0);
        expect(res.data.problems).toContain("Cover photo and credit");
        const read = await api.get(`/admin/events/${data.event.id}`);
        expect(read.data.event.status).toBe("draft");
    });

    it("publish puts a ready draft on sale", async () => {
        const { data } = await api.post("/admin/events/a4/publish");
        expect(data.event.status).toBe("on_sale");
        const list = await api.get("/admin/events", { params: { status: "on_sale" } });
        expect(list.data.total).toBe(4);
    });

    it("cancel sets the status and refunds the bookings", async () => {
        const { data } = await api.post("/admin/events/a1/cancel");
        expect(data.event.status).toBe("cancelled");
        expect(data.event.refunded).toBe(true);
        expect(data.refundedCount).toBe(9800);
        expect(await statusOf(api.post("/admin/events/a1/cancel"))).toBe(409);
        // A cancelled event cannot be changed or published.
        expect(await statusOf(api.patch("/admin/events/a1", { title: "x" }))).toBe(409);
        expect(await statusOf(api.post("/admin/events/a1/publish"))).toBe(409);
    });

    it("reset brings back the seeded events", async () => {
        await api.post("/admin/events/a1/cancel");
        resetEnvironment();
        await signIn(admin);
        const { data } = await api.get("/admin/events/a1");
        expect(data.event.status).toBe("on_sale");
    });
});

describe("admin events API: the Figma sample (EBS-45)", () => {
    beforeEach(() => signIn(admin));
    const patch = (id, body) =>
        api.patch(`/admin/events/${id}`, body, { validateStatus: () => true });

    it("seeds a1 with four tiers: Gold sold out and a Skybox you enquire about", async () => {
        const { data } = await api.get("/admin/events/a1");
        const tiers = data.event.tiers;
        expect(tiers.map((t) => [t.name, t.type])).toEqual([
            ["General admission", "ga"],
            ["VIP standing", "vip"],
            ["Gold", "vip"],
            ["Skybox", "enquire"],
        ]);
        expect(tiers[0]).toMatchObject({ price: 2500, quantity: 20000, sold: 14212 });
        expect(tiers[1]).toMatchObject({
            price: 12500,
            quantity: 1500,
            sold: 1462,
            ageRule: "7 and up · Under 12 with adult",
            releaseLabel: "Tier 1",
        });
        expect(tiers[1].benefits).toEqual([
            "Front pit",
            "Gate 1 lane",
            "VIP bar",
            "Soundcheck",
            "Merch pack",
        ]);
        expect(tiers[2]).toMatchObject({ price: 7800, quantity: 3494, sold: 3494 });
        expect(tiers[3]).toMatchObject({ price: null, quantity: null, boxes: 6, enquiries: 3 });
        expect(tiers[3].booked).toBe(4);
        expect(data.event).toMatchObject({
            headliner: "SB19",
            presentedBy: "Live Nation PH × 1Z Entertainment",
            weather: "Open-air",
            acts: ["Pablo", "Josh", "Stell", "Ken", "Justin"],
            goodToKnow: { idRequired: false, filmed: true, parking: true, pwd: true },
        });
    });

    it("keeps the Events list numbers for a1 (list totals, not the tier sums)", async () => {
        const { data } = await api.get("/admin/events/a1");
        expect(data.event).toMatchObject({ sold: 18420, capacity: 25000 });
    });

    it("saves the new event fields and returns them", async () => {
        const goodToKnow = { idRequired: true, filmed: false, parking: false, pwd: true };
        const saved = await patch("a4", {
            headliner: "Hollow Band",
            presentedBy: "Hollow Hall",
            description: "A night in the basement.",
            weather: "Indoor",
            goodToKnow,
            photoCredit: "Someone · CC BY 2.0",
            goLive: "2026-12-20T10:00:00+08:00",
            salesStartAt: "2026-12-10T10:00:00+08:00",
        });
        expect(saved.status).toBe(200);
        const { data } = await api.get("/admin/events/a4");
        expect(data.event).toMatchObject({
            headliner: "Hollow Band",
            presentedBy: "Hollow Hall",
            description: "A night in the basement.",
            weather: "Indoor",
            goodToKnow,
            photoCredit: "Someone · CC BY 2.0",
            goLive: "2026-12-20T10:00:00+08:00",
            salesStartAt: "2026-12-10T10:00:00+08:00",
        });
    });

    it("saves the tier age rule, release label and a Skybox without a price", async () => {
        const { data } = await api.get("/admin/events/a4");
        const tiers = [
            { ...data.event.tiers[0], ageRule: "18 and up", releaseLabel: "Tier 2" },
            { id: "box", name: "Skybox", type: "enquire", price: 5000, quantity: 9, boxes: 4 },
        ];
        const saved = await patch("a4", { tiers });
        expect(saved.status).toBe(200);
        expect(saved.data.event.tiers[0]).toMatchObject({
            ageRule: "18 and up",
            releaseLabel: "Tier 2",
        });
        expect(saved.data.event.tiers[1]).toMatchObject({
            type: "enquire",
            price: null,
            quantity: null,
            boxes: 4,
        });
    });
});

describe("admin events API: waitlist and visibility (EBS-21)", () => {
    beforeEach(() => signIn(admin));
    const patch = (id, body) =>
        api.patch(`/admin/events/${id}`, body, { validateStatus: () => true });

    it("seeds public events and tiers without a waitlist, except the VIP tier on a1", async () => {
        const { data } = await api.get("/admin/events/a1");
        expect(data.event.visibility).toBe("public");
        expect(data.event.tiers.map((tier) => tier.waitlist)).toEqual([false, true, false, false]);
        const other = await api.get("/admin/events/a2");
        expect(other.data.event.tiers.every((tier) => tier.waitlist === false)).toBe(true);
    });

    it("saves a tier waitlist and returns it again", async () => {
        const { data } = await api.get("/admin/events/a1");
        const tiers = data.event.tiers.map((tier, i) => ({ ...tier, waitlist: i === 0 }));
        const saved = await patch("a1", { tiers });
        expect(saved.status).toBe(200);
        expect(saved.data.event.tiers.map((t) => t.waitlist)).toEqual([true, false, false, false]);
        const read = await api.get("/admin/events/a1");
        expect(read.data.event.tiers.map((t) => t.waitlist)).toEqual([true, false, false, false]);
    });

    it("saves Unlisted and Public", async () => {
        expect((await patch("a1", { visibility: "unlisted" })).data.event.visibility).toBe(
            "unlisted",
        );
        expect((await api.get("/admin/events/a1")).data.event.visibility).toBe("unlisted");
        expect((await patch("a1", { visibility: "public" })).data.event.visibility).toBe("public");
    });

    it("answers 422 to any other visibility", async () => {
        const response = await patch("a1", { visibility: "secret" });
        expect(response.status).toBe(422);
        expect(response.data.errors.visibility).toBeTruthy();
        expect((await api.get("/admin/events/a1")).data.event.visibility).toBe("public");
    });

    it("answers 409 when an unlisted event is asked to be the pick", async () => {
        expect((await patch("a1", { visibility: "unlisted", pick: true })).status).toBe(409);
        await patch("a1", { visibility: "unlisted" });
        expect((await patch("a1", { pick: true })).status).toBe(409);
    });

    it("an event that becomes unlisted loses the pick", async () => {
        expect((await api.get("/admin/events/a2")).data.event.pick).toBe(true);
        await patch("a2", { visibility: "unlisted" });
        expect((await api.get("/admin/events/a2")).data.event.pick).toBe(false);
        expect((await api.get("/admin/events/pick")).data.event).toBeNull();
    });
});
