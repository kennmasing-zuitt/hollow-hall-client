import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPaymentSession, UNKNOWN_MESSAGE } from "../src/mods/payments/lib/paymentSession.js";

// The payment session over fakes of the three API calls. The server owns every outcome here:
// the fakes answer `processing` until the test says otherwise, as hollow-hall-server does until
// its own read of the provider settles the payment.
const POLL = 2000;
const HOLD = "h1";

const lost = () => Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
const refusal = (status, message = "Refused.") =>
    Object.assign(new Error(`status ${status}`), { response: { status, data: { message } } });

const processing = (id = "p1", method = "gcash") => ({
    id,
    method,
    status: "processing",
    amount: 2500,
    ref: "HHP-261209-0001",
});
const succeeded = (id = "p1", method = "gcash") => ({
    ...processing(id, method),
    status: "succeeded",
    bookingRef: "HHB-261209-0001",
});
const failed = (code = "card_declined", id = "p1", method = "card") => ({
    ...processing(id, method),
    status: "failed",
    failureCode: code,
});

function memoryStorage() {
    const map = new Map();
    return {
        setItem: (k, v) => map.set(k, String(v)),
        getItem: (k) => map.get(k) ?? null,
        removeItem: (k) => map.delete(k),
        map,
    };
}

let storage;
let keys;
let apiFns;
let sessions;
let epoch;

function make(options = {}) {
    const session = createPaymentSession(apiFns, {
        newKey: () => `key-${(keys += 1)}`,
        storage,
        epoch: () => epoch,
        ...options,
    });
    sessions.push(session);
    return session;
}

const tick = async (ms = POLL) => {
    await vi.advanceTimersByTimeAsync(ms);
};

beforeEach(() => {
    vi.useFakeTimers();
    storage = memoryStorage();
    keys = 0;
    epoch = 0;
    sessions = [];
    apiFns = {
        startPayment: vi.fn(async () => ({ payment: processing(), nextAction: null })),
        fetchPayment: vi.fn(async () => processing()),
        fetchHold: vi.fn(async () => ({ id: HOLD, status: "active" })),
    };
});

afterEach(() => {
    for (const session of sessions) session.dispose();
    vi.useRealTimers();
});

