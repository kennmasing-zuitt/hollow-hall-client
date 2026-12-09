import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { EXPORT_MAX_BOOKINGS, exportAdminBookings } from "../src/mocks/adminBookings.js";
import { createBooking } from "../src/mocks/bookings.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { CSV_COLUMNS } from "../src/mods/admin-bookings/lib/adminBookings.js";
import { resetEnvironment } from "./helpers.js";

// The mock handlers must match hollow-hall-server v1.3.0 (src/mods/bookings/rest/v1,
// service/reads.ts): 12 a page, newest first, last-page clamp, `q` ignored, 404 for a malformed
// reference, 422 for a bad status/date/page, the 12-column export with one row per order line.
const signIn = (user) => api.post("/auth/sign-in", { email: user.email, password: MOCK_PASSWORD });
const signInAdmin = () => signIn(mockUsers[1]);
const get = (path, params = {}) => api.get(path, { params, validateStatus: () => true });
const list = async (params = {}) => (await get("/admin/bookings", params)).data;
const refs = (data) => data.items.map((item) => item.ref);

beforeEach(() => {
    resetEnvironment();
    // Noon in Manila, so "today" has the same meaning all day (the suite pins the clock too).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T04:00:00Z"));
});
afterEach(() => vi.useRealTimers());

// A booking of two tiers (2 GA + 1 VIP), made like the payment server makes one.
function twoTierBooking() {
    return createBooking({
        hold: {
            event: { id: "1" },
            tier: { id: "ga" },
            qty: 3,
            total: 17500,
            items: [
                { tierId: "ga", qty: 2 },
                { tierId: "vip", qty: 1 },
            ],
        },
        userId: mockUsers[0].id,
        status: "confirmed",
    });
}

