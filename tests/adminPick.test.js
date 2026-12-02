import { beforeEach, describe, expect, it } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { resetEnvironment } from "./helpers.js";

const admin = mockUsers[1];

const statusOf = (promise) =>
    promise.then(
        (response) => response.status,
        (error) => error.response.status,
    );
const adminPick = async () => (await api.get("/admin/events/pick")).data.event;
const publicPick = async () => (await api.get("/events/pick")).data.event;
const pick = (id, value = true) => api.patch(`/admin/events/${id}`, { pick: value });
const stored = async (id) => (await api.get(`/admin/events/${id}`)).data.event;
const yesterday = () => new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

beforeEach(async () => {
    resetEnvironment();
    await api.post("/auth/sign-in", { email: admin.email, password: MOCK_PASSWORD });
});

describe("Pick of the week: admin mock API", () => {
    it("starts with BINI as the pick", async () => {
        expect(await adminPick()).toEqual({ id: "a2", title: "BINI" });
        expect((await stored("a2")).pick).toBe(true);
        expect((await stored("a1")).pick).toBe(false);
    });

    it("is for administrators only", async () => {
        await api.post("/auth/sign-out");
        expect(await statusOf(api.get("/admin/events/pick"))).toBe(401);
        await api.post("/auth/sign-in", {
            email: mockUsers[0].email,
            password: MOCK_PASSWORD,
        });
        expect(await statusOf(api.get("/admin/events/pick"))).toBe(403);
    });

    it("keeps one pick at a time: picking a1 takes it from a2", async () => {
        expect(await statusOf(pick("a1"))).toBe(200);
        expect((await stored("a1")).pick).toBe(true);
        expect((await stored("a2")).pick).toBe(false);
        expect(await adminPick()).toEqual({ id: "a1", title: "SB19 · Wakas at Simula" });
    });

    it("switching the highlight off leaves nobody picked", async () => {
        await pick("a2", false);
        expect(await adminPick()).toBeNull();
        expect(await publicPick()).toBeNull();
    });

    it("refuses a draft, a cancelled event and a past event with 409", async () => {
        const message = "Only a published event that is not past can be the Pick of the week.";
        for (const id of ["a4", "a5"]) {
            const error = await pick(id).catch((e) => e);
            expect(error.response.status).toBe(409);
            expect(error.response.data.message).toBe(message);
        }
        await api.patch("/admin/events/a1", { startsAt: yesterday(), gatesAt: yesterday() });
        expect((await stored("a1")).status).toBe("past");
        expect(await statusOf(pick("a1"))).toBe(409);
        // A refused request changes nothing.
        expect(await adminPick()).toEqual({ id: "a2", title: "BINI" });
    });

    it("cancelling the picked event removes the pick", async () => {
        await api.post("/admin/events/a2/cancel");
        expect((await stored("a2")).pick).toBe(false);
        expect(await adminPick()).toBeNull();
        expect(await publicPick()).toBeNull();
    });

    it("an event that is past no longer counts as the pick", async () => {
        await api.patch("/admin/events/a2", { startsAt: yesterday(), gatesAt: yesterday() });
        expect(await adminPick()).toBeNull();
        expect((await stored("a2")).pick).toBe(false);
    });

    it("a draft event never shows as the pick", async () => {
        const { data } = await api.post("/admin/events");
        expect(data.event.pick).toBe(false);
    });
});

describe("Pick of the week: the public API follows the admin pick", () => {
    it("shows BINI first, then follows a change", async () => {
        expect((await publicPick()).id).toBe("2");
        await pick("a1");
        const event = await publicPick();
        expect(event.id).toBe("1");
        expect(event.pick).toBe(true);
    });

    it("puts the picked event first in the listing, page 1", async () => {
        await pick("a3");
        const { data } = await api.get("/events/search", { params: { page: 1 } });
        expect(data.items[0].id).toBe("10");
        expect(data.items[0].pick).toBe(true);
        expect(data.items.filter((event) => event.pick)).toHaveLength(1);
    });

    it("resetMockServer restores BINI", async () => {
        await pick("a1");
        resetEnvironment();
        await api.post("/auth/sign-in", { email: admin.email, password: MOCK_PASSWORD });
        expect((await publicPick()).id).toBe("2");
    });
});