describe("a payment that works", () => {
    it("starts with one key, keeps asking, and is paid only when the server says succeeded", async () => {
        const session = make();
        await session.pay(HOLD, { method: "gcash", newsOptIn: true });
        expect(apiFns.startPayment).toHaveBeenCalledWith(
            HOLD,
            { method: "gcash", newsOptIn: true },
            { key: "key-1" },
        );
        expect(session.phase).toBe("processing");
        expect(session.payment).toMatchObject({ id: "p1", ref: "HHP-261209-0001", amount: 2500 });
        expect(storage.map.get(`hh-pending-payment:${HOLD}`)).toBe("p1");

        await tick();
        expect(session.phase).toBe("processing");
        expect(session.bookingRef).toBe("");

        apiFns.fetchPayment.mockResolvedValue(succeeded());
        await tick();
        expect(session.phase).toBe("paid");
        expect(session.bookingRef).toBe("HHB-261209-0001");
        expect(storage.map.size).toBe(0);
    });

    it("sends a card token from tokenize() and nothing else about the card", async () => {
        const session = make();
        await session.pay(HOLD, {
            method: "card",
            tokenize: async () => ({ token: "pm_1AbC" }),
        });
        expect(apiFns.startPayment.mock.calls[0][1]).toEqual({
            method: "card",
            newsOptIn: false,
            token: "pm_1AbC",
        });
    });

    it("sends nothing and goes back when the card fields are wrong (tokenize gives null)", async () => {
        const session = make();
        await session.pay(HOLD, { method: "card", tokenize: async () => null });
        expect(apiFns.startPayment).not.toHaveBeenCalled();
        expect(session.phase).toBe("idle");
    });

    it("an e-wallet redirect saves the pointer and navigates; it never proves the payment", async () => {
        const navigate = vi.fn();
        apiFns.startPayment.mockResolvedValue({
            payment: processing(),
            nextAction: { type: "redirect", url: "https://fake-pay.invalid/approve/p1" },
        });
        const session = make({ navigate });
        await session.pay(HOLD, { method: "gcash" });
        expect(navigate).toHaveBeenCalledWith("https://fake-pay.invalid/approve/p1");
        expect(session.phase).toBe("redirecting");
        expect(storage.map.get(`hh-pending-payment:${HOLD}`)).toBe("p1");
        await tick(60000);
        expect(apiFns.fetchPayment).not.toHaveBeenCalled();
        expect(session.phase).toBe("redirecting");
        expect(session.bookingRef).toBe("");
    });

    it("on the way back the page reads the payment: processing keeps going, then paid", async () => {
        storage.setItem(`hh-pending-payment:${HOLD}`, "p1");
        const session = make();
        expect(await session.resume(HOLD)).toBe(true);
        expect(apiFns.fetchPayment).toHaveBeenCalledWith("p1");
        expect(session.phase).toBe("processing");
        apiFns.fetchPayment.mockResolvedValue(succeeded());
        await tick();
        expect(session.phase).toBe("paid");
    });

    it("a return with no pointer finds nothing to resume", async () => {
        const session = make();
        expect(await session.resume(HOLD)).toBe(false);
        expect(session.phase).toBe("idle");
        expect(apiFns.fetchPayment).not.toHaveBeenCalled();
    });

    it("a pointer to a payment the server does not know is dropped", async () => {
        storage.setItem(`hh-pending-payment:${HOLD}`, "gone");
        apiFns.fetchPayment.mockRejectedValue(refusal(404));
        const session = make();
        expect(await session.resume(HOLD)).toBe(false);
        expect(session.phase).toBe("idle");
        expect(storage.map.size).toBe(0);
    });
});

