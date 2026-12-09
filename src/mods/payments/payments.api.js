// Payment requests for a hold (hollow-hall-server v1.3.0, payments module). Everything goes
// through the single API client. Card data never comes here: only a provider token
// (`tok_...` from the stand-in or `pm_...` from Stripe.js, see lib/provider.js and lib/stripe.js).
import { api } from "../../api.js";

// Which provider and which ways to pay this hold can use.
// { provider: "stripe" | "paymongo" | "fake", providerLabel, testMode, methods: ["gcash", "maya", "card"] }
// `methods` lists only what the provider can do now. 404: no such hold. 503 PAYMENTS_UNAVAILABLE.
export async function fetchPaymentOptions(holdId) {
    const { data } = await api.get(`/holds/${encodeURIComponent(holdId)}/payment-options`);
    return data;
}

// Starts a payment. body: { method, token?, newsOptIn }. `key` is the attempt's Idempotency-Key:
// the same key sent again answers 200 with the same payment, never a second charge.
// Rejects with 404 (no hold), 409 (a payment is already running or the hold is paid), 410 (the
// hold has ended) or 422 (method not available, bad token, amount too small).
// Returns { payment: { id, method, status, amount, ref, failureCode? }, nextAction? } where
// nextAction is { type: "redirect", url }: the buyer approves the payment there (GCash, Maya).
export async function startPayment(holdId, body, { key } = {}) {
    const { data } = await api.post(`/holds/${encodeURIComponent(holdId)}/payments`, body, {
        ...(key ? { headers: { "Idempotency-Key": key } } : {}),
    });
    return { payment: data.payment, nextAction: data.nextAction ?? null };
}

// The payment as it stands now. `status` is "processing", "succeeded" or "failed".
// failed has `failureCode`; succeeded has `bookingRef`. Only this read proves a payment.
export async function fetchPayment(id) {
    const { data } = await api.get(`/payments/${encodeURIComponent(id)}`);
    return data.payment;
}
