import { describe, expect, it } from "vitest";
import {
    bookedLabel,
    bookingDateRange,
    bookingsCsvFilename,
    countLabel,
    CSV_COLUMNS,
    DATE_FILTERS,
    needsReplyNote,
    parseBookingsQuery,
    STATUS_FILTERS,
    statusLabel,
    ticketsLabel,
    toBookingsCsv,
    toBookingsParams,
    toBookingsQuery,
} from "../src/mods/admin-bookings/lib/adminBookings.js";

describe("parseBookingsQuery / toBookingsQuery", () => {
    it("gives defaults for an empty or junk address", () => {
        const empty = { q: "", event: "", date: "7d", status: "", page: 1 };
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

    it('reads a missing date as the last 7 days and "all" as any time', () => {
        expect(parseBookingsQuery({}).date).toBe("7d");
        expect(parseBookingsQuery({ date: "all" }).date).toBe("all");
        expect(parseBookingsQuery({ date: "30d" }).date).toBe("30d");
    });

    it("keeps the new Message and Enquiry statuses", () => {
        expect(parseBookingsQuery({ status: "message" }).status).toBe("message");
        expect(parseBookingsQuery({ status: "enquiry" }).status).toBe("enquiry");
    });

    it("leaves defaults out of the address", () => {
        expect(toBookingsQuery({})).toEqual({});
        expect(toBookingsQuery({ date: "7d" })).toEqual({});
        expect(toBookingsQuery({ date: "all" })).toEqual({ date: "all" });
        expect(toBookingsQuery({ q: "x", page: 1, status: "bogus" })).toEqual({ q: "x" });
        expect(
            toBookingsQuery({ q: "a", event: "1", date: "today", status: "failed", page: 2 }),
        ).toEqual({ q: "a", event: "1", date: "today", status: "failed", page: "2" });
    });
});

describe("toBookingsParams", () => {
    it("always spells the date out and never sends a page", () => {
        expect(toBookingsParams({})).toEqual({ date: "7d" });
        expect(toBookingsParams({ q: "a", date: "all", page: 3, status: "failed" })).toEqual({
            q: "a",
            date: "all",
            status: "failed",
        });
    });
});

describe("filter lists", () => {
    it("orders the statuses as Figma does", () => {
        expect(STATUS_FILTERS.map((item) => item.label)).toEqual([
            "All",
            "Message",
            "Confirmed",
            "Enquiry",
            "Pending",
            "Failed",
            "Cancelled",
        ]);
    });

    it('has Any time as "all" and keeps the other date filters', () => {
        expect(DATE_FILTERS.map((item) => item.key)).toEqual(["all", "today", "7d", "30d"]);
    });
});

describe("bookedLabel / countLabel / needsReplyNote (EBS-46)", () => {
    it("writes the booked time in Manila time", () => {
        expect(bookedLabel("2026-04-01T21:04:00+08:00")).toBe("APR 1 · 21:04");
        // 17:30 UTC is already the next day in Manila.
        expect(bookedLabel("2026-03-30T17:30:00Z")).toBe("MAR 31 · 01:30");
        expect(bookedLabel("not a date")).toBe("");
        expect(bookedLabel(undefined)).toBe("");
    });

    it("writes the count against the all-time total", () => {
        expect(countLabel(7, 2418)).toBe("7 OF 2,418 · NEWEST FIRST");
        expect(countLabel(5, 2418)).toBe("5 OF 2,418 · NEWEST FIRST");
    });

    it("says what needs a reply, with plurals, and nothing for zero", () => {
        expect(needsReplyNote({ message: 1, enquiry: 1 })).toBe(
            "NEEDS A REPLY: 1 MESSAGE · 1 SKYBOX ENQUIRY",
        );
        expect(needsReplyNote({ message: 3, enquiry: 2 })).toBe(
            "NEEDS A REPLY: 3 MESSAGES · 2 SKYBOX ENQUIRIES",
        );
        expect(needsReplyNote({ message: 2, enquiry: 0 })).toBe("NEEDS A REPLY: 2 MESSAGES");
        expect(needsReplyNote({ message: 0, enquiry: 1 })).toBe("NEEDS A REPLY: 1 SKYBOX ENQUIRY");
        expect(needsReplyNote({ message: 0, enquiry: 0 })).toBe("");
        expect(needsReplyNote()).toBe("");
    });
});

describe("labels", () => {
    it("writes tickets as quantity × tier", () => {
        expect(ticketsLabel(2, { name: "VIP standing", vip: true })).toBe("2 × VIP");
        expect(ticketsLabel(1, { name: "General admission", vip: false })).toBe("1 × GA");
        expect(ticketsLabel(3, { name: "Balcony", vip: false })).toBe("3 × Balcony");
    });

    it("names the six statuses", () => {
        expect(
            ["confirmed", "pending", "failed", "cancelled", "message", "enquiry"].map(statusLabel),
        ).toEqual(["Confirmed", "Pending", "Failed", "Cancelled", "Message", "Enquiry"]);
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
        expect(bookingDateRange("all", justAfterMidnight)).toBeNull();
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
        ref: "HHB-261202-1204",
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
            "HHB-261202-1204,Andrea Santos,andrea.s@example.com,SB19 · Wakas at Simula,2026-12-20 18:00,VIP standing,2,14000,Confirmed,2026-12-02 14:05",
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