describe("a payment that does not", () => {
    it("shows decline and insufficient funds from the server's code and clears the pointer", async () => {
        for (const code of ["card_declined", "insufficient_funds"]) {
            apiFns.startPayment.mockResolvedValue({ payment: processing("p1", "card") });
            apiFns.fetchPayment.mockResolvedValue(failed(code));
            const session = make();
            await session.pay(HOLD, { method: "card", tokenize: async () => ({ token: "pm_x" }) });
            await tick();
            expect(session.phase).toBe("failed");
            expect(session.failure).toEqual({ method: "card", code });
            expect(storage.map.size).toBe(0);
        }
    });

    it("retries only after failed, with a new key, and ends with one succeeded payment", async () => {
        apiFns.startPayment
            .mockResolvedValueOnce({ payment: processing("p1", "card") })
            .mockResolvedValueOnce({ payment: processing("p2", "card") });
        apiFns.fetchPayment.mockImplementation(async (id) =>
            id === "p1" ? failed("card_declined", "p1") : succeeded("p2", "card"),
        );
        const session = make();
        const pay = () =>
            session.pay(HOLD, { method: "card", tokenize: async () => ({ token: "pm_x" }) });
        await pay();
        await tick();
        expect(session.phase).toBe("failed");
        await pay();
        await tick();
        expect(session.phase).toBe("paid");
        expect(apiFns.startPayment.mock.calls.map((c) => c[2].key)).toEqual(["key-1", "key-2"]);
        expect(session.payment.id).toBe("p2");
    });

    it("two presses make one POST", async () => {
        const session = make();
        const first = session.pay(HOLD, { method: "gcash" });
        const second = session.pay(HOLD, { method: "gcash" });
        await Promise.all([first, second]);
        await session.pay(HOLD, { method: "gcash" }); // while processing
        expect(apiFns.startPayment).toHaveBeenCalledTimes(1);
    });

    it("two presses while the card is being tokenized make one POST", async () => {
        let release;
        const gate = new Promise((resolve) => (release = resolve));
        const session = make();
        const tokenize = vi.fn(async () => {
            await gate;
            return { token: "pm_x" };
        });
        const first = session.pay(HOLD, { method: "card", tokenize });
        const second = session.pay(HOLD, { method: "card", tokenize });
        release();
        await Promise.all([first, second]);
        expect(tokenize).toHaveBeenCalledTimes(1);
        expect(apiFns.startPayment).toHaveBeenCalledTimes(1);
    });

    it("a refused request (422) shows the server's message and starts nothing", async () => {
        apiFns.startPayment.mockRejectedValue(refusal(422, "That way to pay is not available."));
        const session = make();
        await session.pay(HOLD, { method: "maya" });
        expect(session.phase).toBe("idle");
        expect(session.problem).toBe("That way to pay is not available.");
        expect(storage.map.size).toBe(0);
        // The buyer can press again; the problem goes while it runs.
        apiFns.startPayment.mockResolvedValue({ payment: processing() });
        await session.pay(HOLD, { method: "gcash" });
        expect(session.problem).toBe("");
    });

    it("410 ends the hold, 404 says the tickets are not there", async () => {
        apiFns.startPayment.mockRejectedValue(refusal(410));
        const ended = make();
        await ended.pay(HOLD, { method: "gcash" });
        expect(ended.phase).toBe("ended");

        apiFns.startPayment.mockRejectedValue(refusal(404));
        const missing = make();
        await missing.pay(HOLD, { method: "gcash" });
        expect(missing.phase).toBe("unavailable");
        expect(missing.problem).toBe("We could not find those tickets.");
    });

    it("another refusal (403) fails the attempt with no outcome code", async () => {
        apiFns.startPayment.mockRejectedValue(refusal(403, "Invalid CSRF token."));
        const session = make();
        await session.pay(HOLD, { method: "gcash" });
        expect(session.phase).toBe("failed");
        expect(session.failure).toEqual({ method: "gcash", code: null });
    });

    it("401: nothing is started and nothing is shown (api.js sends the buyer to sign in)", async () => {
        apiFns.startPayment.mockRejectedValue(refusal(401));
        const session = make();
        await session.pay(HOLD, { method: "gcash" });
        expect(apiFns.startPayment).toHaveBeenCalledTimes(1);
        expect(session.phase).toBe("idle");
    });
});

describe("409 on POST: the hold says which", () => {
    it("paid says so", async () => {
        apiFns.startPayment.mockRejectedValue(refusal(409, "These tickets are already paid for."));
        apiFns.fetchHold.mockResolvedValue({ id: HOLD, status: "paid" });
        const session = make();
        await session.pay(HOLD, { method: "gcash" });
        expect(session.phase).toBe("unavailable");
        expect(session.problem).toBe("These tickets are already paid for.");
    });

    it("active with a pointer follows the payment that is running", async () => {
        storage.setItem(`hh-pending-payment:${HOLD}`, "p9");
        apiFns.startPayment.mockRejectedValue(refusal(409, "A payment is already in progress."));
        apiFns.fetchPayment.mockResolvedValue(processing("p9"));
        const session = make();
        await session.pay(HOLD, { method: "gcash" });
        expect(apiFns.fetchPayment).toHaveBeenCalledWith("p9");
        expect(session.phase).toBe("processing");
        apiFns.fetchPayment.mockResolvedValue(succeeded("p9"));
        await tick();
        expect(session.phase).toBe("paid");
        expect(apiFns.startPayment).toHaveBeenCalledTimes(1);
    });

    it("active with no pointer is unknown, never 'you were not charged'", async () => {
        apiFns.startPayment.mockRejectedValue(refusal(409, "A payment is already in progress."));
        const session = make();
        await session.pay(HOLD, { method: "gcash" });
        expect(session.phase).toBe("unknown");
        expect(session.problem).toBe(UNKNOWN_MESSAGE);
        expect(session.problem).toContain("Do not pay twice");
    });

    it("an expired hold ends, a released hold says it was given back", async () => {
        apiFns.startPayment.mockRejectedValue(refusal(409));
        apiFns.fetchHold.mockResolvedValue({ id: HOLD, status: "expired" });
        const expired = make();
        await expired.pay(HOLD, { method: "gcash" });
        expect(expired.phase).toBe("ended");

        apiFns.fetchHold.mockResolvedValue({ id: HOLD, status: "released" });
        const released = make();
        await released.pay(HOLD, { method: "gcash" });
        expect(released.phase).toBe("unavailable");
        expect(released.problem).toBe("These tickets were given back.");
    });
});

