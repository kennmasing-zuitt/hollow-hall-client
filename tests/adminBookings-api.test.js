import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { CSV_COLUMNS } from "../src/mods/admin-bookings/lib/adminBookings.js";
import { resetEnvironment } from "./helpers.js";

const signIn = (user) => api.post("/auth/sign-in", { email: user.email, password: MOCK_PASSWORD });
const signInAdmin = () => signIn(mockUsers[1]);
const list = async (params = {}) =>
    (await api.get("/admin/bookings", { params, validateStatus: () => true })).data;
const refs = (data) => data.items.map((item) => item.ref);

beforeEach(() => {
    resetEnvironment();
    // Noon in Manila, so "today" has the same meaning all day.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T04:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("GET /admin/bookings", () => {
    it("answers 401 when signed out and 403 to a customer", async () => {
        const out = await api.get("/admin/bookings", { validateStatus: () => true });
        expect(out.status).toBe(401);

        await signIn(mockUsers[0]);
        const customer = await api.get("/admin/bookings", { validateStatus: () => true });
        expect(customer.status).toBe(403);
        const one = await api.get("/admin/bookings/HHB-260418-0731", {
            validateStatus: () => true,
        });
        expect(one.status).toBe(403);
    });

    it("returns every buyer's bookings, 12 a page, newest first", async () => {
        await signInAdmin();
        // 30 seeded bookings, and the Figma sample's 7 rows (one replaces a seed): 37.
        const first = await list({ date: "all" });
        expect(first).toMatchObject({ page: 1, pageSize: 12, total: 37, totalPages: 4 });
        expect(first.items).toHaveLength(12);
        const second = await list({ date: "all", page: 2 });
        expect(second.items).toHaveLength(12);
        const third = await list({ date: "all", page: 3 });
        expect(third.items).toHaveLength(12);
        const fourth = await list({ date: "all", page: 4 });
        expect(fourth.items).toHaveLength(1);

        const all = [...first.items, ...second.items, ...third.items, ...fourth.items];
        const times = all.map((item) => Date.parse(item.createdAt));
        expect(times).toEqual([...times].sort((a, b) => b - a));
        // The admin's own booking and the customer's are both there.
        expect(all.map((item) => item.email)).toContain("admin@example.com");
        expect(all.map((item) => item.email)).toContain("kenneth@example.com");
    });

    it("keeps the page inside the range", async () => {
        await signInAdmin();
        expect((await list({ date: "all", page: 99 })).page).toBe(4);
        expect((await list({ date: "all", page: "x" })).page).toBe(1);
    });

    it("gives each item the fields the page needs", async () => {
        await signInAdmin();
        const { items } = await list({ q: "HHB-261202-1204", date: "all" });
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            ref: "HHB-261202-1204",
            status: "confirmed",
            name: "Andrea Santos",
            email: "andrea.s@example.com",
            event: { id: "1", title: "WAKAS AT SIMULA" },
            tier: { vip: true },
            qty: 2,
        });
        expect(items[0].total).toBeGreaterThan(0);
        expect(items[0].payment).toMatchObject({ method: "GCash", ref: "1204 1202" });
        expect(items[0]).not.toHaveProperty("userId");
        expect(items[0]).not.toHaveProperty("qrCode");
    });

    it("searches by reference, email or name, ignoring case and spaces", async () => {
        await signInAdmin();
        const any = (q) => list({ q, date: "all" });
        expect(refs(await any("hb-261202-1204"))).toEqual(["HHB-261202-1204"]);
        expect(refs(await any("  PAOLO.LIM@example.com "))).toContain("HHB-261202-1177");
        expect(refs(await any("miguel reyes"))).toContain("HHB-261202-1189");
        expect(refs(await any("Mercado"))).toEqual(["HHB-261112-0766"]);
        expect((await any("nobody@nowhere")).total).toBe(0);
    });

    it("filters by status", async () => {
        await signInAdmin();
        for (const status of [
            "confirmed",
            "pending",
            "failed",
            "cancelled",
            "message",
            "enquiry",
        ]) {
            const data = await list({ status, date: "all" });
            expect(data.total).toBeGreaterThan(0);
            expect(data.items.every((item) => item.status === status)).toBe(true);
        }
    });

    it("keeps a pending booking pending when only the organiser looks at it", async () => {
        await signInAdmin();
        vi.setSystemTime(new Date("2026-12-02T05:00:00Z"));
        const data = await list({ status: "pending", date: "all" });
        expect(refs(data)).toContain("HHB-261202-1177");
        expect(refs(data)).toContain("HHB-260418-0915");
    });

    it("filters by event and lists the events that have bookings", async () => {
        await signInAdmin();
        const data = await list({ event: "4", date: "all" });
        expect(data.total).toBeGreaterThan(0);
        expect(data.items.every((item) => item.event.id === "4")).toBe(true);
        expect(data.events.map((event) => event.id)).toEqual(
            expect.arrayContaining(["1", "2", "3", "4", "5", "6", "7", "past-1", "past-2"]),
        );
        expect(data.events.find((event) => event.id === "4").title).toBe(
            "Comedy Manila: Open Late",
        );
        expect((await list({ event: "no-such-event", date: "all" })).total).toBe(0);
    });

    it("filters by date against the demo clock (Apr 2 2026, Manila)", async () => {
        await signInAdmin();
        // The fake clock says Dec 2026, but the list counts days from the Figma sample's day.
        const today = await list({ date: "today" });
        const week = await list({ date: "7d" });
        const month = await list({ date: "30d" });
        const any = await list({ date: "all" });

        expect(today.total).toBe(0);
        expect(week.total).toBe(7);
        expect(month.total).toBe(7);
        expect(any.total).toBe(37);
        // Mar 30 is inside the last 7 days (Mar 27 to Apr 2).
        expect(refs(week)).toContain("HHB-260509-0112");
    });

    it("gives the Figma sample, newest first, as the last 7 days", async () => {
        await signInAdmin();
        const data = await list({ date: "7d" });
        expect(refs(data)).toEqual([
            "HHB-260418-0731",
            "HHB-260418-0730",
            "HHE-260418-0093",
            "HHB-260419-1188",
            "HHB-260430-0042",
            "HHB-260418-0712",
            "HHB-260509-0112",
        ]);
        expect(data.items.map((item) => item.status)).toEqual([
            "message",
            "confirmed",
            "enquiry",
            "confirmed",
            "confirmed",
            "pending",
            "cancelled",
        ]);
        expect(data.items[0].event.title).toBe("SB19 · Wakas at Simula");
        expect(data.items[2]).toMatchObject({ qty: 6, tier: { name: "Skybox" } });
        expect(data.items[6].total).toBe(5000);
    });

    it("returns the all-time total and what needs a reply, whatever the filters", async () => {
        await signInAdmin();
        for (const params of [{ date: "7d" }, { date: "all", q: "zzzz" }, { status: "failed" }]) {
            const data = await list(params);
            expect(data.allTotal).toBe(2418);
            expect(data.needsReply).toEqual({ message: 1, enquiry: 1 });
        }
    });

    it("combines search, event, date and status", async () => {
        await signInAdmin();
        const data = await list({ event: "1", status: "confirmed", date: "all", q: "example" });
        expect(data.total).toBeGreaterThan(0);
        for (const item of data.items) {
            expect(item.event.id).toBe("1");
            expect(item.status).toBe("confirmed");
        }
        expect(refs(await list({ event: "1", status: "failed", date: "all" }))).toEqual([]);
        expect(refs(await list({ event: "7", status: "confirmed", date: "7d" }))).toEqual([
            "HHB-260418-0730",
        ]);
    });
});

