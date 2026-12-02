import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { CSV_COLUMNS } from "../src/utils/adminBookings.js";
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
        const one = await api.get("/admin/bookings/HB-260418-0731", { validateStatus: () => true });
        expect(one.status).toBe(403);
    });

    it("returns every buyer's bookings, 12 a page, newest first", async () => {
        await signInAdmin();
        const first = await list();
        expect(first).toMatchObject({ page: 1, pageSize: 12, total: 31, totalPages: 3 });
        expect(first.items).toHaveLength(12);
        const second = await list({ page: 2 });
        expect(second.items).toHaveLength(12);
        const third = await list({ page: 3 });
        expect(third.items).toHaveLength(7);

        const all = [...first.items, ...second.items, ...third.items];
        const times = all.map((item) => Date.parse(item.createdAt));
        expect(times).toEqual([...times].sort((a, b) => b - a));
        // The admin's own booking and the customer's are both there.
        expect(all.map((item) => item.email)).toContain("admin@example.com");
        expect(all.map((item) => item.email)).toContain("kenneth.masing@example.com");
    });

    it("keeps the page inside the range", async () => {
        await signInAdmin();
        expect((await list({ page: 99 })).page).toBe(3);
        expect((await list({ page: "x" })).page).toBe(1);
    });

    it("gives each item the fields the page needs", async () => {
        await signInAdmin();
        const { items } = await list({ q: "HB-261202-1204" });
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            ref: "HB-261202-1204",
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
        expect(refs(await list({ q: "hb-261202-1204" }))).toEqual(["HB-261202-1204"]);
        expect(refs(await list({ q: "  PAOLO.LIM@example.com " }))).toEqual(["HB-261202-1177"]);
        expect(refs(await list({ q: "miguel reyes" }))).toEqual(["HB-261202-1189"]);
        expect(refs(await list({ q: "Mercado" }))).toEqual(["HB-261112-0766"]);
        expect((await list({ q: "nobody@nowhere" })).total).toBe(0);
    });

    it("filters by status", async () => {
        await signInAdmin();
        for (const status of ["confirmed", "pending", "failed", "cancelled"]) {
            const data = await list({ status });
            expect(data.total).toBeGreaterThan(0);
            expect(data.items.every((item) => item.status === status)).toBe(true);
        }
    });

    it("keeps a pending booking pending when only the organiser looks at it", async () => {
        await signInAdmin();
        vi.setSystemTime(new Date("2026-12-02T05:00:00Z"));
        const data = await list({ status: "pending" });
        expect(refs(data)).toContain("HB-261202-1177");
        expect(refs(data)).toContain("HB-260418-0915");
    });

    it("filters by event and lists the events that have bookings", async () => {
        await signInAdmin();
        const data = await list({ event: "4" });
        expect(data.total).toBeGreaterThan(0);
        expect(data.items.every((item) => item.event.id === "4")).toBe(true);
        expect(data.events.map((event) => event.id)).toEqual(
            expect.arrayContaining(["1", "2", "3", "4", "5", "6", "past-1", "past-2"]),
        );
        expect(data.events.find((event) => event.id === "4").title).toBe(
            "Comedy Manila: Open Late",
        );
        expect((await list({ event: "no-such-event" })).total).toBe(0);
    });

    it("filters by date: today, last 7 days, last 30 days", async () => {
        await signInAdmin();
        const today = await list({ date: "today" });
        const week = await list({ date: "7d" });
        const month = await list({ date: "30d" });
        const any = await list();

        expect(today.total).toBeGreaterThan(0);
        expect(today.total).toBeLessThan(week.total);
        expect(week.total).toBeLessThan(month.total);
        expect(month.total).toBeLessThan(any.total);
        // Booked 45 days ago: only "any time" has it.
        expect(refs(await list({ q: "HB-261018-0603" }))).toHaveLength(1);
        expect(refs(await list({ q: "HB-261018-0603", date: "30d" }))).toEqual([]);
        // Booked two days ago (Nov 30): in 7 days, not today.
        expect(refs(await list({ q: "HB-261130-1051", date: "7d" }))).toHaveLength(1);
        expect(refs(await list({ q: "HB-261130-1051", date: "today" }))).toEqual([]);
    });

    it("combines search, event, date and status", async () => {
        await signInAdmin();
        const data = await list({ event: "1", status: "confirmed", date: "30d", q: "example" });
        expect(data.total).toBeGreaterThan(0);
        for (const item of data.items) {
            expect(item.event.id).toBe("1");
            expect(item.status).toBe("confirmed");
        }
        expect(refs(await list({ event: "1", status: "failed" }))).toEqual([]);
    });
});

describe("GET /admin/bookings/:ref", () => {
    it("returns one booking, whoever bought it", async () => {
        await signInAdmin();
        const { data } = await api.get("/admin/bookings/HB-260418-0731");
        expect(data.booking).toMatchObject({
            ref: "HB-260418-0731",
            name: "Kenneth Masing",
            email: "kenneth.masing@example.com",
        });
    });

    it("answers 404 for a reference that does not exist", async () => {
        await signInAdmin();
        const res = await api.get("/admin/bookings/HB-000000-0000", { validateStatus: () => true });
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
        expect(dataRows(response).length).toBe((await list()).total);
        expect(dataRows(response).length).toBeGreaterThan(12);
        expect(response.data.split("\r\n")[0]).toBe(CSV_COLUMNS.join(","));
    });

    it("follows the search and the filters", async () => {
        await signInAdmin();
        const found = await exportCsv({ q: "hb-261202-1204" });
        expect(dataRows(found)).toHaveLength(1);
        expect(found.data).toContain("HB-261202-1204");

        const failed = await exportCsv({ status: "failed" });
        const expected = (await list({ status: "failed" })).total;
        expect(dataRows(failed)).toHaveLength(expected);
        expect(dataRows(failed).every((row) => row.includes(",Failed,"))).toBe(true);

        const event = await exportCsv({ event: "4" });
        expect(dataRows(event)).toHaveLength((await list({ event: "4" })).total);

        expect(dataRows(await exportCsv({ date: "today" }))).toHaveLength(
            (await list({ date: "today" })).total,
        );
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
        const one = await api.get("/admin/bookings/HB-260418-0731", { validateStatus: () => true });
        expect(one.status).toBe(200);
    });
});
