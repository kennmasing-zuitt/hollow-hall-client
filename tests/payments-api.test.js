import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { setMockPaymentProvider } from "../src/mocks/payments.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { createCardToken } from "../src/mods/payments/lib/provider.js";
import { createHold, fetchHold, updateHold } from "../src/mods/checkout/checkout.api.js";
import {
    fetchPayment,
    fetchPaymentOptions,
    startPayment,
} from "../src/mods/payments/payments.api.js";
import { resetEnvironment } from "./helpers.js";

const START = new Date("2026-12-01T10:00:00.000Z");

const makeHold = () => createHold({ eventId: "1", tierId: "ga", qty: 1 });
const status = async (promise) => {
    try {
        await promise;
        return 200;
    } catch (error) {
        return error.response.status;
    }
};

beforeEach(async () => {
    resetEnvironment();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(START);
    await api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });
});

afterEach(() => {
    vi.useRealTimers();
});

describe("payment options", () => {
    it("offers GCash, Maya and card with the PH provider", async () => {
        const hold = await makeHold();
        const options = await fetchPaymentOptions(hold.id);
        expect(options.provider).toBe("ph");
        expect(options.methods).toEqual(["gcash", "maya", "card"]);
        expect(options.testMode).toBe(true);
    });

    it("offers card only with the Stripe fallback", async () => {
        setMockPaymentProvider("stripe");
        const hold = await makeHold();
        const options = await fetchPaymentOptions(hold.id);
        expect(options.provider).toBe("stripe");
        expect(options.methods).toEqual(["card"]);
        expect(await status(startPayment(hold.id, { method: "gcash" }))).toBe(422);
    });

    it("answers 404 for an unknown hold", async () => {
        expect(await status(fetchPaymentOptions("hold_nope"))).toBe(404);
        expect(await status(startPayment("hold_nope", { method: "gcash" }))).toBe(404);
    });
});

describe("starting a payment", () => {
    it("starts as processing and never shows card data or the outcome", async () => {
        const hold = await makeHold();
        const payment = await startPayment(hold.id, { method: "gcash", newsOptIn: false });
        expect(payment).toMatchObject({
            method: "gcash",
            status: "processing",
            amount: hold.total,
        });
        expect(payment.ref).toMatch(/^HP-/);
        expect(payment.failureCode).toBeUndefined();
        expect(payment.bookingRef).toBeUndefined();
    });

    it("wants a token for a card", async () => {
        const hold = await makeHold();
        expect(await status(startPayment(hold.id, { method: "card" }))).toBe(422);
        expect(await status(startPayment(hold.id, { method: "paypal" }))).toBe(422);
    });

    it("refuses a second payment while one is running", async () => {
        const hold = await makeHold();
        await startPayment(hold.id, { method: "gcash" });
        expect(await status(startPayment(hold.id, { method: "maya" }))).toBe(409);
    });

    it("answers 410 after the hold has ended", async () => {
        const hold = await makeHold();
        vi.setSystemTime(new Date(Date.parse(hold.expiresAt) + 1000));
        expect(await status(startPayment(hold.id, { method: "gcash" }))).toBe(410);
    });

    it("answers 410 for a released hold", async () => {
        const hold = await makeHold();
        await api.delete(`/holds/${hold.id}`);
        expect(await status(startPayment(hold.id, { method: "gcash" }))).toBe(410);
    });
});

describe("an empty hold", () => {
    it("cannot be paid for: 422 and no payment or booking", async () => {
        const hold = await makeHold();
        await updateHold(hold.id, []);
        expect(await status(startPayment(hold.id, { method: "gcash" }))).toBe(422);
        try {
            await startPayment(hold.id, { method: "gcash" });
        } catch (error) {
            expect(error.response.data.message).toBe("Choose at least one ticket.");
        }
        expect((await fetchHold(hold.id)).status).toBe("active");
        const list = await api.get("/bookings");
        // The only free booking is the seeded Figma demo one (EBS-42).
        const free = list.data.bookings.filter((b) => b.total === 0).map((b) => b.ref);
        expect(free).toEqual(["HB-260509-0214"]);
    });
});

