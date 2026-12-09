import { describe, expect, it } from "vitest";
import {
    bookedLabel,
    bookingDateRange,
    bookingsCsvFilename,
    countLabel,
    CSV_COLUMNS,
    DATE_FILTERS,
    parseBookingsQuery,
    refusalText,
    STATUS_FILTERS,
    statusLabel,
    ticketLines,
    ticketsLabel,
    toBookingsCsv,
    toBookingsParams,
    toBookingsQuery,
    toExportParams,
} from "../src/mods/admin-bookings/lib/adminBookings.js";

describe("parseBookingsQuery / toBookingsQuery", () => {
    it("gives defaults for an empty or junk address", () => {
        const empty = { event: "", date: "7d", status: "", page: 1 };
        expect(parseBookingsQuery({})).toEqual(empty);
        expect(parseBookingsQuery()).toEqual(empty);
        expect(parseBookingsQuery({ date: "yesterday", status: "refunded", page: "-3" })).toEqual(
            empty,
        );
        expect(parseBookingsQuery({ page: "2.5" }).page).toBe(1);
    });

    it("keeps valid values and has no search text", () => {
        expect(
            parseBookingsQuery({
                q: "ana",
                event: "2",
                date: "7d",
                status: "pending",
                page: "3",
            }),
        ).toEqual({ event: "2", date: "7d", status: "pending", page: 3 });
    });

    it("takes the first value when a key is repeated", () => {
        expect(parseBookingsQuery({ status: ["failed", "pending"] }).status).toBe("failed");
    });

    it('reads a missing date as the last 7 days and "all" as any time', () => {
        expect(parseBookingsQuery({}).date).toBe("7d");
        expect(parseBookingsQuery({ date: "all" }).date).toBe("all");
        expect(parseBookingsQuery({ date: "30d" }).date).toBe("30d");
    });

    it("drops Message and Enquiry: the server has no such statuses", () => {
        expect(parseBookingsQuery({ status: "message" }).status).toBe("");
        expect(parseBookingsQuery({ status: "enquiry" }).status).toBe("");
    });

    it("leaves defaults out of the address", () => {
        expect(toBookingsQuery({})).toEqual({});
        expect(toBookingsQuery({ date: "7d" })).toEqual({});
        expect(toBookingsQuery({ date: "all" })).toEqual({ date: "all" });
        expect(toBookingsQuery({ q: "x", page: 1, status: "bogus" })).toEqual({});
        expect(toBookingsQuery({ event: "1", date: "today", status: "failed", page: 2 })).toEqual({
            event: "1",
            date: "today",
            status: "failed",
            page: "2",
        });
    });
});

describe("toBookingsParams / toExportParams", () => {
    it("always spells the date out, keeps the page and sends no q", () => {
        expect(toBookingsParams({})).toEqual({ date: "7d" });
        expect(toBookingsParams({ q: "a", date: "all", page: 3, status: "failed" })).toEqual({
            date: "all",
            status: "failed",
            page: "3",
        });
        expect(toBookingsParams({ event: "65f0", page: 2 })).toEqual({
            event: "65f0",
            date: "7d",
            page: "2",
        });
    });

    it("sends only event, status and date to the export", () => {
        expect(
            toExportParams({ q: "a", event: "65f0", date: "all", status: "confirmed", page: 4 }),
        ).toEqual({ event: "65f0", date: "all", status: "confirmed" });
        expect(toExportParams({})).toEqual({ date: "7d" });
    });
});

describe("filter lists", () => {
    it("lists the four statuses the server filters by", () => {
        expect(STATUS_FILTERS.map((item) => item.label)).toEqual([
            "All",
            "Confirmed",
            "Pending",
            "Failed",
            "Cancelled",
        ]);
    });

    it('has Any time as "all" and keeps the other date filters', () => {
        expect(DATE_FILTERS.map((item) => item.key)).toEqual(["all", "today", "7d", "30d"]);
    });
});

