import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { createBooking, reloadBookingsFromStorage } from "../src/mocks/bookings.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { resetMockServer } from "../src/mocks/adapter.js";
import { resetEnvironment } from "./helpers.js";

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
        expect(ga.event.title).toBe("SB19");
        expect(ga.tier).toMatchObject({ id: "ga", vip: false });
        expect(ga.qty).toBe(1);
        expect(ga.total).toBe(2500);
        expect(ga.payment).toMatchObject({ method: "GCash", ref: "7731 0418" });
        expect(ga.email).toBe(mockUsers[0].email);
        expect(ga).not.toHaveProperty("userId");
        expect(ga).not.toHaveProperty("confirmAt");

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
        await signIn();
        const response = await list();
        expect(response.status).toBe(200);
        expect(refs(response)).toEqual(
            expect.arrayContaining([
                "HB-260418-0731",
                "HB-251120-0210",
                "HB-251023-0377",
                "HB-260418-0520",
            ]),
        );
        expect(refs(response)).not.toContain("HB-260418-0999");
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