describe("finishing a payment", () => {
    it("makes a booking whose total is the hold total, also for mixed tiers", async () => {
        const hold = await createHold({
            eventId: "1",
            lines: [
                { tierId: "vip", qty: 2 },
                { tierId: "ga", qty: 2 },
            ],
        });
        const started = await startPayment(hold.id, { method: "gcash" });
        expect(started.amount).toBe(hold.total);
        vi.setSystemTime(Date.now() + 1600);
        const done = await fetchPayment(started.id);
        const { booking } = (await api.get(`/bookings/${done.bookingRef}`)).data;
        expect(booking.total).toBe(hold.total);
        expect(booking.total).toBe(2 * 12500 + 2 * 2500);
        expect(booking.items).toEqual(hold.items);
    });

    it("succeeds after about 1.5 seconds and makes a pending booking", async () => {
        const hold = await makeHold();
        const started = await startPayment(hold.id, { method: "gcash" });
        expect((await fetchPayment(started.id)).status).toBe("processing");

        vi.setSystemTime(Date.now() + 1600);
        const done = await fetchPayment(started.id);
        expect(done.status).toBe("succeeded");
        expect(done.bookingRef).toMatch(/^HB-/);
        expect((await fetchHold(hold.id)).status).toBe("paid");

        // Confirmed only after the server checks the payment (FE-011).
        const pending = await api.get(`/bookings/${done.bookingRef}`);
        expect(pending.data.booking.status).toBe("pending");
        vi.setSystemTime(Date.now() + 7000);
        const confirmed = await api.get(`/bookings/${done.bookingRef}`);
        expect(confirmed.data.booking.status).toBe("confirmed");
    });

    it("fails with a reason for a declined card and keeps the hold active", async () => {
        const hold = await makeHold();
        const card = await createCardToken({
            number: "4000 0000 0000 0002",
            expiry: "08 / 29",
            cvc: "123",
            name: "Kenneth Masing",
        });
        const started = await startPayment(hold.id, { method: "card", token: card.token });
        vi.setSystemTime(Date.now() + 1600);
        const done = await fetchPayment(started.id);
        expect(done).toMatchObject({ status: "failed", failureCode: "card_declined" });
        expect(done.bookingRef).toBeUndefined();

        expect((await fetchHold(hold.id)).status).toBe("active");
        // The user can try again.
        const again = await startPayment(hold.id, { method: "gcash" });
        expect(again.status).toBe("processing");
    });

    it("fails a simulated payment with Cancelled in app", async () => {
        const hold = await makeHold();
        const started = await startPayment(hold.id, { method: "gcash", simulate: "fail" });
        vi.setSystemTime(Date.now() + 1600);
        expect((await fetchPayment(started.id)).failureCode).toBe("cancelled_in_app");
    });

    it("does not let one user read another user's payment", async () => {
        const hold = await makeHold();
        const started = await startPayment(hold.id, { method: "gcash" });
        await api.post("/auth/sign-out");
        await api.post("/auth/sign-in", { email: mockUsers[1].email, password: MOCK_PASSWORD });
        expect(await status(fetchPayment(started.id))).toBe(404);
    });
});

describe("the provider adapter", () => {
    it("returns a test token, the brand and the last 4 digits only", async () => {
        const card = await createCardToken({
            number: "4242 4242 4242 4242",
            expiry: "08 / 29",
            cvc: "123",
            name: "Kenneth Masing",
        });
        expect(card.token).toMatch(/^tok_test_/);
        expect(card.brand).toBe("visa");
        expect(card.last4).toBe("4242");
        expect(JSON.stringify(card)).not.toContain("4242424242424242");
    });

    it("rejects wrong fields", async () => {
        await expect(
            createCardToken({ number: "12", expiry: "", cvc: "", name: "" }),
        ).rejects.toMatchObject({
            errors: expect.objectContaining({ number: expect.any(String) }),
        });
    });
});
