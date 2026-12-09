// The payment session: the one writer of "the payment of this hold".
//
// The server owns the outcome (hollow-hall-server payments module): a payment is `processing`
// until the server reads the provider and settles it, and only `GET /payments/:id` saying
// `succeeded` with a `bookingRef` proves it. The page never decides. The session keeps the phase,
// the attempt's Idempotency-Key, the poll timer and a pointer (the payment id only, in
// sessionStorage) so a buyer who comes back to the page finds the same payment.
//
// Rules, each one because of how the server works:
// - One attempt = one Idempotency-Key, made when the buyer presses Pay. An answer that may be
//   lost (no response, 5xx) is sent again ONCE with the same key: the server answers 200 with the
//   payment it already made, never a second charge. Still lost: the outcome is `unknown`, and the
//   page never says "you were not charged".
// - A new key only for a new attempt, which the buyer can start only after the server said
//   `failed` (or refused the request). Presses while `starting` or `processing` are ignored.
// - 409 on POST: the hold is read. Paid says so; active resumes the payment of the pointer, and
//   without one the outcome is `unknown`. (The 409 bodies carry no `code`: errorHandler.ts.)
// - `nextAction` { type: "redirect", url }: the pointer is saved, the buyer is sent to `url`, and
//   whatever the way back, the page reads the payment. The redirect never proves a payment.
// - TODO(EBS-93): Kenneth confirms the e-wallet return page. PayMongo returns the buyer to the
//   server's RETURN_PATH (/bookings), not to this page; the pointer finds the payment when the
//   buyer goes back to the payment page, otherwise the server's reconcile settles it.
// - Polling: 3 failed reads in a row, or still `processing` after PAYMENT_UNKNOWN_MS, is `unknown`.
//   Try again reads again (or sends the same attempt again with the same key when no payment id
//   was ever heard of); it never starts a second attempt.
// - Late answers: each answer is checked against the generation (a newer pay/resume, or the end of
//   the page) and the sign-in epoch of api.js. An older answer changes nothing.
import { reactive } from "vue";
import { currentEpoch } from "../../../api.js";
import { isAmbiguous } from "../../checkout/lib/hold.js";
import { newIdempotencyKey } from "../../checkout/lib/idempotency.js";
import { PAYMENT_POLL_MS, PAYMENT_UNKNOWN_MS } from "./payment.js";

export const UNKNOWN_MESSAGE =
    "We could not check your payment. Check your connection and try again. Do not pay twice.";
const NOT_FOUND = "We could not find those tickets.";
const PAID = "These tickets are already paid for.";
const GIVEN_BACK = "These tickets were given back.";
const NOT_ACCEPTED = "That way to pay is not available.";

const BUSY = new Set(["starting", "redirecting", "processing"]);
const pointerKey = (holdId) => `hh-pending-payment:${holdId}`;

function defaultStorage() {
    try {
        return globalThis.sessionStorage ?? null;
    } catch {
        return null;
    }
}