describe("GET /admin/bookings/:ref", () => {
    it("returns one booking, whoever bought it", async () => {
        await signInAdmin();
        const { data } = await api.get("/admin/bookings/HHB-260418-0731");
        expect(data.booking).toMatchObject({
            ref: "HHB-260418-0731",
            name: "Kenneth Masing",
            email: "kenneth@example.com",
        });
    });

    it("returns a Figma sample row that is not in the booking store", async () => {
        await signInAdmin();
        const { data } = await api.get("/admin/bookings/HHB-260418-0730");
        expect(data.booking).toMatchObject({ name: "Andrea Santos", qty: 2, total: 25000 });
    });

    it("answers 404 for a reference that does not exist", async () => {
        await signInAdmin();
        const res = await api.get("/admin/bookings/HHB-000000-0000", {
            validateStatus: () => true,
        });
        expect(res.status).toBe(404);
    });
});

describe("GET /admin/bookings/export (EBS-21)", () => {
    const exportCsv = (params = {}) =>
        api.get("/admin/bookings/export", { params, validateStatus: () => true });
    // The booking rows, without the header.
    const dataRows = (response) => response.data.trim().split("\r\n").slice(1);

    it("answers 401 when signed out and 403 to a customer", async () => {
        expect((await exportCsv()).status).toBe(401);
        await signIn(mockUsers[0]);
        expect((await exportCsv()).status).toBe(403);
    });

    it("returns every booking, not one page", async () => {
        await signInAdmin();
        const response = await exportCsv();
        expect(response.status).toBe(200);
        expect(dataRows(response).length).toBe((await list({ date: "all" })).total);
        expect(dataRows(response).length).toBeGreaterThan(12);
        expect(response.data.split("\r\n")[0]).toBe(CSV_COLUMNS.join(","));
    });

    it("follows the search and the filters", async () => {
        await signInAdmin();
        const found = await exportCsv({ q: "hb-261202-1204", date: "all" });
        expect(dataRows(found)).toHaveLength(1);
        expect(found.data).toContain("HHB-261202-1204");

        const failed = await exportCsv({ status: "failed", date: "all" });
        const expected = (await list({ status: "failed", date: "all" })).total;
        expect(dataRows(failed)).toHaveLength(expected);
        expect(dataRows(failed).every((row) => row.includes(",Failed,"))).toBe(true);

        const event = await exportCsv({ event: "4", date: "all" });
        expect(dataRows(event)).toHaveLength((await list({ event: "4", date: "all" })).total);

        expect(dataRows(await exportCsv({ date: "7d" }))).toHaveLength(7);
        expect(dataRows(await exportCsv({ date: "today" }))).toHaveLength(0);
        expect(dataRows(await exportCsv({ q: "nobody@nowhere" }))).toHaveLength(0);
    });

    it("has no payment details, user ids, passwords or tokens", async () => {
        await signInAdmin();
        const { data } = await exportCsv();
        expect(data).not.toContain("GCash");
        expect(data).not.toContain("1204 1202");
        expect(data.toLowerCase()).not.toContain("password");
        expect(data.toLowerCase()).not.toContain("token");
        expect(data).not.toMatch(/guest-\d/);
    });

    it("does not clash with the booking details route", async () => {
        await signInAdmin();
        const one = await api.get("/admin/bookings/HHB-260418-0731", {
            validateStatus: () => true,
        });
        expect(one.status).toBe(200);
    });
});