describe("GET /admin/bookings", () => {
    it("answers 401 when signed out and 403 to a customer", async () => {
        expect((await get("/admin/bookings")).status).toBe(401);

        await signIn(mockUsers[0]);
        expect((await get("/admin/bookings")).status).toBe(403);
        expect((await get("/admin/bookings/HHB-260418-0731")).status).toBe(403);
        expect((await get("/admin/bookings/export")).status).toBe(403);
    });

    it("returns every buyer's bookings, 12 a page, newest first", async () => {
        await signInAdmin();
        const first = await list({ date: "all" });
        expect(first).toMatchObject({ page: 1, pageSize: 12, total: 31, allTotal: 31 });
        expect(first.totalPages).toBe(3);
        const second = await list({ date: "all", page: 2 });
        const third = await list({ date: "all", page: 3 });
        expect([first.items.length, second.items.length, third.items.length]).toEqual([12, 12, 7]);

        const all = [...first.items, ...second.items, ...third.items];
        const times = all.map((item) => Date.parse(item.createdAt));
        expect(times).toEqual([...times].sort((a, b) => b - a));
        expect(new Set(refs({ items: all })).size).toBe(31);
        // The admin's own booking and a customer's are both there.
        expect(all.map((item) => item.email)).toContain("admin@example.com");
        expect(all.map((item) => item.email)).toContain("kenneth@example.com");
    });

    it("keeps the page inside the range", async () => {
        await signInAdmin();
        const last = await list({ date: "all", page: 99 });
        expect(last.page).toBe(3);
        expect(refs(last)).toEqual(refs(await list({ date: "all", page: 3 })));
    });

    it("gives each item the fields the page needs, with every tier line", async () => {
        await signInAdmin();
        const { items } = await list({ date: "all" });
        const row = items.find((item) => item.ref === "HHB-261202-1204");
        expect(row).toMatchObject({
            status: "confirmed",
            name: "Andrea Santos",
            email: "andrea.s@example.com",
            event: { id: "1", title: "WAKAS AT SIMULA" },
            tier: { vip: true },
            qty: 2,
        });
        expect(row.total).toBeGreaterThan(0);
        expect(row.items).toHaveLength(1);
        expect(row.items[0]).toMatchObject({ type: "vip", qty: 2 });
        expect(Object.keys(row.items[0]).sort()).toEqual([
            "inclusions",
            "lineTotal",
            "name",
            "qty",
            "tierId",
            "type",
            "unitPrice",
        ]);
        expect(row.payment).toMatchObject({ method: "GCash", ref: "1204 1202" });
        expect(row).not.toHaveProperty("userId");
        expect(row).not.toHaveProperty("qrCode");
        expect(row).not.toHaveProperty("needsReply");
    });

    it("lists a two-tier booking with both lines", async () => {
        await signInAdmin();
        const booking = twoTierBooking();
        const row = (await list({ date: "all" })).items.find((item) => item.ref === booking.ref);
        expect(row.items.map((line) => [line.type, line.qty])).toEqual([
            ["ga", 2],
            ["vip", 1],
        ]);
        expect(row.items[0].name).toBe("General admission");
        expect(row.qty).toBe(3);
        expect(booking.ref).toMatch(/^HHB-\d{6}-\d{4,}$/);
    });

    it("has no text search: q is ignored", async () => {
        await signInAdmin();
        const plain = await list({ date: "all" });
        const searched = await list({ date: "all", q: "nobody@nowhere" });
        expect(searched.total).toBe(plain.total);
        expect(refs(searched)).toEqual(refs(plain));
    });

    it("filters by the four statuses", async () => {
        await signInAdmin();
        for (const status of ["confirmed", "pending", "failed", "cancelled"]) {
            const data = await list({ status, date: "all" });
            expect(data.total).toBeGreaterThan(0);
            expect(data.items.every((item) => item.status === status)).toBe(true);
        }
    });

    it("refuses Message and Enquiry: they are not booking statuses", async () => {
        await signInAdmin();
        for (const status of ["message", "enquiry"]) {
            const res = await get("/admin/bookings", { status });
            expect(res.status).toBe(422);
            expect(res.data.errors.status).toBe("Choose a valid status.");
        }
    });

    it("filters by event and lists the events that have bookings", async () => {
        await signInAdmin();
        const data = await list({ event: "4", date: "all" });
        expect(data.total).toBeGreaterThan(0);
        expect(data.items.every((item) => item.event.id === "4")).toBe(true);
        expect(data.events.map((event) => event.id)).toEqual(
            expect.arrayContaining(["1", "2", "3", "4", "5", "6", "past-1", "past-2"]),
        );
        expect(data.events.find((event) => event.id === "4").title).toBe(
            "Comedy Manila: Open Late",
        );
        expect((await list({ event: "no-such-event", date: "all" })).total).toBe(0);
    });

    it("filters by date against the real clock (Manila days)", async () => {
        await signInAdmin();
        const today = await list({ date: "today" });
        const week = await list({ date: "7d" });
        const month = await list({ date: "30d" });
        const any = await list({ date: "all" });
        expect(today.total).toBe(13);
        expect(week.total).toBe(20);
        expect(month.total).toBe(29);
        expect(any.total).toBe(31);
        // Matching counts move with the filters, the all-time total does not.
        for (const data of [today, week, month, any]) expect(data.allTotal).toBe(31);
    });

    it("reads a missing or empty filter as not set, and date as all", async () => {
        await signInAdmin();
        const all = await list({ date: "all" });
        expect((await list({})).total).toBe(all.total);
        expect((await list({ event: "", status: "", date: "", page: "" })).total).toBe(all.total);
    });

    it("answers 422 with the server's sentences for a bad status, date or page", async () => {
        await signInAdmin();
        const cases = [
            [{ status: "nope" }, "status", "Choose a valid status."],
            [{ date: "x" }, "date", "Choose a valid date range."],
            [{ page: 0 }, "page", "Page must be 1 or more."],
            [{ page: "x" }, "page", "Page must be a whole number."],
            [{ page: 1.5 }, "page", "Page must be a whole number."],
            [{ page: 100001 }, "page", "Page is too large."],
        ];
        for (const [params, field, text] of cases) {
            const res = await get("/admin/bookings", params);
            expect(res.status).toBe(422);
            expect(res.data.message).toBe("Check the highlighted fields.");
            expect(res.data.errors[field]).toBe(text);
        }
    });

    it("combines event, date and status", async () => {
        await signInAdmin();
        const data = await list({ event: "1", status: "confirmed", date: "all" });
        expect(data.total).toBeGreaterThan(0);
        for (const item of data.items) {
            expect(item.event.id).toBe("1");
            expect(item.status).toBe("confirmed");
        }
        expect(refs(await list({ event: "1", status: "failed", date: "all" }))).toEqual([]);
    });
});