// `apiFns` are { startPayment, fetchPayment, fetchHold } (payments.api.js, checkout.api.js) or
// fakes. `navigate(url)` sends the buyer to the provider's page. `now`, `epoch`, `newKey`,
// `storage` and `timers` are passed in so a test can fake them.
export function createPaymentSession(
    apiFns,
    {
        navigate = (url) => globalThis.location.assign(url),
        now = Date.now,
        epoch = currentEpoch,
        newKey = newIdempotencyKey,
        storage = defaultStorage(),
        pollMs = PAYMENT_POLL_MS,
        unknownMs = PAYMENT_UNKNOWN_MS,
    } = {},
) {
    const session = reactive({
        // idle | starting | redirecting | processing | failed | unknown | ended | unavailable | paid
        phase: "idle",
        payment: null, // { id, method, amount, ref } while the server works on it
        failure: null, // { method, code } after the server said failed
        problem: "", // a sentence for unknown / unavailable / a refused request
        bookingRef: "",
    });

    let generation = 0;
    let attempt = null; // { holdId, body, key, method }: kept until the outcome is known
    let timer = null;
    let endAfterOutcome = false; // the hold ran out while a payment was running

    const token = () => ({ g: generation, ep: epoch() });
    const live = (t) => t.g === generation && t.ep === epoch();

    function begin() {
        generation += 1;
        clearTimeout(timer);
        timer = null;
        return token();
    }

    function remember(holdId, id) {
        try {
            storage?.setItem(pointerKey(holdId), id);
        } catch {
            // Memory is enough while the page stays open.
        }
    }
    function recall(holdId) {
        try {
            return storage?.getItem(pointerKey(holdId)) || "";
        } catch {
            return "";
        }
    }
    function forget(holdId) {
        try {
            storage?.removeItem(pointerKey(holdId));
        } catch {
            // nothing to clear
        }
    }

    const viewOf = (payment) => ({
        id: payment.id,
        method: payment.method,
        amount: payment.amount,
        ref: payment.ref,
    });

    function toUnknown() {
        session.phase = "unknown";
        session.problem = UNKNOWN_MESSAGE;
    }

    function succeeded(holdId, payment) {
        forget(holdId);
        attempt = null;
        session.payment = viewOf(payment);
        session.bookingRef = payment.bookingRef;
        session.phase = "paid";
    }

    function failed(holdId, payment) {
        forget(holdId);
        attempt = null;
        session.failure = { method: payment.method, code: payment.failureCode ?? null };
        session.payment = null;
        session.phase = endAfterOutcome ? "ended" : "failed";
    }

    // The server's answer about a payment, in the session's phase. Returns true when it is final.
    function settle(holdId, payment) {
        if (payment.status === "succeeded" && payment.bookingRef) {
            succeeded(holdId, payment);
            return true;
        }
        if (payment.status === "failed") {
            failed(holdId, payment);
            return true;
        }
        session.payment = viewOf(payment);
        return false;
    }

    // One read of the payment now; later ones follow every `pollMs`.
    async function tick(t, holdId, id, { misses = 0, deadline, first = false }) {
        let payment;
        try {
            payment = await apiFns.fetchPayment(id);
        } catch (error) {
            if (!live(t)) return;
            const status = error.response?.status;
            if (status === 401) return; // api.js sends the buyer to sign in; the pointer stays
            if (status === 404) {
                // The pointer names no payment of this buyer any more.
                forget(holdId);
                if (first) session.phase = "idle";
                else toUnknown();
                return;
            }
            if (misses < 2) schedule(t, holdId, id, { misses: misses + 1, deadline });
            else toUnknown();
            return;
        }
        if (!live(t)) return;
        if (settle(holdId, payment)) return;
        session.phase = "processing";
        if (now() >= deadline) toUnknown();
        else schedule(t, holdId, id, { deadline });
    }

    function schedule(t, holdId, id, state) {
        timer = setTimeout(() => tick(t, holdId, id, state), pollMs);
    }

    function watchPayment(t, holdId, id) {
        session.phase = "processing";
        schedule(t, holdId, id, { deadline: now() + unknownMs });
    }

    // The server refused the POST or it could not be asked.
    async function refused(t, error) {
        const { holdId } = attempt;
        if (isAmbiguous(error)) {
            toUnknown();
            return;
        }
        const status = error.response?.status;
        if (status === 410) {
            attempt = null;
            session.phase = "ended";
        } else if (status === 404) {
            attempt = null;
            session.problem = NOT_FOUND;
            session.phase = "unavailable";
        } else if (status === 409) {
            await conflict(t, holdId);
        } else if (status === 422) {
            attempt = null;
            session.problem = error.response?.data?.message || NOT_ACCEPTED;
            session.phase = "idle";
        } else if (status === 401) {
            // The buyer is on the way to sign in. Nothing was started.
            session.phase = "idle";
        } else {
            // Any other refusal: the server did not take the request, nothing was charged.
            session.failure = { method: attempt.method, code: null };
            attempt = null;
            session.phase = "failed";
        }
    }

    // 409: a payment runs, or the tickets are paid. Only the hold can tell which.
    async function conflict(t, holdId) {
        let hold;
        try {
            hold = await apiFns.fetchHold(holdId);
        } catch {
            if (live(t)) toUnknown();
            return;
        }
        if (!live(t)) return;
        if (hold.status === "paid") {
            attempt = null;
            session.problem = PAID;
            session.phase = "unavailable";
        } else if (hold.status === "released") {
            attempt = null;
            session.problem = GIVEN_BACK;
            session.phase = "unavailable";
        } else if (hold.status === "expired") {
            attempt = null;
            session.phase = "ended";
        } else if (recall(holdId)) {
            attempt = null;
            await follow(holdId, { first: false });
        } else {
            toUnknown();
        }
    }

    async function send(t) {
        const { holdId, body, key } = attempt;
        let data;
        try {
            try {
                data = await apiFns.startPayment(holdId, body, { key });
            } catch (error) {
                if (!isAmbiguous(error) || !live(t)) throw error;
                // The answer may be lost and the payment may exist: the same key gets it back.
                data = await apiFns.startPayment(holdId, body, { key });
            }
        } catch (error) {
            if (live(t)) await refused(t, error);
            return;
        }
        if (!live(t)) return;
        const { payment, nextAction } = data;
        session.payment = viewOf(payment);
        if (settle(holdId, payment)) return;
        remember(holdId, payment.id);
        attempt = { ...attempt, body: { method: body.method } }; // the token is not needed again
        if (nextAction?.type === "redirect" && nextAction.url) {
            session.phase = "redirecting";
            navigate(nextAction.url);
            return;
        }
        watchPayment(t, holdId, payment.id);
    }

    // Press Pay. `tokenize()` (card only) resolves { token } or null when a field is wrong.
    async function pay(holdId, { method, newsOptIn = false, tokenize = null, simulate = false }) {
        if (session.phase !== "idle" && session.phase !== "failed") return;
        const before = { phase: session.phase, failure: session.failure };
        const t = begin();
        session.phase = "starting";
        session.problem = "";
        endAfterOutcome = false;
        const body = { method, newsOptIn };
        if (tokenize) {
            const card = await tokenize();
            if (!live(t)) return;
            if (!card) {
                session.phase = before.phase;
                session.failure = before.failure;
                return;
            }
            body.token = card.token;
        }
        if (simulate) body.simulate = "fail";
        attempt = { holdId, body, key: newKey(), method };
        session.failure = null;
        await send(t);
    }

    // The page was opened (or opened again) for this hold: a payment this buyer started and has
    // not seen the end of is read at once. Resolves true when there is one.
    async function resume(holdId) {
        if (BUSY.has(session.phase) && session.phase !== "redirecting") return true;
        if (!recall(holdId)) return false;
        await follow(holdId, { first: true });
        return session.phase !== "idle";
    }

    // Reads the payment the pointer names, then keeps asking.
    async function follow(holdId, { first }) {
        const id = recall(holdId);
        const t = begin();
        session.phase = "processing";
        session.problem = "";
        await tick(t, holdId, id, { deadline: now() + unknownMs, first });
    }

    // Try again after `unknown`: read the payment again, or send the same attempt with the same key.
    async function retry(holdId) {
        const id = session.payment?.id || recall(holdId);
        const t = begin();
        session.problem = "";
        if (id) {
            session.phase = "processing";
            await tick(t, holdId, id, { deadline: now() + unknownMs });
        } else if (attempt) {
            session.phase = "starting";
            await send(t);
        } else {
            session.phase = "idle";
        }
    }

    // The hold ran out. A payment that is running is left to finish first.
    function holdEnded() {
        if (BUSY.has(session.phase)) endAfterOutcome = true;
        else if (session.phase !== "paid") session.phase = "ended";
    }

    // The page is gone: no answer may change it. The pointer stays for the way back.
    function dispose() {
        generation += 1;
        clearTimeout(timer);
        timer = null;
    }

    return Object.assign(session, { pay, resume, retry, holdEnded, dispose });
}
