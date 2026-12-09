// The checkout hold session: the one writer of "the hold on this page".
//
// The server owns the hold (its lines, total and `expiresAt`). The session mirrors the last
// answer the server gave and the URL keeps only the hold id. Callers say what they want
// (`start`, `open`, `change`, `confirmExpiry`, `release`); the session decides the order of
// requests, when to send one again and which answer is too old to show.
//
// Rules, each one because of how the server works (hollow-hall-server holds module):
// - Make a hold: one Idempotency-Key per intent. An answer that may be lost (no response, 5xx)
//   is sent again once with the SAME key, and the server returns the hold it already made.
// - Change a hold: the lines are absolute quantities, so only one PUT is in flight and the newest
//   wanted lines go out when it settles. A PUT whose answer may be lost is followed by a GET: the
//   hold is read before any second write.
// - Expiry: the server decides. When the countdown reaches 0 the hold is read once; only a hold
//   that is not active opens Time's up. The session never sends `expiresAt` and never DELETEs
//   because time ran out.
// - Release: the hold a new one replaces is deleted first, best effort, so its tickets come back
//   now and not at the server's timer.
// - Late answers: each answer is checked against the generation (a newer start/open, or the end of
//   the page) and the sign-in epoch of api.js. An older answer changes nothing.
import { reactive } from "vue";
import { currentEpoch } from "../../../api.js";
import { clockOffset, isAmbiguous, linesOfHold, sameLines } from "./hold.js";
import { newIdempotencyKey } from "./idempotency.js";

const NOT_FOUND = "We could not find those tickets.";
const NOT_AVAILABLE = "Those tickets are not available any more.";
const NOT_VALID = "That number of tickets is not available.";
const CONNECTION = "We could not hold your tickets. Check your connection and try again.";
const CHANGE_FAILED = "We could not change your tickets. Try again.";
const GIVEN_BACK = "These tickets were given back.";

const REASONS = { 404: NOT_FOUND, 409: NOT_AVAILABLE, 422: NOT_VALID };

const quantitiesOf = (lines) => Object.fromEntries(lines.map((line) => [line.tierId, line.qty]));

