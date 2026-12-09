// Mock "server" side of payments, in the shape of hollow-hall-server v1.3.0 (payments module).
// The browser never decides if a payment worked: it starts one, then asks until the server says
// "succeeded" or "failed". A successful payment makes a pending booking (mocks/bookings.js),
// which the server confirms later.
//
// What the real server does and this mock copies: `provider` is "fake" (the server's local
// provider, label "Test payments"), `refs` are HHP-YYMMDD-NNNN from `nextRef`, an
// Idempotency-Key repeated by the same user answers 200 with the same payment, an e-wallet
// (GCash, Maya) answers with `nextAction: { type: "redirect", url }`, a failed payment has the
// provider's short `failureCode`, a hold that has a payment in flight refuses PUT /holds/:id
// with 409 (the lease, mocks/holds.js), and a token must be `tok_...` or `pm_...`.
//
// No provider SDK and no card fields here: the card path only gets a provider token, and
// the token is not kept. Payments live in this module's memory and are mirrored to
// sessionStorage ("hh-mock-payments") the same way as holds. resetPayments() clears both.
import { createBooking } from "./bookings.js";
import { nextRef } from "./refs.js";
import { findHold, holdStatus, markHoldPaid, setPaymentLease } from "./holds.js";

const STORAGE_KEY = "hh-mock-payments";
const METHODS_KEY = "hh-mock-payment-methods";
const SETTLE_MS = 1500;
const KEY_MESSAGE = "Use 1 to 100 characters.";
const ALL_METHODS = ["gcash", "maya", "card"];

const PROVIDERS = {
    fake: { providerLabel: "Test payments", methods: ALL_METHODS },
    stripe: { providerLabel: "Stripe", methods: ["card"] },
};

let payments = null; // loaded on first use
let providerOverride = null;
let methodsOverride = null;

// For tests: "fake" or "stripe". resetPayments() puts it back.
export function setMockPaymentProvider(provider) {
    providerOverride = provider;
}

// For tests: the ways to pay the provider lists now (an array), or null for its own list.
// The verify flow sets the same switch in sessionStorage ("hh-mock-payment-methods", a comma
// list) to show a row turning on by itself when the options list it again.
export function setMockPaymentMethods(methods) {
    methodsOverride = methods;
}

function provider() {
    const wanted = providerOverride ?? import.meta.env.VITE_PAYMENT_PROVIDER ?? "fake";
    return PROVIDERS[wanted] ? wanted : "fake";
}

function methods() {
    if (methodsOverride) return methodsOverride;
    try {
        const stored = sessionStorage.getItem(METHODS_KEY);
        if (stored !== null) return stored.split(",").filter(Boolean);
    } catch {
        // no web storage: the provider's own list
    }
    return PROVIDERS[provider()].methods;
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
    methodsOverride = null;
    try {
        sessionStorage.removeItem(STORAGE_KEY);
        sessionStorage.removeItem(METHODS_KEY);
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
    // A pending card (token `tok_test_pending_`) waits for ever, like the fake provider's.
    if (payment.status !== "processing" || payment.pending || Date.now() < payment.settleAt) return;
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
            methods: methods(),
        },
    ];
}

// What the token says. The mock provider put the outcome in the test token.
function failureFor(body) {
    if (body.simulate === "fail") return "cancelled";
    if (body.method !== "card") return null;
    if (body.token.startsWith("tok_test_declined_")) return "card_declined";
    if (body.token.startsWith("tok_test_nofunds_")) return "insufficient_funds";
    return null;
}

// Where the buyer approves an e-wallet payment. The real provider's page is another site; the
// mock's is this app's own payment page (the same tab, so mock state survives), with the payment
// id in `return`.
const redirectOf = (payment) => ({
    type: "redirect",
    url: `/events/${payment.eventId}/checkout/payment?hold=${payment.holdId}&return=${payment.id}`,
});

const answerOf = (payment, status) => [
    status,
    {
        payment: present(payment),
        ...(payment.method !== "card" && payment.status === "processing"
            ? { nextAction: redirectOf(payment) }
            : {}),
    },
];

// POST /holds/:id/payments { method, token?, newsOptIn, simulate? }  + Idempotency-Key
export function createPayment(holdId, body, user, key) {
    let text;
    if (key !== undefined && key !== null) {
        text = String(key).trim();
        if (!text || text.length > 100) {
            return [
                422,
                {
                    message: "Check the highlighted fields.",
                    errors: { "Idempotency-Key": KEY_MESSAGE },
                },
            ];
        }
    }
    const hold = findHold(holdId, user);
    if (!hold) return [404, { message: "Hold not found." }];

    if (text) {
        const same = load().find((p) => p.userId === user.id && p.idempotencyKey === text);
        if (same) {
            return same.holdId === hold.id
                ? answerOf(same, 200)
                : [409, { message: "That Idempotency-Key was used for another hold." }];
        }
    }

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
    if (!methods().includes(method)) {
        return [
            422,
            { message: "That way to pay is not available.", errors: { method: "Invalid." } },
        ];
    }
    const cardToken = String(body?.token ?? "");
    if (method === "card" && !cardToken) {
        return [422, { message: "Card details are missing.", errors: { token: "Required." } }];
    }
    if (method === "card" && !/^(tok|pm)_[A-Za-z0-9_]+$/.test(cardToken)) {
        return [422, { message: "Check the highlighted fields.", errors: { token: "Invalid." } }];
    }

    const payment = {
        id: `pay_${randomPart(8)}`,
        holdId: hold.id,
        eventId: hold.eventId,
        userId: user.id,
        method,
        status: "processing",
        amount: hold.total,
        ref: nextRef(
            "HHP",
            load().map((p) => p.ref),
        ),
        failureCode: failureFor({ ...body, method, token: cardToken }),
        pending: method === "card" && cardToken.startsWith("tok_test_pending_"),
        settleAt: Date.now() + SETTLE_MS,
        ...(text ? { idempotencyKey: text } : {}),
    };
    load().push(payment);
    save();
    return answerOf(payment, 201);
}

// GET /payments/:id
export function getPayment(id, user) {
    const payment = load().find((p) => p.id === id && p.userId === user.id);
    return payment
        ? [200, { payment: present(payment) }]
        : [404, { message: "Payment not found." }];
}

// The lease the server puts on a hold while a payment of it is in flight (updateHold.ts).
setPaymentLease((holdId) => load().some((p) => p.holdId === holdId && p.status === "processing"));