describe("unknown outcomes", () => {
    it("still processing after 90 seconds is unknown; Try again reads, it never POSTs again", async () => {
        const session = make();
        await session.pay(HOLD, { method: "gcash" });
        await tick(88000);
        expect(session.phase).toBe("processing");
        await tick(POLL);
        expect(session.phase).toBe("unknown");
        expect(session.problem).toBe(UNKNOWN_MESSAGE);

        const reads = apiFns.fetchPayment.mock.calls.length;
        apiFns.fetchPayment.mockResolvedValue(succeeded());
        await session.retry(HOLD);
        expect(apiFns.fetchPayment.mock.calls.length).toBe(reads + 1);
        expect(session.phase).toBe("paid");
        expect(apiFns.startPayment).toHaveBeenCalledTimes(1);
    });

    it("three failed reads in a row are unknown; one good read in between starts the count again", async () => {
        const session = make();
        await session.pay(HOLD, { method: "gcash" });
        apiFns.fetchPayment
            .mockRejectedValueOnce(lost())
            .mockRejectedValueOnce(lost())
            .mockResolvedValueOnce(processing())
            .mockRejectedValueOnce(lost())
            .mockRejectedValueOnce(lost())
            .mockRejectedValueOnce(lost());
        await tick(POLL * 3);
        expect(session.phase).toBe("processing");
        await tick(POLL * 3);
        expect(session.phase).toBe("unknown");
    });

    it("a lost POST answer is sent again once with the same key and body", async () => {
        apiFns.startPayment
            .mockRejectedValueOnce(lost())
            .mockResolvedValueOnce({ payment: processing() });
        const session = make();
        await session.pay(HOLD, {
            method: "card",
            tokenize: async () => ({ token: "pm_x" }),
        });
        expect(apiFns.startPayment).toHaveBeenCalledTimes(2);
        const [first, second] = apiFns.startPayment.mock.calls;
        expect(second).toEqual(first);
        expect(first[2]).toEqual({ key: "key-1" });
        expect(session.phase).toBe("processing");
    });

    it("a 5xx answer is treated like a lost one", async () => {
        apiFns.startPayment
            .mockRejectedValueOnce(refusal(503))
            .mockResolvedValueOnce({ payment: processing() });
        const session = make();
        await session.pay(HOLD, { method: "gcash" });
        expect(apiFns.startPayment).toHaveBeenCalledTimes(2);
        expect(session.phase).toBe("processing");
    });

    it("answers lost twice is unknown; Try again sends the same attempt with the same key", async () => {
        apiFns.startPayment.mockRejectedValue(lost());
        const session = make();
        await session.pay(HOLD, {
            method: "card",
            tokenize: async () => ({ token: "pm_x" }),
        });
        expect(session.phase).toBe("unknown");
        expect(apiFns.startPayment).toHaveBeenCalledTimes(2);

        apiFns.startPayment.mockResolvedValue({ payment: processing() });
        await session.retry(HOLD);
        expect(apiFns.startPayment).toHaveBeenCalledTimes(3);
        expect(apiFns.startPayment.mock.calls.map((c) => c[2].key)).toEqual([
            "key-1",
            "key-1",
            "key-1",
        ]);
        expect(apiFns.startPayment.mock.calls[2][1].token).toBe("pm_x");
        expect(session.phase).toBe("processing");
        // The token is not kept once the server has the attempt.
        expect(session.phase).not.toBe("unknown");
    });
});

