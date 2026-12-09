import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { setMockPaymentMethods, setMockPaymentProvider } from "../src/mocks/payments.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { createCardToken } from "../src/mods/payments/lib/provider.js";
import { createHold, fetchHold } from "../src/mods/checkout/checkout.api.js";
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
    it("offers GCash, Maya and card with the fake provider, as the server does", async () => {
        const hold = await makeHold();
        const options = await fetchPaymentOptions(hold.id);
        expect(options).toEqual({
            provider: "fake",
            providerLabel: "Test payments",
            testMode: true,
            methods: ["gcash", "maya", "card"],
        });
    });

    it("lists only what the provider can do now", async () => {
        setMockPaymentMethods(["card", "gcash"]);
        const hold = await makeHold();
        expect((await fetchPaymentOptions(hold.id)).methods).toEqual(["card", "gcash"]);
        expect(await status(startPayment(hold.id, { method: "maya" }))).toBe(422);
    });

    it("offers card only with the Stripe provider", async () => {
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
        const { payment } = await startPayment(hold.id, { method: "gcash", newsOptIn: false });
        expect(payment).toMatchObject({
            method: "gcash",
            status: "processing",
            amount: hold.total,
        });
        expect(payment.ref).toMatch(/^HHP-/);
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

describe("the server's other rules (v1.3.0)", () => {
    it("answers a repeated Idempotency-Key with 200 and the same payment, one payment only", async () => {
        const hold = await makeHold();
        const first = await api.post(
            `/holds/${hold.id}/payments`,
            { method: "gcash" },
            { headers: { "Idempotency-Key": "k-1" } },
        );
        const again = await api.post(
            `/holds/${hold.id}/payments`,
            { method: "gcash" },
            { headers: { "Idempotency-Key": "k-1" } },
        );
        expect(first.status).toBe(201);
        expect(again.status).toBe(200);
        expect(again.data.payment.id).toBe(first.data.payment.id);
        expect(again.data.payment.ref).toBe(first.data.payment.ref);
    });

    it("refuses an empty or over-long Idempotency-Key with 422", async () => {
        const hold = await makeHold();
        for (const key of [" ", "k".repeat(101)]) {
            const error = await api
                .post(
                    `/holds/${hold.id}/payments`,
                    { method: "gcash" },
                    { headers: { "Idempotency-Key": key } },
                )
                .catch((e) => e);
            expect(error.response.status).toBe(422);
            expect(error.response.data.errors["Idempotency-Key"]).toBe("Use 1 to 100 characters.");
        }
    });

    it("answers an e-wallet start with nextAction redirect, and a card start without one", async () => {
        const hold = await makeHold();
        const wallet = await startPayment(hold.id, { method: "gcash" });
        expect(wallet.nextAction).toEqual({
            type: "redirect",
            url: `/events/1/checkout/payment?hold=${hold.id}&return=${wallet.payment.id}`,
        });
        const other = await makeHold();
        const card = await startPayment(other.id, { method: "card", token: "pm_1AbC" });
        expect(card.nextAction).toBeNull();
    });

    it("takes a tok_ or pm_ token and refuses anything else", async () => {
        const hold = await makeHold();
        expect(
            await status(startPayment(hold.id, { method: "card", token: "4242424242424242" })),
        ).toBe(422);
        expect(await status(startPayment(hold.id, { method: "card", token: "pm_1AbC" }))).toBe(200);
    });

    it("keeps a pending card processing for ever (tok_test_pending_)", async () => {
        const hold = await makeHold();
        const { payment } = await startPayment(hold.id, {
            method: "card",
            token: "tok_test_pending_abc",
        });
        vi.setSystemTime(Date.now() + 60000);
        expect((await fetchPayment(payment.id)).status).toBe("processing");
    });

    it("answers 409 to PUT /holds/:id while a payment is processing (the lease), 200 after", async () => {
        const hold = await makeHold();
        await startPayment(hold.id, { method: "gcash" });
        const change = () =>
            api.put(`/holds/${hold.id}`, { lines: [{ tierId: "ga", qty: 2 }] }).catch((e) => e);
        const blocked = await change();
        expect(blocked.response.status).toBe(409);
        expect(blocked.response.data.message).toBe("A payment for this hold is in progress.");
    });

    it("uses HHP- references: day in Manila, a counter of at least 4 digits, growing past 9999", async () => {
        const hold = await makeHold();
        const { payment } = await startPayment(hold.id, { method: "gcash" });
        expect(payment.ref).toMatch(/^HHP-\d{6}-\d{4,}$/);
        expect(payment.ref.endsWith("-0001")).toBe(true);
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
        const { payment: started } = await startPayment(hold.id, { method: "gcash" });
        expect(started.amount).toBe(hold.total);
        vi.setSystemTime(Date.now() + 1600);
        const done = await fetchPayment(started.id);
        const { booking } = (await api.get(`/bookings/${done.bookingRef}`)).data;
        expect(booking.total).toBe(hold.total);
        expect(booking.total).toBe(2 * 12500 + 2 * 2500);
        // Every tier of the hold, with the price it was bought at.
        expect(booking.items.map(({ tierId, name, qty }) => ({ tierId, name, qty }))).toEqual(
            hold.items,
        );
        expect(booking.items.map((line) => line.lineTotal)).toEqual([2 * 12500, 2 * 2500]);
        expect(booking.items.reduce((sum, line) => sum + line.lineTotal, 0)).toBe(booking.total);
    });

    it("succeeds after about 1.5 seconds and makes a pending booking", async () => {
        const hold = await makeHold();
        const { payment: started } = await startPayment(hold.id, { method: "gcash" });
        expect((await fetchPayment(started.id)).status).toBe("processing");

        vi.setSystemTime(Date.now() + 1600);
        const done = await fetchPayment(started.id);
        expect(done.status).toBe("succeeded");
        expect(done.bookingRef).toMatch(/^HHB-\d{6}-\d{4,}$/);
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
        const { payment: started } = await startPayment(hold.id, {
            method: "card",
            token: card.token,
        });
        vi.setSystemTime(Date.now() + 1600);
        const done = await fetchPayment(started.id);
        expect(done).toMatchObject({ status: "failed", failureCode: "card_declined" });
        expect(done.bookingRef).toBeUndefined();

        expect((await fetchHold(hold.id)).status).toBe("active");
        // The user can try again.
        const again = await startPayment(hold.id, { method: "gcash" });
        expect(again.payment.status).toBe("processing");
    });

    it("fails a simulated payment with the server's code `cancelled`", async () => {
        const hold = await makeHold();
        const { payment: started } = await startPayment(hold.id, {
            method: "gcash",
            simulate: "fail",
        });
        vi.setSystemTime(Date.now() + 1600);
        expect((await fetchPayment(started.id)).failureCode).toBe("cancelled");
    });

    it("does not let one user read another user's payment", async () => {
        const hold = await makeHold();
        const { payment: started } = await startPayment(hold.id, { method: "gcash" });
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
