import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
// The server refuses to move a start into the past, so a past event is made by letting the clock
// run on: the mock reads "now" when it answers.
const DAY = 24 * 60 * 60 * 1000;
const letTimePass = (days) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + days * DAY);
};
afterEach(() => vi.useRealTimers());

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

    it("refuses a draft and a past event with 422 `pick`, a cancelled event with 409", async () => {
        const message = "Only a published, listed event that has not started can be the pick.";
        const draft = await pick("a4").catch((e) => e);
        expect(draft.response.status).toBe(422);
        expect(draft.response.data.errors.pick).toBe(message);
        const cancelled = await pick("a5").catch((e) => e);
        expect(cancelled.response.status).toBe(409);
        expect(cancelled.response.data.message).toBe("A cancelled event cannot be changed.");
        letTimePass(60);
        expect((await stored("a1")).status).toBe("past");
        expect(await statusOf(pick("a1"))).toBe(422);
        // A refused request gives nobody the pick.
        expect((await stored("a1")).pick).toBe(false);
    });

    it("cancelling the picked event removes the pick", async () => {
        await api.post("/admin/events/a2/cancel");
        expect((await stored("a2")).pick).toBe(false);
        expect(await adminPick()).toBeNull();
        expect(await publicPick()).toBeNull();
    });

    it("an event that is past no longer counts as the pick", async () => {
        await adminPick(); // the events are made now; the clock moves after
        letTimePass(60);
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
