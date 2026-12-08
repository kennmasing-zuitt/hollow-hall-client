// Mock "server" side of payments (EBS-20). The browser never decides if a payment worked:
// it starts one, then asks until the server says "succeeded" or "failed". A successful
// payment makes a pending booking (mocks/bookings.js), which the server confirms later.
//
// No provider SDK and no card fields here: the card path only gets a provider token, and
// the token is not kept. Payments live in this module's memory and are mirrored to
// sessionStorage ("hh-mock-payments") the same way as holds. resetPayments() clears both.
//
// TODO(EBS-20): paths, field names and the payment shape are guesses until the backend exists.
import { createBooking } from "./bookings.js";
import { nextRef } from "./refs.js";
import { findHold, holdStatus, markHoldPaid } from "./holds.js";

const STORAGE_KEY = "hh-mock-payments";
const SETTLE_MS = 1500;

const PROVIDERS = {
    ph: { providerLabel: "PH payment provider", methods: ["gcash", "maya", "card"] },
    stripe: { providerLabel: "Stripe", methods: ["card"] },
};

let payments = null; // loaded on first use
let providerOverride = null;

// For tests: "ph" or "stripe". resetPayments() puts it back.
export function setMockPaymentProvider(provider) {
    providerOverride = provider;
}

// TODO(EBS-20): placeholder label for the provider, until the real one is chosen.
function provider() {
    const wanted = providerOverride ?? import.meta.env.VITE_PAYMENT_PROVIDER ?? "ph";
    return PROVIDERS[wanted] ? wanted : "ph";
}

function load() {
    if (payments) return payments;
    try {
        payments = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]");
    } catch {
        payments = [];
    }
    return payments;
}

function save() {
    try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payments));
    } catch {
        // Memory is enough when web storage is not there.
    }
}

export function resetPayments() {
    payments = [];
    providerOverride = null;
    try {
        sessionStorage.removeItem(STORAGE_KEY);
    } catch {
        // nothing to clear
    }
}

const randomPart = (size) =>
    (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2))
        .replaceAll("-", "")
        .slice(0, size);

// The payment as the client sees it: no owner, no hold link, no timer.
function present(payment) {
    settle(payment);
    const { id, method, status, amount, ref, failureCode, bookingRef } = payment;
    return {
        id,
        method,
        status,
        amount,
        ref,
        ...(status === "failed" ? { failureCode } : {}),
        ...(status === "succeeded" ? { bookingRef } : {}),
    };
}

// After a short wait the provider has answered. This is the mock "server hears back".
function settle(payment) {
    if (payment.status !== "processing" || Date.now() < payment.settleAt) return;
    if (payment.failureCode) {
        payment.status = "failed";
    } else {
        const hold = findHold(payment.holdId, { id: payment.userId });
        const booking = createBooking({
            hold,
            userId: payment.userId,
            status: "pending",
            paymentRef: payment.ref,
        });
        markHoldPaid(hold);
        payment.status = "succeeded";
        payment.bookingRef = booking.ref;
    }
    save();
}

// GET /holds/:id/payment-options
export function getPaymentOptions(holdId, user) {
    if (!findHold(holdId, user)) return [404, { message: "Hold not found." }];
    const name = provider();
    return [
        200,
        {
            provider: name,
            providerLabel: PROVIDERS[name].providerLabel,
            testMode: true,
            methods: PROVIDERS[name].methods,
        },
    ];
}

// What the token says. The mock provider put the outcome in the test token.
function failureFor(body) {
    if (body.simulate === "fail") return "cancelled_in_app";
    if (body.method !== "card") return null;
    if (body.token.startsWith("tok_test_declined_")) return "card_declined";
    if (body.token.startsWith("tok_test_nofunds_")) return "insufficient_funds";
    return null;
}

// POST /holds/:id/payments { method, token?, newsOptIn, simulate? }
export function createPayment(holdId, body, user) {
    const hold = findHold(holdId, user);
    if (!hold) return [404, { message: "Hold not found." }];

    const status = holdStatus(hold);
    if (status === "expired" || status === "released") {
        return [410, { message: "The hold has ended." }];
    }
    if (status === "paid") return [409, { message: "These tickets are already paid for." }];
    if (!hold.qty || !hold.items?.length) {
        return [422, { message: "Choose at least one ticket.", errors: { qty: "Required." } }];
    }
    if (load().some((p) => p.holdId === hold.id && p.status === "processing")) {
        return [409, { message: "A payment is already in progress." }];
    }

    const method = String(body?.method ?? "");
    if (!PROVIDERS[provider()].methods.includes(method)) {
        return [
            422,
            { message: "That way to pay is not available.", errors: { method: "Invalid." } },
        ];
    }
    if (method === "card" && !/^tok_/.test(String(body?.token ?? ""))) {
        return [422, { message: "Card details are missing.", errors: { token: "Required." } }];
    }

    const payment = {
        id: `pay_${randomPart(8)}`,
        holdId: hold.id,
        userId: user.id,
        method,
        status: "processing",
        amount: hold.total,
        ref: nextRef(
            "HHP",
            load().map((p) => p.ref),
        ),
        failureCode: failureFor({ ...body, method, token: String(body?.token ?? "") }),
        settleAt: Date.now() + SETTLE_MS,
    };
    load().push(payment);
    save();
    return [201, { payment: present(payment) }];
}

// GET /payments/:id
export function getPayment(id, user) {
    const payment = load().find((p) => p.id === id && p.userId === user.id);
    return payment
        ? [200, { payment: present(payment) }]
        : [404, { message: "Payment not found." }];
}