describe("GET /admin/bookings/:ref", () => {
    it("returns one booking, whoever bought it, with its lines and refund", async () => {
        await signInAdmin();
        const { data } = await api.get("/admin/bookings/HHB-260418-0731");
        expect(data.booking).toMatchObject({
            ref: "HHB-260418-0731",
            name: "Kenneth Masing",
            email: "kenneth@example.com",
        });
        expect(data.booking.items).toHaveLength(1);
        expect(data.booking).toHaveProperty("refund");
        expect(data.booking).not.toHaveProperty("qrCode");
    });

    it("returns both lines of a two-tier booking", async () => {
        await signInAdmin();
        const booking = twoTierBooking();
        const { data } = await api.get(`/admin/bookings/${booking.ref}`);
        expect(data.booking.items.map((line) => line.qty)).toEqual([2, 1]);
    });

    it("answers 404 for an unknown or malformed reference", async () => {
        await signInAdmin();
        for (const ref of ["HHB-000000-0000", "HHB-1", "nope"]) {
            const res = await get(`/admin/bookings/${ref}`);
            expect(res.status).toBe(404);
            expect(res.data.message).toBe("Booking not found.");
        }
    });
});

describe("GET /admin/bookings/export", () => {
    const exportCsv = (params = {}) => get("/admin/bookings/export", params);
    // The booking rows, without the header.
    const dataRows = (response) => response.data.trim().split("\r\n").slice(1);

    it("answers 401 when signed out and 403 to a customer", async () => {
        expect((await exportCsv()).status).toBe(401);
        await signIn(mockUsers[0]);
        expect((await exportCsv()).status).toBe(403);
    });

    it("returns every booking, not one page, with the server's 12 columns", async () => {
        await signInAdmin();
        const response = await exportCsv({ date: "all" });
        expect(response.status).toBe(200);
        expect(dataRows(response).length).toBe((await list({ date: "all" })).total);
        expect(dataRows(response).length).toBeGreaterThan(12);
        expect(response.data.split("\r\n")[0]).toBe(CSV_COLUMNS.join(","));
        expect(CSV_COLUMNS).toHaveLength(12);
    });

    it("writes one row per order line, with the booking total on the first line only", async () => {
        await signInAdmin();
        const booking = twoTierBooking();
        const rows = dataRows(await exportCsv({ date: "all" })).filter((row) =>
            row.startsWith(booking.ref),
        );
        expect(rows).toHaveLength(2);
        const cells = rows.map((row) => row.split(","));
        expect(cells[0][9]).toBe("17500");
        expect(cells[1][9]).toBe("");
        expect(cells[0][6]).toBe("2");
        expect(cells[1][6]).toBe("1");
    });

    it("follows the filters, and ignores q", async () => {
        await signInAdmin();
        const failed = await exportCsv({ status: "failed", date: "all" });
        const expected = (await list({ status: "failed", date: "all" })).total;
        expect(dataRows(failed)).toHaveLength(expected);
        expect(dataRows(failed).every((row) => row.includes(",Failed,"))).toBe(true);

        const event = await exportCsv({ event: "4", date: "all" });
        expect(dataRows(event)).toHaveLength((await list({ event: "4", date: "all" })).total);

        expect(dataRows(await exportCsv({ date: "7d" }))).toHaveLength(20);
        expect(dataRows(await exportCsv({ date: "today" }))).toHaveLength(13);
        expect(dataRows(await exportCsv({ date: "all", q: "nobody@nowhere" }))).toHaveLength(31);
    });

    it("has no payment details, user ids, passwords, tokens or QR text", async () => {
        await signInAdmin();
        const { data } = await exportCsv({ date: "all" });
        expect(data).not.toContain("GCash");
        expect(data).not.toContain("1204 1202");
        expect(data.toLowerCase()).not.toContain("password");
        expect(data.toLowerCase()).not.toContain("token");
        expect(data.toLowerCase()).not.toContain("qr");
        expect(data).not.toContain("HHB1:");
        expect(data).not.toMatch(/guest-\d/);
    });

    it("answers 422 for a bad filter", async () => {
        await signInAdmin();
        const bad = await exportCsv({ status: "nope" });
        expect(bad.status).toBe(422);
        expect(bad.data.errors.status).toBe("Choose a valid status.");
    });

    it("answers 422 above the 10,000 bookings limit, in the server's words", () => {
        expect(EXPORT_MAX_BOOKINGS).toBe(10000);
        expect(exportAdminBookings({ date: "all" })[0]).toBe(200);
        const [status, body] = exportAdminBookings({ date: "all" }, 5);
        expect(status).toBe(422);
        expect(body.message).toBe("Too many bookings to export. Narrow the filters.");
        expect(body.errors._).toBe(body.message);
    });

    it("does not clash with the booking details route", async () => {
        await signInAdmin();
        const one = await get("/admin/bookings/HHB-260418-0731");
        expect(one.status).toBe(200);
    });
});
