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
        expect((await get("HB-260418-0731")).status).toBe(401);
    });

    it("answers 404 for a reference that does not exist", async () => {
        await signIn();
        expect((await get("HB-000000-0000")).status).toBe(404);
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
        const ga = (await get("HB-260418-0731")).data.booking;
        expect(ga.status).toBe("confirmed");
        expect(ga.event.title).toBe("WAKAS AT SIMULA");
        expect(ga.tier).toMatchObject({ id: "ga", vip: false });
        expect(ga.qty).toBe(1);
        expect(ga.total).toBe(2500);
        expect(ga.payment).toMatchObject({ method: "GCash", ref: "7731 0418" });
        expect(ga.email).toBe(mockUsers[0].email);
        expect(ga).not.toHaveProperty("userId");
        expect(ga).not.toHaveProperty("confirmAt");

        bookFor("HB-260418-0802"); // seeded for another buyer: this test owns it
        const vip = (await get("HB-260418-0802")).data.booking;
        expect(vip).toMatchObject({ status: "confirmed", qty: 2 });
        expect(vip.tier.vip).toBe(true);
        expect(vip.tier.inclusions).toContain("Front pit standing");

        expect((await get("HB-260418-0644")).data.booking.status).toBe("failed");
        expect((await get("HB-260418-0915")).data.booking.status).toBe("pending");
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
        expect((await get("HB-260418-0915")).data.booking.status).toBe("pending");
        vi.setSystemTime(new Date(NOW.getTime() + 7 * SECOND));
        expect((await get("HB-260418-0915")).data.booking.status).toBe("confirmed");
    });

    it("reads the same bookings again after the module memory is gone (a reload)", async () => {
        await signIn();
        const booking = createBooking({ hold, userId: mockUsers[0].id, status: "confirmed" });
        reloadBookingsFromStorage();
        const again = (await get(booking.ref)).data.booking;
        expect(again).toMatchObject({ ref: booking.ref, status: "confirmed", qty: 2 });
        expect((await get("HB-260418-0731")).data.booking.status).toBe("confirmed");
    });

    it("resetMockServer clears created bookings", async () => {
        await signIn();
        const booking = createBooking({ hold, userId: mockUsers[0].id, status: "confirmed" });
        resetMockServer();
        await signIn();
        expect((await get(booking.ref)).status).toBe(404);
        expect((await get("HB-260418-0731")).status).toBe(200);
    });
});

describe("GET /bookings", () => {
    const list = () => api.get("/bookings", { validateStatus: () => true });
    const refs = (response) => response.data.bookings.map((b) => b.ref);

    it("answers 401 when signed out", async () => {
        expect((await list()).status).toBe(401);
    });

    it("lists only the signed-in user's bookings, without owner or server timer", async () => {
        bookFor("HB-260418-0520");
        await signIn();
        const response = await list();
        expect(response.status).toBe(200);
        expect(refs(response)).toEqual(
            expect.arrayContaining([
                "HB-260418-0731",
                "HB-251120-0210",
                "HB-260418-0520",
                "HB-260509-0214",
            ]),
        );
        // Still processing or not paid: not a ticket yet, so not in the list (but open by reference).
        expect(refs(response)).not.toContain("HB-260418-0915");
        expect(refs(response)).not.toContain("HB-260418-0644");
        expect(refs(response)).not.toContain("HB-260418-0999");
        // The first user's own list is the Figma sample plus what the test handed over.
        expect(refs(response)).not.toContain("HB-260418-0802");
        for (const booking of response.data.bookings) {
            expect(booking).not.toHaveProperty("userId");
            expect(booking).not.toHaveProperty("confirmAt");
        }
        expect(response.data.bookings.find((b) => b.ref === "HB-260418-0520").status).toBe(
            "cancelled",
        );
    });

    it("lists only the other user's own booking for them", async () => {
        await signIn(mockUsers[1]);
        expect(refs(await list())).toEqual(["HB-260418-0999"]);
    });
});

describe("booking QR code payload", () => {
    const list = () => api.get("/bookings", { validateStatus: () => true });
    const REFS = [
        "HB-260418-0731",
        "HB-260418-0802",
        "HB-260418-0915",
        "HB-260418-0644",
        "HB-260418-0520",
        "HB-251120-0210",
    ];

    it("is HHB1:<ref> and nothing else, for every seeded booking", async () => {
        bookFor(REFS);
        await signIn();
        for (const ref of REFS) {
            const { data } = await get(ref);
            expect(data.booking.qrCode).toBe(`HHB1:${ref}`);
        }
    });

    it("is also on the list and on a booking read back from storage", async () => {
        await signIn();
        const { data } = await list();
        for (const booking of data.bookings) expect(booking.qrCode).toBe(`HHB1:${booking.ref}`);

        const booking = createBooking({ hold, userId: mockUsers[0].id, status: "confirmed" });
        reloadBookingsFromStorage();
        expect((await get(booking.ref)).data.booking.qrCode).toBe(`HHB1:${booking.ref}`);
    });

    it("holds no name, email, user id or payment reference", async () => {
        await signIn();
        const { booking } = (await get("HB-260418-0731")).data;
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
        expect((await cancel("HB-260418-0731")).status).toBe(401);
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
        bookFor("HB-260418-0520");
        await signIn();
        for (const ref of ["HB-260418-0915", "HB-260418-0644", "HB-260418-0520"]) {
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
        expect((await cancel("HB-260418-0999")).status).toBe(404);
        expect((await cancel("HB-000000-0000")).status).toBe(404);
        await api.post("/auth/sign-out");
        await signIn(mockUsers[1]);
        expect((await get("HB-260418-0999")).data.booking.status).toBe("confirmed");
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
        bookFor(["HB-260418-0610", "HB-260418-0520", "HB-260418-0611", "HB-260418-0612"]);
        await signIn();
        at(30 * HOUR);
        const read = async (ref) => (await get(ref)).data.booking;
        expect((await read("HB-260418-0610")).status).toBe("confirmed");
        expect((await read("HB-260418-0610")).cancellable).toBe(true);
        expect((await read("HB-260418-0731")).cancellable).toBe(false);
        expect((await read("HB-260418-0520")).refund.status).toBe("refunded");
        expect((await read("HB-260418-0611")).refund.status).toBe("failed");
        const pending = await read("HB-260418-0612");
        expect(pending.refund.status).toBe("pending");
        vi.setSystemTime(new Date(START - 30 * HOUR + REFUND_MS));
        expect((await read("HB-260418-0612")).refund.status).toBe("refunded");
    });
});