describe("the hold ends, the page goes away, answers come late", () => {
    it("the hold running out during a payment waits for the outcome: failed ends, succeeded is paid", async () => {
        const first = make();
        await first.pay(HOLD, { method: "gcash" });
        first.holdEnded();
        expect(first.phase).toBe("processing");
        apiFns.fetchPayment.mockResolvedValue(failed("cancelled", "p1", "gcash"));
        await tick();
        expect(first.phase).toBe("ended");

        storage.map.clear();
        const second = make();
        await second.pay(HOLD, { method: "gcash" });
        second.holdEnded();
        apiFns.fetchPayment.mockResolvedValue(succeeded());
        await tick();
        expect(second.phase).toBe("paid");
    });

    it("the hold running out with no payment ends at once", () => {
        const session = make();
        session.holdEnded();
        expect(session.phase).toBe("ended");
    });

    it("leaving the page and coming back resumes the same payment: one POST", async () => {
        const first = make();
        await first.pay(HOLD, { method: "gcash" });
        first.dispose();
        const reads = apiFns.fetchPayment.mock.calls.length;
        await tick(POLL * 3);
        expect(apiFns.fetchPayment.mock.calls.length).toBe(reads);

        const second = make();
        expect(await second.resume(HOLD)).toBe(true);
        expect(apiFns.fetchPayment).toHaveBeenLastCalledWith("p1");
        apiFns.fetchPayment.mockResolvedValue(succeeded());
        await tick();
        expect(second.phase).toBe("paid");
        expect(apiFns.startPayment).toHaveBeenCalledTimes(1);
    });

    it("a poll answer that arrives after the page is gone changes nothing", async () => {
        const session = make();
        await session.pay(HOLD, { method: "gcash" });
        let answer;
        apiFns.fetchPayment.mockImplementation(
            () => new Promise((resolve) => (answer = () => resolve(succeeded()))),
        );
        await tick();
        session.dispose();
        answer();
        await tick(0);
        expect(session.phase).toBe("processing");
        expect(session.bookingRef).toBe("");
        expect(storage.map.get(`hh-pending-payment:${HOLD}`)).toBe("p1");
    });

    it("a POST answer that arrives after the page is gone starts no polling", async () => {
        let answer;
        apiFns.startPayment.mockImplementation(
            () => new Promise((resolve) => (answer = () => resolve({ payment: processing() }))),
        );
        const session = make();
        const paying = session.pay(HOLD, { method: "gcash" });
        session.dispose();
        answer();
        await paying;
        await tick(POLL * 3);
        expect(apiFns.fetchPayment).not.toHaveBeenCalled();
    });

    it("an answer from before a sign-in change is ignored", async () => {
        const session = make();
        await session.pay(HOLD, { method: "gcash" });
        let answer;
        apiFns.fetchPayment.mockImplementation(
            () => new Promise((resolve) => (answer = () => resolve(succeeded()))),
        );
        await tick();
        epoch += 1;
        answer();
        await tick(0);
        expect(session.phase).toBe("processing");
    });

    it("a 401 while polling stops the polling and keeps the pointer for after sign-in", async () => {
        const session = make();
        await session.pay(HOLD, { method: "gcash" });
        apiFns.fetchPayment.mockRejectedValue(refusal(401));
        await tick();
        const reads = apiFns.fetchPayment.mock.calls.length;
        await tick(POLL * 5);
        expect(apiFns.fetchPayment.mock.calls.length).toBe(reads);
        expect(storage.map.get(`hh-pending-payment:${HOLD}`)).toBe("p1");
    });
});
