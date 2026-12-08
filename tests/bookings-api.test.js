import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { createBooking, failNextRefund, reloadBookingsFromStorage } from "../src/mocks/bookings.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { resetMockServer } from "../src/mocks/adapter.js";
import { bookFor, resetEnvironment } from "./helpers.js";

const NOW = new Date("2026-12-01T10:00:00.000Z");
const SECOND = 1000;

const signIn = (user = mockUsers[0]) =>
    api.post("/auth/sign-in", { email: user.email, password: MOCK_PASSWORD });
const get = (ref) => api.get(`/bookings/${ref}`, { validateStatus: () => true });
const hold = {
    event: { id: "1" },
    tier: { id: "ga" },
    qty: 2,
};

beforeEach(() => {
    resetEnvironment();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("GET /bookings/:ref", () => {
    it("answers 401 when signed out", async () => {
        expect((await get("HHB-260418-0731")).status).toBe(401);
    });

    it("answers 404 for a reference that does not exist", async () => {
        await signIn();
        expect((await get("HHB-000000-0000")).status).toBe(404);
    });

    it("answers 404 for another user's booking", async () => {
        const booking = createBooking({ hold, userId: mockUsers[1].id, status: "confirmed" });
        await signIn();
        expect((await get(booking.ref)).status).toBe(404);
        await api.post("/auth/sign-out");
        await signIn(mockUsers[1]);
        expect((await get(booking.ref)).status).toBe(200);
    });

    it("has seeded bookings for the mock user, without owner or server timer", async () => {
        await signIn();
        const ga = (await get("HHB-260418-0731")).data.booking;
        expect(ga.status).toBe("confirmed");
        expect(ga.event.title).toBe("WAKAS AT SIMULA");
        expect(ga.tier).toMatchObject({ id: "ga", vip: false });
        expect(ga.qty).toBe(1);
        expect(ga.total).toBe(2500);
        expect(ga.payment).toMatchObject({ method: "GCash", ref: "7731 0418" });
        expect(ga.email).toBe(mockUsers[0].email);
        expect(ga).not.toHaveProperty("userId");
        expect(ga).not.toHaveProperty("confirmAt");

        bookFor("HHB-260418-0802"); // seeded for another buyer: this test owns it
        const vip = (await get("HHB-260418-0802")).data.booking;
        expect(vip).toMatchObject({ status: "confirmed", qty: 2 });
        expect(vip.tier.vip).toBe(true);
        expect(vip.tier.inclusions).toContain("Front pit standing");

        expect((await get("HHB-260418-0644")).data.booking.status).toBe("failed");
        expect((await get("HHB-260418-0915")).data.booking.status).toBe("pending");
    });

    it("keeps a booking pending until the server has verified payment, then confirms it", async () => {
        await signIn();
        const booking = createBooking({
            hold,
            userId: mockUsers[0].id,
            status: "pending",
            confirmInMs: 5 * SECOND,
        });
        const first = (await get(booking.ref)).data.booking;
        expect(first.status).toBe("pending");
        expect(first.payment.verifiedAt).toBeNull();

        vi.setSystemTime(new Date(NOW.getTime() + 4 * SECOND));
        expect((await get(booking.ref)).data.booking.status).toBe("pending");

        vi.setSystemTime(new Date(NOW.getTime() + 5 * SECOND));
        const done = (await get(booking.ref)).data.booking;
        expect(done.status).toBe("confirmed");
        expect(done.payment.verifiedAt).toBe(new Date(NOW.getTime() + 5 * SECOND).toISOString());
    });

    it("starts the clock of the pending seed on the first read", async () => {
        await signIn();
        expect((await get("HHB-260418-0915")).data.booking.status).toBe("pending");
        vi.setSystemTime(new Date(NOW.getTime() + 7 * SECOND));
        expect((await get("HHB-260418-0915")).data.booking.status).toBe("confirmed");
    });

    it("reads the same bookings again after the module memory is gone (a reload)", async () => {
        await signIn();
        const booking = createBooking({ hold, userId: mockUsers[0].id, status: "confirmed" });
        reloadBookingsFromStorage();
        const again = (await get(booking.ref)).data.booking;
        expect(again).toMatchObject({ ref: booking.ref, status: "confirmed", qty: 2 });
        expect((await get("HHB-260418-0731")).data.booking.status).toBe("confirmed");
    });

    it("resetMockServer clears created bookings", async () => {
        await signIn();
        const booking = createBooking({ hold, userId: mockUsers[0].id, status: "confirmed" });
        resetMockServer();
        await signIn();
        expect((await get(booking.ref)).status).toBe(404);
        expect((await get("HHB-260418-0731")).status).toBe(200);
    });
});

describe("GET /bookings", () => {
    const list = () => api.get("/bookings", { validateStatus: () => true });
    const refs = (response) => response.data.bookings.map((b) => b.ref);

    it("answers 401 when signed out", async () => {
        expect((await list()).status).toBe(401);
    });

    it("lists only the signed-in user's bookings, without owner or server timer", async () => {
        bookFor("HHB-260418-0520");
        await signIn();
        const response = await list();
        expect(response.status).toBe(200);
        expect(refs(response)).toEqual(
            expect.arrayContaining(["HHB-260418-0731", "HHB-251120-0210", "HHB-260418-0520"]),
        );
        // Still processing or not paid: not a ticket yet, so not in the list (but open by reference).
        expect(refs(response)).not.toContain("HHB-260418-0915");
        expect(refs(response)).not.toContain("HHB-260418-0644");
        expect(refs(response)).not.toContain("HHB-260418-0999");
        // The first user's own list is the Figma sample plus what the test handed over.
        expect(refs(response)).not.toContain("HHB-260418-0802");
        for (const booking of response.data.bookings) {
            expect(booking).not.toHaveProperty("userId");
            expect(booking).not.toHaveProperty("confirmAt");
        }
        expect(response.data.bookings.find((b) => b.ref === "HHB-260418-0520").status).toBe(
            "cancelled",
        );
    });

    it("lists only the other user's own booking for them", async () => {
        await signIn(mockUsers[1]);
        expect(refs(await list())).toEqual(["HHB-260418-0999"]);
    });
});

describe("booking QR code payload", () => {
    const list = (params) => api.get("/bookings", { params, validateStatus: () => true });
    const REFS = [
        "HHB-260418-0731",
        "HHB-260418-0802",
        "HHB-260418-0915",
        "HHB-260418-0644",
        "HHB-260418-0520",
        "HHB-251120-0210",
    ];
    const FORMAT = /^HHB1:HHB-\d{6}-\d{4,}\.[2-9A-HJKMNP-TV-Z]{6}$/;

    it("is HHB1:<ref>.<secret> on a confirmed booking of the owner, and on nothing else", async () => {
        bookFor(REFS);
        await signIn();
        for (const ref of REFS) {
            const { data } = await get(ref);
            if (data.booking.status === "confirmed") {
                expect(data.booking.qrCode).toMatch(FORMAT);
                expect(data.booking.qrCode.startsWith(`HHB1:${ref}.`)).toBe(true);
            } else {
                expect(data.booking).not.toHaveProperty("qrCode");
            }
            expect(data.booking).not.toHaveProperty("qrSecret");
        }
    });

    it("keeps the same secret on every read and after a reload", async () => {
        await signIn();
        const first = (await get("HHB-260418-0731")).data.booking.qrCode;
        reloadBookingsFromStorage();
        expect((await get("HHB-260418-0731")).data.booking.qrCode).toBe(first);
        const made = createBooking({ hold, userId: mockUsers[0].id, status: "confirmed" });
        const code = (await get(made.ref)).data.booking.qrCode;
        expect(code).toMatch(FORMAT);
        reloadBookingsFromStorage();
        expect((await get(made.ref)).data.booking.qrCode).toBe(code);
    });

    it("is made when a pending booking becomes confirmed, not before", async () => {
        await signIn();
        const made = createBooking({
            hold,
            userId: mockUsers[0].id,
            status: "pending",
            confirmInMs: 5 * SECOND,
        });
        expect((await get(made.ref)).data.booking).not.toHaveProperty("qrCode");
        vi.setSystemTime(new Date(NOW.getTime() + 5 * SECOND));
        expect((await get(made.ref)).data.booking.qrCode).toMatch(FORMAT);
    });

    it("is never on the list, on a cancel answer or for another user", async () => {
        await signIn();
        const { data } = await list();
        expect(data.bookings.length).toBeGreaterThan(0);
        for (const booking of data.bookings) {
            expect(booking).not.toHaveProperty("qrCode");
            expect(booking).not.toHaveProperty("qrSecret");
        }
        const other = createBooking({ hold, userId: mockUsers[1].id, status: "confirmed" });
        expect((await get(other.ref)).status).toBe(404);
    });

    it("holds no name, email, user id or payment reference", async () => {
        await signIn();
        const { booking } = (await get("HHB-260418-0731")).data;
        for (const secret of [
            mockUsers[0].name,
            mockUsers[0].email,
            mockUsers[0].id,
            booking.payment.ref,
        ]) {
            expect(booking.qrCode).not.toContain(secret);
        }
    });
});

describe("booking lines, paging and the confirmation email", () => {
    const list = (params) => api.get("/bookings", { params, validateStatus: () => true });

    it("has one line per tier on every booking, with the price it was bought at", async () => {
        bookFor("HHB-260418-0802");
        await signIn();
        const ga = (await get("HHB-260418-0731")).data.booking;
        expect(ga.items).toEqual([
            {
                tierId: "ga",
                name: "General admission",
                type: "ga",
                qty: 1,
                unitPrice: 2500,
                lineTotal: 2500,
                inclusions: ["Entry to the event", "E-ticket by email"],
            },
        ]);
        const vip = (await get("HHB-260418-0802")).data.booking;
        expect(vip.items).toHaveLength(1);
        expect(vip.items[0]).toMatchObject({
            type: "vip",
            qty: 2,
            unitPrice: 12500,
            lineTotal: 25000,
        });
        expect(vip.items[0].inclusions).toContain("Front pit standing");
        expect(vip.currency).toBe("PHP");
    });

    it("answers the list as a page: bookings, page, pageSize, total, totalPages", async () => {
        await signIn();
        const { status, data } = await list();
        expect(status).toBe(200);
        expect(data).toMatchObject({ page: 1, pageSize: 50, totalPages: 1 });
        expect(data.total).toBe(data.bookings.length);
        const newest = data.bookings.map((b) => Date.parse(b.createdAt));
        expect(newest).toEqual([...newest].sort((a, b) => b - a));
    });

    it("cuts the list into pages of `limit` and answers 422 for a bad page or limit", async () => {
        bookFor(["HHB-260418-0520"]);
        await signIn();
        const first = (await list({ page: 1, limit: 1 })).data;
        expect(first.bookings).toHaveLength(1);
        expect(first.totalPages).toBe(first.total);
        const last = (await list({ page: first.total, limit: 1 })).data;
        expect(last.bookings).toHaveLength(1);
        expect(last.bookings[0].ref).not.toBe(first.bookings[0].ref);
        expect((await list({ page: first.total + 1, limit: 1 })).data.bookings).toEqual([]);
        for (const params of [{ limit: 0 }, { limit: 101 }, { page: 0 }, { limit: "x" }]) {
            const bad = await list(params);
            expect(bad.status).toBe(422);
            expect(bad.data.errors).toBeTruthy();
        }
    });

    it("answers 404 for a malformed reference, like an unknown one", async () => {
        await signIn();
        for (const ref of ["HHB-1", "HB-260418-0731", "nope", "HHB-260418-073"]) {
            expect((await get(ref)).status).toBe(404);
        }
    });

    it("reports the confirmation email: sent for a seed, failed for one, queued then sent for a new one", async () => {
        await signIn();
        expect((await get("HHB-260418-0731")).data.booking.confirmationEmail).toMatchObject({
            status: "sent",
            toEmail: mockUsers[0].email,
        });
        expect((await get("HHB-251120-0210")).data.booking.confirmationEmail.status).toBe("failed");
        expect((await get("HHB-260418-0915")).data.booking).not.toHaveProperty("confirmationEmail");

        const made = createBooking({
            hold,
            userId: mockUsers[0].id,
            status: "pending",
            confirmInMs: 5 * SECOND,
        });
        expect((await get(made.ref)).data.booking).not.toHaveProperty("confirmationEmail");
        vi.setSystemTime(new Date(NOW.getTime() + 5 * SECOND));
        const queued = (await get(made.ref)).data.booking;
        expect(queued.status).toBe("confirmed");
        expect(queued.confirmationEmail).toMatchObject({ status: "queued", sentAt: null });
        vi.setSystemTime(new Date(NOW.getTime() + 8 * SECOND));
        const sent = (await get(made.ref)).data.booking.confirmationEmail;
        expect(sent).toMatchObject({ status: "sent", toEmail: mockUsers[0].email });
        expect(sent.sentAt).toBeTruthy();
    });
});

describe("POST /bookings/:ref/cancel", () => {
    const HOUR = 3600000;
    const REFUND_MS = 5 * SECOND;
    const START = Date.parse(mockEvents.find((e) => e.id === "2").startsAt);
    const at = (msBeforeStart) => vi.setSystemTime(new Date(START - msBeforeStart));
    const cancel = (ref, body) =>
        api.post(`/bookings/${ref}/cancel`, body, { validateStatus: () => true });
    // A confirmed booking of the first user on event 2, 2 tickets.
    const confirmed = (extra = {}) =>
        createBooking({ hold: hold2, userId: mockUsers[0].id, status: "confirmed", ...extra });
    const hold2 = { event: { id: "2" }, tier: { id: "ga" }, qty: 2 };

    it("answers 401 when signed out", async () => {
        expect((await cancel("HHB-260418-0731")).status).toBe(401);
    });

    it("sends the cutoff, server time and whether it can be cancelled on every read", async () => {
        await signIn();
        at(30 * HOUR);
        const booking = confirmed();
        const read = (await get(booking.ref)).data.booking;
        expect(read.cancellable).toBe(true);
        expect(read.cancelUntil).toBe(new Date(START - 24 * HOUR).toISOString());
        expect(read.serverNow).toBe(new Date(START - 30 * HOUR).toISOString());
        expect(read.cancelledAt).toBeNull();
        expect(read.refund).toBeNull();
        expect(read).not.toHaveProperty("refundAt");
        expect(read).not.toHaveProperty("failRefund");

        at(23 * HOUR);
        expect((await get(booking.ref)).data.booking.cancellable).toBe(false);
    });

    it("cancels the whole booking and starts a refund of the full total", async () => {
        await signIn();
        at(30 * HOUR);
        const booking = confirmed();
        // Any body is ignored: there is no partial cancel.
        const response = await cancel(booking.ref, { qty: 1 });
        expect(response.status).toBe(200);
        const done = response.data.booking;
        expect(done).toMatchObject({ status: "cancelled", qty: 2, cancellable: false });
        expect(done.cancelledAt).toBe(new Date(START - 30 * HOUR).toISOString());
        expect(done.refund).toMatchObject({ status: "pending", amount: booking.total });
        expect(done.refund.amount).toBe(done.total);
        expect((await get(booking.ref)).data.booking.status).toBe("cancelled");
    });

    it("answers 409 cancel_closed at exactly 24 hours and after", async () => {
        await signIn();
        at(30 * HOUR);
        const booking = confirmed();
        at(24 * HOUR);
        const closed = await cancel(booking.ref);
        expect(closed.status).toBe(409);
        expect(closed.data.code).toBe("cancel_closed");
        at(HOUR);
        expect((await cancel(booking.ref)).status).toBe(409);
        expect((await get(booking.ref)).data.booking.status).toBe("confirmed");
    });

    it("answers 409 not_cancellable for pending, failed and cancelled bookings", async () => {
        bookFor("HHB-260418-0520");
        await signIn();
        for (const ref of ["HHB-260418-0915", "HHB-260418-0644", "HHB-260418-0520"]) {
            const response = await cancel(ref);
            expect(response.status).toBe(409);
            expect(response.data.code).toBe("not_cancellable");
        }
        at(30 * HOUR);
        const booking = confirmed();
        await cancel(booking.ref);
        expect((await cancel(booking.ref)).data.code).toBe("not_cancellable");
    });

    it("answers 404 for another user's booking and an unknown one, and leaves it alone", async () => {
        await signIn();
        expect((await cancel("HHB-260418-0999")).status).toBe(404);
        expect((await cancel("HHB-000000-0000")).status).toBe(404);
        await api.post("/auth/sign-out");
        await signIn(mockUsers[1]);
        expect((await get("HHB-260418-0999")).data.booking.status).toBe("confirmed");
    });

    it("settles a pending refund to refunded on a later read", async () => {
        await signIn();
        at(30 * HOUR);
        const booking = confirmed();
        await cancel(booking.ref);
        vi.setSystemTime(new Date(START - 30 * HOUR + REFUND_MS - 1));
        expect((await get(booking.ref)).data.booking.refund.status).toBe("pending");
        vi.setSystemTime(new Date(START - 30 * HOUR + REFUND_MS));
        const settled = (await get(booking.ref)).data.booking;
        expect(settled.refund).toMatchObject({ status: "refunded", amount: booking.total });
        expect(settled.status).toBe("cancelled");
    });

    it("keeps the booking cancelled when the refund fails", async () => {
        await signIn();
        at(30 * HOUR);
        const booking = confirmed({ failRefund: true });
        await cancel(booking.ref);
        vi.setSystemTime(new Date(START - 30 * HOUR + REFUND_MS));
        const settled = (await get(booking.ref)).data.booking;
        expect(settled.refund.status).toBe("failed");
        expect(settled.status).toBe("cancelled");
        expect(settled.cancellable).toBe(false);
        // A later read does not bring it back.
        vi.setSystemTime(new Date(START - 29 * HOUR));
        expect((await get(booking.ref)).data.booking.status).toBe("cancelled");
    });

    it("can mark a booking so its refund fails (test hook)", async () => {
        await signIn();
        at(30 * HOUR);
        const booking = confirmed();
        failNextRefund(booking.ref);
        await cancel(booking.ref);
        vi.setSystemTime(new Date(START - 30 * HOUR + REFUND_MS));
        expect((await get(booking.ref)).data.booking.refund.status).toBe("failed");
    });

    it("has seeds for a cancellable booking and each refund state", async () => {
        bookFor(["HHB-260418-0610", "HHB-260418-0520", "HHB-260418-0611", "HHB-260418-0612"]);
        await signIn();
        at(30 * HOUR);
        const read = async (ref) => (await get(ref)).data.booking;
        expect((await read("HHB-260418-0610")).status).toBe("confirmed");
        expect((await read("HHB-260418-0610")).cancellable).toBe(true);
        expect((await read("HHB-260418-0731")).cancellable).toBe(false);
        expect((await read("HHB-260418-0520")).refund.status).toBe("refunded");
        expect((await read("HHB-260418-0611")).refund.status).toBe("failed");
        const pending = await read("HHB-260418-0612");
        expect(pending.refund.status).toBe("pending");
        vi.setSystemTime(new Date(START - 30 * HOUR + REFUND_MS));
        expect((await read("HHB-260418-0612")).refund.status).toBe("refunded");
    });
});
