import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { createBooking } from "../src/mocks/bookings.js";
import { createEnquiry } from "../src/mocks/enquiries.js";
import { createHold } from "../src/mocks/holds.js";
import { createPayment } from "../src/mocks/payments.js";
import { manilaYYMMDD, nextRef } from "../src/mocks/refs.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { enquiryRef } from "../src/mods/enquiries/lib/enquiry.js";
import { resetEnvironment } from "./helpers.js";

const REF = {
    booking: /^HHB-\d{6}-\d{4,}$/,
    enquiry: /^HHE-\d{6}-\d{4,}$/,
    payment: /^HHP-\d{6}-\d{4,}$/,
};
const hold = { event: { id: "1" }, tier: { id: "ga" }, qty: 1 };

beforeEach(() => {
    resetEnvironment();
    vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("manilaYYMMDD", () => {
    it("is the day in Asia/Manila: 23:30 UTC is already the next day", () => {
        expect(manilaYYMMDD("2026-12-09T23:30:00Z")).toBe("261210");
        expect(manilaYYMMDD("2026-12-09T15:59:00Z")).toBe("261209");
        expect(manilaYYMMDD("2026-12-09T16:00:00Z")).toBe("261210");
        expect(manilaYYMMDD("2026-12-31T20:00:00Z")).toBe("270101");
    });
});

describe("nextRef", () => {
    it("starts at 0001 on a new day and counts on from the highest of the day", () => {
        const now = new Date("2026-12-09T03:00:00Z");
        expect(nextRef("HHB", [], now)).toBe("HHB-261209-0001");
        expect(nextRef("HHB", ["HHB-261209-0007", "HHB-261209-0003", "HHB-261208-0099"], now)).toBe(
            "HHB-261209-0008",
        );
        expect(nextRef("HHB", ["HHE-261209-0050", "garbage", null], now)).toBe("HHB-261209-0001");
    });

    it("keeps growing past 9999, with no cap", () => {
        const now = new Date("2026-12-09T03:00:00Z");
        expect(nextRef("HHP", ["HHP-261209-9999"], now)).toBe("HHP-261209-10000");
        expect(nextRef("HHP", ["HHP-261209-10000"], now)).toBe("HHP-261209-10001");
    });
});

describe("mock booking references", () => {
    it("are HHB-<Manila day>-<seq>, one more for each booking of the day", () => {
        vi.setSystemTime(new Date("2026-12-09T23:30:00Z")); // 07:30 on the 10th in Manila
        const first = createBooking({ hold, userId: mockUsers[0].id, status: "confirmed" });
        const second = createBooking({ hold, userId: mockUsers[0].id, status: "confirmed" });
        expect(first.ref).toBe("HHB-261210-0001");
        expect(second.ref).toBe("HHB-261210-0002");
        expect(first.ref).toMatch(REF.booking);
    });

    it("never repeat a seeded reference, and a booking keeps its reference when it settles", async () => {
        vi.setSystemTime(new Date("2026-12-02T03:00:00Z")); // the day of the 261202 seeds
        const made = createBooking({ hold, userId: mockUsers[0].id, status: "pending" });
        expect(made.ref).toMatch(/^HHB-261202-\d{4,}$/);
        expect(made.ref).not.toBe("HHB-261202-1204");
        expect(Number(made.ref.slice(-4))).toBeGreaterThan(1204);
        await api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });
        vi.setSystemTime(new Date("2026-12-04T03:00:00Z")); // it confirms two days on
        const { data } = await api.get(`/bookings/${made.ref}`);
        expect(data.booking.ref).toBe(made.ref);
    });

    it("are HHB-… for every seeded booking", () => {
        const source = readFileSync(join(import.meta.dirname, "../src/mocks/bookings.js"), "utf8");
        expect(source).not.toMatch(/["'`]HB-\d/);
        const refs = [...source.matchAll(/"(HHB-\d{6}-\d{4})"/g)].map((match) => match[1]);
        expect(refs.length).toBeGreaterThan(20);
        for (const ref of refs) expect(ref).toMatch(REF.booking);
    });
});

describe("refs on the organiser Bookings list", () => {
    const signInAdmin = () =>
        api.post("/auth/sign-in", { email: mockUsers[1].email, password: MOCK_PASSWORD });
    const everyRow = async () => {
        const rows = [];
        for (let page = 1, last = 1; page <= last; page += 1) {
            const { data } = await api.get("/admin/bookings", { params: { date: "all", page } });
            last = data.totalPages;
            rows.push(...data.items);
        }
        return rows;
    };

    it("shows only HHB- references, the ones the mock server made", async () => {
        await signInAdmin();
        const rows = await everyRow();
        expect(rows.length).toBeGreaterThan(20);
        for (const row of rows) expect(row.ref).toMatch(REF.booking);
    });

    it("lists a 5-digit counter and opens it by the same reference, read after read", async () => {
        await signInAdmin();
        const made = createBooking({ hold, userId: mockUsers[0].id });
        expect(made.ref).toMatch(REF.booking);
        // A booking past 9999 for the day: the stored object is the mock "database" row.
        made.ref = made.ref.replace(/-\d+$/, "-10001");
        expect(made.ref).toMatch(REF.booking);

        const rows = await everyRow();
        expect(rows.map((row) => row.ref)).toContain(made.ref);
        const first = await api.get(`/admin/bookings/${made.ref}`);
        const second = await api.get(`/admin/bookings/${made.ref}`);
        expect(first.data.booking.ref).toBe(made.ref);
        expect(second.data.booking.ref).toBe(made.ref);
    });
});

describe("mock enquiry references", () => {
    it("are HHE-<day it was made in Manila>-<seq>", () => {
        expect(enquiryRef("2026-12-09T23:30:00Z", 93)).toBe("HHE-261210-0093");
        expect(enquiryRef("2026-12-09T03:00:00Z", 12345)).toBe("HHE-261209-12345");
        vi.setSystemTime(new Date("2026-12-09T23:30:00Z"));
        const [status, body] = createEnquiry(
            {
                eventId: "1",
                tierId: "skybox",
                partySize: 4,
                occasion: "company",
                mobile: "0917 555 0123",
                notes: "",
                newsOptIn: false,
            },
            mockUsers[0],
        );
        expect(status).toBe(201);
        expect(body.enquiry.ref).toMatch(/^HHE-261210-\d{4,}$/);
        expect(body.enquiry.ref).toMatch(REF.enquiry);
        expect(body.enquiry.mobile).toBe("+639175550123");
    });

    it("count on through nextRef and grow to five digits past 9999", () => {
        vi.setSystemTime(new Date("2026-12-09T03:00:00Z"));
        expect(nextRef("HHE", ["HHE-261209-0079", "HHE-261208-0500"])).toBe("HHE-261209-0080");
        expect(nextRef("HHE", ["HHE-261209-9999"])).toBe("HHE-261209-10000");
        const send = () =>
            createEnquiry(
                {
                    eventId: "1",
                    tierId: "skybox",
                    partySize: 4,
                    occasion: "friends",
                    mobile: "0917 555 0123",
                },
                mockUsers[0],
            )[1].enquiry.ref;
        const first = send();
        const second = send();
        expect(first).toMatch(/^HHE-261209-\d{4,}$/);
        expect(Number(second.slice(11))).toBe(Number(first.slice(11)) + 1);
    });
});

describe("mock payment references", () => {
    it("are HHP-<Manila day>-<seq>, counting on for each payment", () => {
        const user = mockUsers[0];
        const pay = () => {
            const [, made] = createHold({ eventId: "1", lines: [{ tierId: "ga", qty: 1 }] }, user);
            const [status, body] = createPayment(made.hold.id, { method: "gcash" }, user);
            expect(status).toBe(201);
            return body.payment.ref;
        };
        const day = manilaYYMMDD(new Date());
        expect(pay()).toBe(`HHP-${day}-0001`);
        expect(pay()).toBe(`HHP-${day}-0002`);
        expect(pay()).toMatch(REF.payment);
    });
});

describe("the client never makes a real reference", () => {
    const walk = (dir) =>
        readdirSync(dir).flatMap((name) => {
            const path = join(dir, name);
            return statSync(path).isDirectory() ? walk(path) : [path];
        });

    it("has no HHB-, HHE- or HHP- template in src/mods, src/pages, src/lib or src/components", () => {
        const files = ["src/mods", "src/pages", "src/lib", "src/components"].flatMap((dir) =>
            walk(join(import.meta.dirname, "..", dir)),
        );
        expect(files.length).toBeGreaterThan(20);
        const offenders = files.filter(
            (file) =>
                /\.(js|vue)$/.test(file) &&
                // The enquiry date helper is the mock's own (src/mocks/enquiries.js builds with it).
                !file.endsWith("enquiries/lib/enquiry.js") &&
                /(`|\$\{)[^`\n]*HH[BEP]-/.test(readFileSync(file, "utf8")),
        );
        expect(offenders).toEqual([]);
    });
});