describe("bookedLabel / countLabel", () => {
    it("writes the booked time in Manila time", () => {
        expect(bookedLabel("2026-04-01T21:04:00+08:00")).toBe("APR 1 · 21:04");
        // 17:30 UTC is already the next day in Manila.
        expect(bookedLabel("2026-03-30T17:30:00Z")).toBe("MAR 31 · 01:30");
        expect(bookedLabel("not a date")).toBe("");
        expect(bookedLabel(undefined)).toBe("");
    });

    it("writes the matching count against the all-time total", () => {
        expect(countLabel(7, 2418)).toBe("7 OF 2,418 · NEWEST FIRST");
        expect(countLabel(1204, 2418)).toBe("1,204 OF 2,418 · NEWEST FIRST");
        expect(countLabel(0, 0)).toBe("0 OF 0 · NEWEST FIRST");
    });
});

describe("ticketsLabel / ticketLines", () => {
    const ga = { tierId: "a", name: "General admission", type: "ga", qty: 2, unitPrice: 2500 };
    const vip = { tierId: "b", name: "VIP standing", type: "vip", qty: 1, unitPrice: 12500 };
    const withTotals = (line) => ({ ...line, lineTotal: line.unitPrice * line.qty });

    it("writes one part per order line", () => {
        expect(ticketsLabel({ items: [ga, vip], qty: 3 })).toBe("2× GA, 1× VIP");
        expect(ticketsLabel({ items: [ga], qty: 2 })).toBe("2× GA");
        expect(ticketsLabel({ items: [{ ...ga, name: "Balcony", qty: 3 }], qty: 3 })).toBe(
            "3× Balcony",
        );
    });

    it("falls back to the first tier and the quantity when items are missing", () => {
        expect(ticketsLabel({ qty: 2, tier: { name: "VIP standing", vip: true } })).toBe("2× VIP");
        expect(ticketsLabel({ items: [], qty: 1, tier: { name: "General admission" } })).toBe(
            "1× GA",
        );
    });

    it("writes a detail line per order line with the price each and the line total", () => {
        expect(ticketLines({ items: [ga, vip].map(withTotals), qty: 3 })).toEqual([
            "2 × General admission · ₱2,500 each · ₱5,000",
            "1 × VIP standing · ₱12,500 each · ₱12,500",
        ]);
        expect(ticketLines({ qty: 2, tier: { name: "VIP" } })).toEqual(["2 × VIP"]);
    });

    it("names the four statuses and leaves unknown ones empty", () => {
        expect(["confirmed", "pending", "failed", "cancelled"].map(statusLabel)).toEqual([
            "Confirmed",
            "Pending",
            "Failed",
            "Cancelled",
        ]);
        expect(statusLabel("other")).toBe("");
        expect(statusLabel("message")).toBe("");
    });
});

