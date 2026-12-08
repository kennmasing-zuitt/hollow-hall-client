// Payment requests for a hold. Everything goes through the single API client.
// Card data never comes here: only a provider token (see src/mods/payments/lib/provider.js).
import { api } from "../../api.js";

// Which provider and which ways to pay this hold can use.
// { provider: "ph" | "stripe", providerLabel, testMode, methods: ["gcash", "maya", "card"] }
// TODO(EBS-20): the paths and shapes are guesses until the backend exists.
export async function fetchPaymentOptions(holdId) {
    const { data } = await api.get(`/holds/${encodeURIComponent(holdId)}/payment-options`);
    return data;
}

// Starts a payment. body: { method, token?, newsOptIn }. Rejects with 404 (no hold),
// 409 (a payment is already running or the hold is paid), 410 (the hold has ended) or
// 422 (method not available, or a card without a token).
// Returns { id, method, status: "processing", amount, ref }.
export async function startPayment(holdId, body) {
    const { data } = await api.post(`/holds/${encodeURIComponent(holdId)}/payments`, body);
    return data.payment;
}

// The payment as it stands now. `status` is "processing", "succeeded" or "failed".
// failed has `failureCode`; succeeded has `bookingRef`.
export async function fetchPayment(id) {
    const { data } = await api.get(`/payments/${encodeURIComponent(id)}`);
    return data.payment;
}