// `apiFns` are { createHold, updateHold, fetchHold, releaseHold } from checkout.api.js (or fakes).
// `onNotice(message)` is told about a change the server refused. `now` and `epoch` are the clock
// and the sign-in epoch (api.js), passed in so a test can fake them.
export function createHoldSession(
    apiFns,
    { now = Date.now, epoch = currentEpoch, newKey = newIdempotencyKey, onNotice = () => {} } = {},
) {
    const session = reactive({
        hold: null,
        offset: 0,
        // idle | loading | ready | expired | unavailable | error
        phase: "idle",
        problem: "",
        loadingLabel: "",
        // What the steppers show, `{ tierId: n }`. It moves at once; the hold follows from the server.
        quantities: {},
        updating: false,
    });

    let generation = 0;
    let intent = null; // the last start/open, so Try again repeats it (with the same key)
    let flight = null; // { intent, promise } of the start/open/retry now loading
    let want = null; // the newest lines asked for
    let draining = false;
    let drainPromise = Promise.resolve();

    const token = () => ({ g: generation, ep: epoch() });
    const live = (t) => t.g === generation && t.ep === epoch();

    // A new start/open: everything still in flight is now old.
    function begin(label) {
        generation += 1;
        want = null;
        draining = false;
        session.updating = false;
        session.phase = "loading";
        session.problem = "";
        session.loadingLabel = label;
        return token();
    }

    function adopt(hold) {
        session.hold = hold;
        session.offset = clockOffset(hold.serverNow, now());
    }

    function show(hold) {
        adopt(hold);
        session.quantities = quantitiesOf(linesOfHold(hold));
        session.phase = hold.status === "expired" ? "expired" : "ready";
    }

    // The page state for an answer that says the hold is over.
    function ended(hold) {
        if (hold.status === "released") {
            session.problem = GIVEN_BACK;
            session.phase = "unavailable";
        } else {
            session.phase = "expired";
        }
    }

    // Turns a failed answer into the page state. 401 is handled by the API client.
    function fail(error) {
        const status = error.response?.status;
        if (REASONS[status]) {
            session.problem = error.response?.data?.message || REASONS[status];
            session.phase = "unavailable";
        } else {
            session.problem = CONNECTION;
            session.phase = "error";
        }
    }

    // Best effort: the server answers 204 (also for a second time) or 404; nothing here may fail.
    async function giveBack(hold) {
        if (!hold || hold.status === "released") return;
        try {
            await apiFns.releaseHold(hold.id);
        } catch {
            // The server's timer returns the tickets anyway.
        }
    }

    async function create(t) {
        const { eventId, lines, key } = intent;
        const body = { eventId, lines };
        let data;
        try {
            try {
                data = await apiFns.createHold(body, { key });
            } catch (error) {
                if (!isAmbiguous(error) || !live(t)) throw error;
                // The answer may be lost, the hold may exist: the same key gets that hold back.
                data = await apiFns.createHold(body, { key });
            }
        } catch (error) {
            if (live(t)) fail(error);
            return null;
        }
        if (!live(t)) return null;
        if (data.status !== "active") {
            // The same key gets its hold back whatever its status (a lost answer, then the hold
            // ended): that is a real answer, not a connection error. Expired or paid opens Time's
            // up ("Hold them again" makes a new key); released says the tickets were given back.
            adopt(data);
            session.quantities = quantitiesOf(linesOfHold(data));
            ended(data);
            return data.status === "released" ? null : data;
        }
        show(data);
        return data;
    }

    async function read(t) {
        const { id } = intent;
        let data;
        try {
            data = await apiFns.fetchHold(id);
        } catch (error) {
            if (live(t)) fail(error);
            return null;
        }
        if (!live(t)) return null;
        if (data.status === "released") {
            ended(data);
            return null;
        }
        show(data);
        return data;
    }

    // The same attempt, still loading, is not made twice: a double click joins the first.
    function track(own, promise) {
        flight = { intent: own, promise };
        const clear = () => {
            if (flight?.promise === promise) flight = null;
        };
        promise.then(clear, clear);
        return promise;
    }

    const joinable = () => (flight && session.phase === "loading" ? flight : null);

    // A new intent to hold tickets: a new key, and the hold it replaces is given back first.
    function start(eventId, lines) {
        const running = joinable();
        if (
            running?.intent.kind === "create" &&
            running.intent.eventId === eventId &&
            sameLines(running.intent.lines, lines)
        ) {
            return running.promise;
        }
        const old = session.hold;
        const own = { kind: "create", eventId, lines, key: newKey() };
        intent = own;
        const t = begin("Holding your tickets");
        return track(
            own,
            (async () => {
                if (old) {
                    await giveBack(old);
                    if (!live(t)) return null;
                    session.hold = null;
                }
                return create(t);
            })(),
        );
    }

    // The page was opened with ?hold: read that hold. It never makes a second one.
    function open(id) {
        const own = { kind: "open", id };
        intent = own;
        return track(own, read(begin("Loading your order")));
    }

    // Try again after an error: the same intent, the same key.
    function retry() {
        const running = joinable();
        if (running) return running.promise;
        if (!intent) return Promise.resolve(null);
        if (intent.kind === "open") return track(intent, read(begin("Loading your order")));
        return track(intent, create(begin("Holding your tickets")));
    }

    // The newest lines the buyer wants, `[{ tierId, qty }]`. One PUT at a time; see drain().
    function change(lines) {
        if (session.phase !== "ready" || !session.hold) return Promise.resolve();
        want = lines;
        session.quantities = quantitiesOf(lines);
        session.updating = true;
        if (!draining) {
            draining = true;
            drainPromise = drain();
        }
        return drainPromise;
    }

    function refuse(message) {
        onNotice(message);
    }

    async function drain() {
        const t = token();
        let lost = 0;
        try {
            while (
                live(t) &&
                session.phase === "ready" &&
                !sameLines(want, linesOfHold(session.hold))
            ) {
                const lines = want;
                try {
                    const data = await apiFns.updateHold(session.hold.id, lines);
                    if (!live(t)) return;
                    adopt(data);
                    lost = 0;
                    if (data.status !== "active") {
                        ended(data);
                        return;
                    }
                } catch (error) {
                    if (!live(t)) return;
                    const status = error.response?.status;
                    if (status === 410) {
                        session.phase = "expired";
                        return;
                    }
                    if (status === 404) {
                        fail(error);
                        return;
                    }
                    if (!isAmbiguous(error)) {
                        // The server said no and changed nothing: the steppers go back to the
                        // hold's own lines when the loop ends, unless something newer was asked.
                        refuse(error.response?.data?.message || CHANGE_FAILED);
                        if (want !== lines) continue;
                        break;
                    }
                    // The answer may be lost and the write may have landed: read before writing again.
                    let truth;
                    try {
                        truth = await apiFns.fetchHold(session.hold.id);
                    } catch (readError) {
                        if (!live(t)) return;
                        if (readError.response?.status === 404) {
                            fail(readError);
                            return;
                        }
                        refuse(CHANGE_FAILED);
                        break;
                    }
                    if (!live(t)) return;
                    adopt(truth);
                    if (truth.status !== "active") {
                        ended(truth);
                        return;
                    }
                    lost += 1;
                    if (!sameLines(want, linesOfHold(truth)) && lost >= 2) {
                        refuse(CHANGE_FAILED);
                        break;
                    }
                }
            }
        } finally {
            if (t.g === generation) {
                draining = false;
                session.updating = false;
                if (session.phase === "ready" && session.hold) {
                    session.quantities = quantitiesOf(linesOfHold(session.hold));
                }
            }
        }
    }

    // The countdown reached 0 on this clock. Only the server can say the hold is over.
    async function confirmExpiry() {
        const hold = session.hold;
        if (!hold || session.phase !== "ready") return;
        const t = token();
        let data;
        try {
            data = await apiFns.fetchHold(hold.id);
        } catch {
            // No answer: the server ends the hold by its own timer either way.
            if (live(t)) session.phase = "expired";
            return;
        }
        if (!live(t) || session.hold?.id !== hold.id) return;
        // A wrong clock offset is fixed here; a hold that is still active keeps going.
        session.offset = clockOffset(data.serverNow, now());
        if (data.status === "active") return;
        if (!draining) session.hold = data;
        session.phase = "expired";
    }

    // Gives the hold back now (best effort) and forgets it.
    async function release() {
        const hold = session.hold;
        generation += 1;
        want = null;
        draining = false;
        session.updating = false;
        await giveBack(hold);
        session.hold = null;
        session.quantities = {};
        session.phase = "idle";
    }

    // The page is gone: no answer may change it.
    function dispose() {
        generation += 1;
        draining = false;
    }

    return Object.assign(session, { start, open, retry, change, confirmExpiry, release, dispose });
}