describe("refusalText", () => {
    it("reads the first field error, else the message", () => {
        const refused = (data) => ({ response: { status: 422, data } });
        expect(
            refusalText(
                refused({
                    message: "Check the highlighted fields.",
                    errors: { date: "Choose a valid date range." },
                }),
            ),
        ).toBe("Choose a valid date range.");
        expect(refusalText(refused({ message: "Too many." }))).toBe("Too many.");
        expect(refusalText(new Error("x"))).toBe("");
    });

    it("reads a JSON string body (the export asks for text)", () => {
        const refused = (data) => ({ response: { status: 422, data } });
        const body = JSON.stringify({ message: "Too many.", errors: { _: "Narrow the filters." } });
        expect(refusalText(refused(body))).toBe("Narrow the filters.");
        expect(refusalText(refused('{"message":"Too many."}'))).toBe("Too many.");
        expect(refusalText(refused("<html>Bad</html>"))).toBe("");
        expect(refusalText(refused(""))).toBe("");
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

describe("toBookingsCsv (the server's export, hollow-hall-server bookingsCsv.ts)", () => {
    const ga = {
        tierId: "a",
        name: "General admission",
        type: "ga",
        qty: 2,
        unitPrice: 2500,
        lineTotal: 5000,
        inclusions: [],
    };
    const vip = {
        tierId: "b",
        name: "VIP standing",
        type: "vip",
        qty: 1,
        unitPrice: 12500.5,
        lineTotal: 12500.5,
        inclusions: ["Lanyard"],
    };
    const booking = (extra = {}) => ({
        ref: "HHB-261202-1204",
        userId: "user-secret-id",
        status: "confirmed",
        name: "Andrea Santos",
        email: "andrea.s@example.com",
        event: { id: "1", title: "SB19 · Wakas at Simula", startsAt: "2026-12-20T10:00:00Z" },
        tier: { name: "General admission", vip: false },
        items: [ga, vip],
        qty: 3,
        total: 17500.5,
        payment: { method: "GCash", ref: "1204 1202", verifiedAt: null },
        password: "hunter2",
        token: "tok_abc",
        qrSecret: "s3cret",
        qrCode: "HHB1:HHB-261202-1204.abc123",
        createdAt: "2026-12-02T06:05:00Z",
        ...extra,
    });

    it("has the server's 12 columns in its order", () => {
        expect(CSV_COLUMNS).toEqual([
            "Booking",
            "Buyer name",
            "Buyer email",
            "Event",
            "Event date (PHT)",
            "Tier",
            "Qty",
            "Unit price (PHP)",
            "Line total (PHP)",
            "Booking total (PHP)",
            "Status",
            "Booked at (PHT)",
        ]);
    });

    it("writes one row per order line, with the booking total on the first line only", () => {
        const [header, first, second, end] = toBookingsCsv([booking()]).split("\r\n");
        expect(header).toBe(CSV_COLUMNS.join(","));
        expect(first).toBe(
            "HHB-261202-1204,Andrea Santos,andrea.s@example.com,SB19 · Wakas at Simula,2026-12-20 18:00,General admission,2,2500,5000,17500.50,Confirmed,2026-12-02 14:05",
        );
        expect(second).toBe(
            "HHB-261202-1204,Andrea Santos,andrea.s@example.com,SB19 · Wakas at Simula,2026-12-20 18:00,VIP standing,1,12500.50,12500.50,,Confirmed,2026-12-02 14:05",
        );
        expect(end).toBe("");
    });

    it("writes one row for a booking without items, from its first tier", () => {
        const csv = toBookingsCsv([booking({ items: undefined, qty: 2, total: 5000 })]);
        expect(csv.split("\r\n")[1]).toContain(",General admission,2,2500,5000,5000,Confirmed,");
    });

    it("has no payment details, accounts, secrets or QR codes", () => {
        const csv = toBookingsCsv([booking()]);
        for (const secret of ["GCash", "1204 1202", "user-secret-id", "hunter2", "tok_abc"]) {
            expect(csv).not.toContain(secret);
        }
        for (const word of ["password", "token", "qrsecret", "qr", "s3cret", "HHB1:", "Lanyard"]) {
            expect(csv.toLowerCase()).not.toContain(word.toLowerCase());
        }
    });

    it("quotes commas, quotes and line breaks", () => {
        const csv = toBookingsCsv([booking({ name: 'Cruz, "Bea"', email: "a\nb@example.com" })]);
        expect(csv).toContain('"Cruz, ""Bea"""');
        expect(csv).toContain('"a\nb@example.com"');
    });

    // The same inputs as the server's cell() (bookingsCsv.ts): a leading = + - @ tab or return gets a '.
    it("stops spreadsheet formulas from running, as the server does", () => {
        for (const value of ["=1+1", "@x", "-1", "+1@x.com", "\tx"]) {
            const csv = toBookingsCsv([booking({ name: value })]);
            const row = csv.split("\r\n")[1];
            expect(row.split(",")[1].replace(/^"|"$/g, "")).toBe(`'${value}`);
        }
        expect(toBookingsCsv([booking({ name: "=1+1" })])).not.toContain(",=1+1,");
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
