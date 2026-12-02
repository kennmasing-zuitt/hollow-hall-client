import { describe, expect, it } from "vitest";
import {
    bookingDateRange,
    bookingsCsvFilename,
    CSV_COLUMNS,
    parseBookingsQuery,
    statusLabel,
    ticketsLabel,
    toBookingsCsv,
    toBookingsQuery,
} from "../src/utils/adminBookings.js";

describe("parseBookingsQuery / toBookingsQuery", () => {
    it("gives defaults for an empty or junk address", () => {
        const empty = { q: "", event: "", date: "", status: "", page: 1 };
        expect(parseBookingsQuery({})).toEqual(empty);
        expect(parseBookingsQuery()).toEqual(empty);
        expect(
            parseBookingsQuery({ date: "yesterday", status: "refunded", page: "-3", q: 5 }),
        ).toEqual(empty);
        expect(parseBookingsQuery({ page: "2.5" }).page).toBe(1);
    });

    it("trims the search and keeps valid values", () => {
        expect(
            parseBookingsQuery({
                q: "  ana  ",
                event: "2",
                date: "7d",
                status: "pending",
                page: "3",
            }),
        ).toEqual({ q: "ana", event: "2", date: "7d", status: "pending", page: 3 });
    });

    it("takes the first value when a key is repeated", () => {
        expect(parseBookingsQuery({ status: ["failed", "pending"] }).status).toBe("failed");
    });

    it("leaves defaults out of the address", () => {
        expect(toBookingsQuery({})).toEqual({});
        expect(toBookingsQuery({ q: "x", page: 1, status: "bogus" })).toEqual({ q: "x" });
        expect(
            toBookingsQuery({ q: "a", event: "1", date: "today", status: "failed", page: 2 }),
        ).toEqual({ q: "a", event: "1", date: "today", status: "failed", page: "2" });
    });
});

describe("labels", () => {
    it("writes tickets as quantity × tier", () => {
        expect(ticketsLabel(2, { name: "VIP standing", vip: true })).toBe("2 × VIP");
        expect(ticketsLabel(1, { name: "General admission", vip: false })).toBe("1 × GA");
        expect(ticketsLabel(3, { name: "Balcony", vip: false })).toBe("3 × Balcony");
    });

    it("names the four statuses", () => {
        expect(["confirmed", "pending", "failed", "cancelled"].map(statusLabel)).toEqual([
            "Confirmed",
            "Pending",
            "Failed",
            "Cancelled",
        ]);
        expect(statusLabel("other")).toBe("");
    });
});

describe("bookingDateRange (Manila days)", () => {
    // 2026-12-02 00:30 PHT is still 2026-12-01 in UTC.
    const justAfterMidnight = new Date("2026-12-01T16:30:00Z");
    // 2026-12-02 23:30 PHT is 15:30 UTC the same day.
    const justBeforeMidnight = new Date("2026-12-02T15:30:00Z");
    const midnightPht = (day) => Date.parse(`${day}T00:00:00+08:00`);

    it("is null for any time or an unknown key", () => {
        expect(bookingDateRange("", justAfterMidnight)).toBeNull();
        expect(bookingDateRange("year", justAfterMidnight)).toBeNull();
    });

    it("today runs from midnight PHT to the next midnight", () => {
        for (const now of [justAfterMidnight, justBeforeMidnight]) {
            expect(bookingDateRange("today", now)).toEqual({
                from: midnightPht("2026-12-02"),
                to: midnightPht("2026-12-03"),
            });
        }
    });

    it("counts today as one of the last 7 and 30 days", () => {
        expect(bookingDateRange("7d", justBeforeMidnight)).toEqual({
            from: midnightPht("2026-11-26"),
            to: midnightPht("2026-12-03"),
        });
        expect(bookingDateRange("30d", justAfterMidnight)).toEqual({
            from: midnightPht("2026-11-03"),
            to: midnightPht("2026-12-03"),
        });
    });
});

describe("toBookingsCsv (EBS-21)", () => {
    const booking = (extra = {}) => ({
        ref: "HB-261202-1204",
        userId: "user-secret-id",
        status: "confirmed",
        name: "Andrea Santos",
        email: "andrea.s@example.com",
        event: { id: "1", title: "SB19 · Wakas at Simula", startsAt: "2026-12-20T10:00:00Z" },
        tier: { name: "VIP standing", vip: true },
        qty: 2,
        total: 14000,
        payment: { method: "GCash", ref: "1204 1202", verifiedAt: null },
        password: "hunter2",
        token: "tok_abc",
        createdAt: "2026-12-02T06:05:00Z",
        ...extra,
    });

    it("writes the header and one row in PHT, with plain peso numbers", () => {
        const [header, row, end] = toBookingsCsv([booking()]).split("\r\n");
        expect(header).toBe(CSV_COLUMNS.join(","));
        expect(row).toBe(
            "HB-261202-1204,Andrea Santos,andrea.s@example.com,SB19 · Wakas at Simula,2026-12-20 18:00,VIP standing,2,14000,Confirmed,2026-12-02 14:05",
        );
        expect(end).toBe("");
    });

    it("has exactly the allowed columns and nothing about payment or accounts", () => {
        expect(CSV_COLUMNS).toHaveLength(10);
        const csv = toBookingsCsv([booking()]);
        for (const secret of ["GCash", "1204 1202", "user-secret-id", "hunter2", "tok_abc"]) {
            expect(csv).not.toContain(secret);
        }
        expect(csv.toLowerCase()).not.toContain("password");
        expect(csv.toLowerCase()).not.toContain("token");
    });

    it("quotes commas, quotes and line breaks", () => {
        const csv = toBookingsCsv([booking({ name: 'Cruz, "Bea"', email: "a\nb@example.com" })]);
        expect(csv).toContain('"Cruz, ""Bea"""');
        expect(csv).toContain('"a\nb@example.com"');
    });

    it("stops spreadsheet formulas from running", () => {
        const csv = toBookingsCsv([booking({ name: "=HYPERLINK(1)", email: "+1@x.com" })]);
        expect(csv).toContain("'=HYPERLINK(1)");
        expect(csv).toContain("'+1@x.com");
    });

    it("gives only the header for no bookings", () => {
        expect(toBookingsCsv([])).toBe(`${CSV_COLUMNS.join(",")}\r\n`);
    });

    it("names the file by the Manila day", () => {
        expect(bookingsCsvFilename(new Date("2026-12-02T20:00:00Z"))).toBe(
            "hollow-hall-bookings-2026-12-03.csv",
        );
    });
});
