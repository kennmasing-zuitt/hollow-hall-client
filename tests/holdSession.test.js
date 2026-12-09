import { describe, expect, it, vi } from "vitest";
import { createHoldSession } from "../src/mods/checkout/lib/holdSession.js";

// The hold session with a fake API (no network, no mock adapter) and a fake clock.
const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const MINUTE = 60000;

const lost = () => Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
const refused = (status, message, extra = {}) =>
    Object.assign(new Error(`status ${status}`), {
        response: { status, data: { message, ...extra } },
    });
const wait = () => new Promise((resolve) => setTimeout(resolve, 0));
const lines = (...pairs) => pairs.map(([tierId, qty]) => ({ tierId, qty }));

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

// A server that applies each write at once (or not) and remembers what was asked, in order.
function fakeServer({ clock = () => T0 } = {}) {
    const log = [];
    const server = {
        log,
        id: "h1",
        status: "active",
        items: new Map(),
        expiresAt: new Date(T0 + 20 * MINUTE).toISOString(),
        view() {
            const items = [...server.items].map(([tierId, qty]) => ({
                tierId,
                name: tierId,
                qty,
            }));
            return {
                id: server.id,
                status: server.status,
                expiresAt: server.expiresAt,
                serverNow: new Date(clock()).toISOString(),
                event: { id: "1", tiers: [] },
                items,
                qty: items.reduce((sum, item) => sum + item.qty, 0),
                total: 0,
                lines: [],
            };
        },
        // Script one failure for the next call of a kind: { write: bool } says if it still landed.
        fail: { createHold: [], updateHold: [], fetchHold: [], releaseHold: [] },
    };
    const next = (name) => server.fail[name].shift();
    const set = (list) => {
        server.items = new Map(list.filter((l) => l.qty > 0).map((l) => [l.tierId, l.qty]));
    };
    server.api = {
        createHold: vi.fn(async (body, { key } = {}) => {
            log.push(`POST ${key}`);
            const failure = next("createHold");
            if (failure) {
                if (failure.write && server.byKey !== key) {
                    server.status = "active";
                    set(body.lines);
                    server.byKey = key;
                }
                throw failure.error;
            }
            // The same key gets the hold it made before; a new key makes a new hold.
            if (server.byKey !== key) {
                server.status = "active";
                set(body.lines);
                server.byKey = key;
            }
            return server.view();
        }),
        updateHold: vi.fn(async (id, wanted) => {
            log.push(`PUT ${JSON.stringify(wanted)}`);
            const failure = next("updateHold");
            if (failure) {
                if (failure.write) set(wanted);
                throw failure.error;
            }
            if (server.status !== "active") throw refused(410, "This hold has ended.");
            set(wanted);
            return server.view();
        }),
        fetchHold: vi.fn(async () => {
            log.push("GET");
            const failure = next("fetchHold");
            if (failure) throw failure.error;
            return server.view();
        }),
        releaseHold: vi.fn(async (id) => {
            log.push(`DELETE ${id}`);
            const failure = next("releaseHold");
            if (failure) throw failure.error;
            server.status = "released";
        }),
    };
    return server;
}

function setup(options = {}) {
    const clock = { now: options.now ?? T0 };
    const server = fakeServer({ clock: () => clock.now + (options.serverAhead ?? 0) });
    const notices = [];
    let epoch = 0;
    const session = createHoldSession(server.api, {
        now: () => clock.now,
        epoch: () => epoch,
        newKey: (() => {
            let n = 0;
            return () => `key-${++n}`;
        })(),
        onNotice: (message) => notices.push(message),
    });
    return { session, server, clock, notices, bumpEpoch: () => (epoch += 1) };
}

describe("hold session: making a hold", () => {
    it("makes one hold with one key and shows it", async () => {
        const { session, server } = setup();
        const hold = await session.start("1", lines(["ga", 2]));
        expect(hold.id).toBe("h1");
        expect(server.log).toEqual(["POST key-1"]);
        expect(session.phase).toBe("ready");
        expect(session.quantities).toEqual({ ga: 2 });
    });

    it("sends a lost POST again with the SAME key and ends with one hold", async () => {
        const { session, server } = setup();
        server.fail.createHold.push({ error: lost(), write: true });
        await session.start("1", lines(["ga", 2]));
        expect(server.log).toEqual(["POST key-1", "POST key-1"]);
        expect(session.phase).toBe("ready");
        expect(session.hold.id).toBe("h1");
    });

    it("retries a 5xx once, then shows an error; Try again keeps the key", async () => {
        const { session, server } = setup();
        server.fail.createHold.push(
            { error: refused(503, "Busy.") },
            { error: refused(503, "Busy.") },
        );
        await session.start("1", lines(["ga", 2]));
        expect(session.phase).toBe("error");
        expect(session.problem).toContain("Check your connection");
        await session.retry();
        expect(server.log).toEqual(["POST key-1", "POST key-1", "POST key-1"]);
        expect(session.phase).toBe("ready");
    });

    it("does not retry an answer from the server: 409 and 422 are final", async () => {
        const { session, server } = setup();
        server.fail.createHold.push({ error: refused(409, "Those tickets are not available.") });
        await session.start("1", lines(["ga", 2]));
        expect(server.log).toEqual(["POST key-1"]);
        expect(session.phase).toBe("unavailable");
        expect(session.problem).toBe("Those tickets are not available.");
        server.fail.createHold.push({ error: refused(422, "Choose between 1 and 6 tickets.") });
        await session.start("1", lines(["ga", 9]));
        expect(session.phase).toBe("unavailable");
        expect(session.problem).toBe("Choose between 1 and 6 tickets.");
    });

    it("does not retry a 401 or a 403", async () => {
        for (const status of [401, 403]) {
            const { session, server } = setup();
            server.fail.createHold.push({ error: refused(status, "No.") });
            await session.start("1", lines(["ga", 1]));
            expect(server.log).toEqual(["POST key-1"]);
            expect(session.phase).toBe("error");
        }
    });

    it("a double click on the same choice joins the first request", async () => {
        const { session, server } = setup();
        const first = session.start("1", lines(["ga", 2]));
        const second = session.start("1", lines(["ga", 2]));
        await Promise.all([first, second]);
        expect(server.log).toEqual(["POST key-1"]);
    });

    it("a new choice is a new intent with a new key, and gives the old hold back first", async () => {
        const { session, server } = setup();
        await session.start("1", lines(["ga", 2]));
        await session.start("1", lines(["vip", 1]));
        expect(server.log).toEqual(["POST key-1", "DELETE h1", "POST key-2"]);
        expect(session.quantities).toEqual({ vip: 1 });
    });

    it("still makes the new hold when the DELETE fails", async () => {
        const { session, server } = setup();
        await session.start("1", lines(["ga", 2]));
        server.fail.releaseHold.push({ error: refused(404, "Hold not found.") });
        await session.start("1", lines(["ga", 3]));
        expect(session.phase).toBe("ready");
        expect(session.quantities).toEqual({ ga: 3 });
    });

    it("a replayed key whose hold has ended opens Time's up, and Hold them again uses a new key", async () => {
        const { session, server } = setup();
        server.fail.createHold.push({ error: lost(), write: true }, { error: lost() });
        await session.start("1", lines(["ga", 2]));
        expect(session.phase).toBe("error");
        server.status = "expired";
        await session.retry();
        expect(session.phase).toBe("expired");
        expect(session.hold.id).toBe("h1");
        expect(session.problem).not.toContain("connection");
        await session.start("1", lines(["ga", 2]));
        expect(server.log.filter((e) => e.startsWith("POST")).at(-1)).toBe("POST key-2");
        expect(session.phase).toBe("ready");
    });

    it("a replayed key whose hold was released says the tickets were given back, not a connection error", async () => {
        const { session, server } = setup();
        server.fail.createHold.push({ error: lost(), write: true }, { error: lost() });
        await session.start("1", lines(["ga", 2]));
        server.status = "released";
        await session.retry();
        expect(session.phase).toBe("unavailable");
        expect(session.problem).toBe("These tickets were given back.");
    });

    it("a replayed key whose hold was paid opens Time's up", async () => {
        const { session, server } = setup();
        server.fail.createHold.push({ error: lost(), write: true }, { error: lost() });
        await session.start("1", lines(["ga", 2]));
        server.status = "paid";
        await session.retry();
        expect(session.phase).toBe("expired");
    });
});

describe("hold session: opening a hold", () => {
    it("reads the hold and never posts", async () => {
        const { session, server } = setup();
        server.items = new Map([["ga", 2]]);
        await session.open("h1");
        expect(server.log).toEqual(["GET"]);
        expect(session.phase).toBe("ready");
        expect(session.quantities).toEqual({ ga: 2 });
    });

    it("says the tickets were given back for a released hold, and an expired one is Time's up", async () => {
        const { session, server } = setup();
        server.status = "released";
        await session.open("h1");
        expect(session.phase).toBe("unavailable");
        expect(session.problem).toBe("These tickets were given back.");
        server.status = "expired";
        await session.open("h1");
        expect(session.phase).toBe("expired");
    });

    it("shows an error for a failed read and Try again reads again", async () => {
        const { session, server } = setup();
        server.fail.fetchHold.push({ error: lost() });
        await session.open("h1");
        expect(session.phase).toBe("error");
        await session.retry();
        expect(server.log).toEqual(["GET", "GET"]);
        expect(session.phase).toBe("ready");
    });
});

describe("hold session: changing the tickets", () => {
    async function ready(...pairs) {
        const state = setup();
        await state.session.start("1", lines(...pairs));
        state.server.log.length = 0;
        return state;
    }

    it("mixes tiers: sends every line and keeps the deadline", async () => {
        const { session, server } = await ready(["ga", 2]);
        const before = session.hold.expiresAt;
        await session.change(lines(["vip", 2], ["ga", 4]));
        expect(server.log).toEqual([`PUT ${JSON.stringify(lines(["vip", 2], ["ga", 4]))}`]);
        expect(session.quantities).toEqual({ vip: 2, ga: 4 });
        expect(session.hold.expiresAt).toBe(before);
    });

    it("5 quick plus clicks send at most 2 PUTs and end on the last wish", async () => {
        const { session, server } = await ready(["ga", 1]);
        const gate = deferred();
        server.api.updateHold.mockImplementationOnce(async (id, wanted) => {
            server.log.push(`PUT ${JSON.stringify(wanted)}`);
            await gate.promise;
            server.items = new Map(wanted.map((l) => [l.tierId, l.qty]));
            return server.view();
        });
        const done = [2, 3, 4, 5, 6].map((qty) => session.change(lines(["ga", qty])));
        expect(session.updating).toBe(true);
        expect(session.quantities).toEqual({ ga: 6 });
        gate.resolve();
        await Promise.all(done);
        expect(server.log).toEqual([
            `PUT ${JSON.stringify(lines(["ga", 2]))}`,
            `PUT ${JSON.stringify(lines(["ga", 6]))}`,
        ]);
        expect([...server.items]).toEqual([["ga", 6]]);
        expect(session.updating).toBe(false);
        expect(session.quantities).toEqual({ ga: 6 });
    });

    it("sends nothing when the wish equals what the server has", async () => {
        const { session, server } = await ready(["ga", 2]);
        await session.change(lines(["ga", 2]));
        expect(server.log).toEqual([]);
        expect(session.updating).toBe(false);
    });

    it("a lost PUT answer: reads the hold first; the write landed, so no second PUT", async () => {
        const { session, server } = await ready(["ga", 1]);
        server.fail.updateHold.push({ error: lost(), write: true });
        await session.change(lines(["ga", 3]));
        expect(server.log).toEqual([`PUT ${JSON.stringify(lines(["ga", 3]))}`, "GET"]);
        expect(session.quantities).toEqual({ ga: 3 });
        expect(session.hold.qty).toBe(3);
    });

    it("a lost PUT answer: reads first, the write did not land, so one more PUT", async () => {
        const { session, server } = await ready(["ga", 1]);
        server.fail.updateHold.push({ error: refused(502, "Bad gateway.") });
        await session.change(lines(["ga", 3]));
        const put = `PUT ${JSON.stringify(lines(["ga", 3]))}`;
        expect(server.log).toEqual([put, "GET", put]);
        expect(session.hold.qty).toBe(3);
    });

    it("gives up after one more lost PUT and shows the server's lines", async () => {
        const { session, server, notices } = await ready(["ga", 1]);
        server.fail.updateHold.push({ error: lost() }, { error: lost() });
        await session.change(lines(["ga", 3]));
        const put = `PUT ${JSON.stringify(lines(["ga", 3]))}`;
        expect(server.log).toEqual([put, "GET", put, "GET"]);
        expect(notices).toEqual(["We could not change your tickets. Try again."]);
        expect(session.quantities).toEqual({ ga: 1 });
        expect(session.updating).toBe(false);
    });

    it("a refused change (422) says why and puts the steppers back to the server's lines", async () => {
        const { session, server, notices } = await ready(["ga", 2]);
        server.fail.updateHold.push({
            error: refused(422, "Choose between 1 and 6 tickets.", {
                errors: { qty: "Choose between 1 and 6 tickets." },
            }),
        });
        await session.change(lines(["ga", 7]));
        expect(server.log).toEqual([`PUT ${JSON.stringify(lines(["ga", 7]))}`]);
        expect(notices).toEqual(["Choose between 1 and 6 tickets."]);
        expect(session.quantities).toEqual({ ga: 2 });
        expect(session.phase).toBe("ready");
    });

    it("409 says why too (tickets unavailable, payment in progress)", async () => {
        const { session, server, notices } = await ready(["ga", 2]);
        server.fail.updateHold.push({
            error: refused(409, "A payment for this hold is in progress."),
        });
        await session.change(lines(["ga", 3]));
        expect(notices).toEqual(["A payment for this hold is in progress."]);
        expect(session.quantities).toEqual({ ga: 2 });
    });

    it("410 opens Time's up", async () => {
        const { session, server } = await ready(["ga", 2]);
        server.fail.updateHold.push({ error: refused(410, "This hold has ended.") });
        await session.change(lines(["ga", 3]));
        expect(session.phase).toBe("expired");
    });

    it("a refusal does not drop a newer wish made while it was in flight", async () => {
        const { session, server, notices } = await ready(["ga", 2]);
        const gate = deferred();
        server.api.updateHold.mockImplementationOnce(async (id, wanted) => {
            server.log.push(`PUT ${JSON.stringify(wanted)}`);
            await gate.promise;
            throw refused(422, "Nope.");
        });
        const first = session.change(lines(["ga", 7]));
        const second = session.change(lines(["ga", 4]));
        gate.resolve();
        await Promise.all([first, second]);
        expect(notices).toEqual(["Nope."]);
        expect(session.hold.qty).toBe(4);
        expect(session.quantities).toEqual({ ga: 4 });
    });

    it("ignores a change while the dialog is open or nothing is held", async () => {
        const { session, server } = setup();
        await session.change(lines(["ga", 2]));
        expect(server.log).toEqual([]);
    });
});

describe("hold session: the countdown reaches 0", () => {
    it("asks the server once; an expired hold opens Time's up; nothing is deleted or sent", async () => {
        const { session, server } = setup();
        await session.start("1", lines(["ga", 2]));
        server.log.length = 0;
        server.status = "expired";
        await session.confirmExpiry();
        expect(session.phase).toBe("expired");
        expect(server.log).toEqual(["GET"]);
        expect(server.api.releaseHold).not.toHaveBeenCalled();
        expect(server.api.updateHold).not.toHaveBeenCalled();
    });

    it("countdown 0 + server active keeps the hold and fixes the clock offset", async () => {
        const { session, server, clock } = setup();
        await session.start("1", lines(["ga", 2]));
        expect(session.offset).toBe(0);
        // The browser clock ran 5 minutes fast: it thinks the hold ended, the server says active.
        clock.now = T0 + 5 * MINUTE;
        server.api.fetchHold.mockImplementationOnce(async () => ({
            ...server.view(),
            serverNow: new Date(T0).toISOString(),
        }));
        await session.confirmExpiry();
        expect(session.phase).toBe("ready");
        expect(session.offset).toBe(-5 * MINUTE);
        expect(session.hold.id).toBe("h1");
        expect(server.api.releaseHold).not.toHaveBeenCalled();
    });

    it("no DELETE on expiry, also when the server cannot be read", async () => {
        const { session, server } = setup();
        await session.start("1", lines(["ga", 2]));
        server.fail.fetchHold.push({ error: lost() });
        await session.confirmExpiry();
        expect(session.phase).toBe("expired");
        expect(server.api.releaseHold).not.toHaveBeenCalled();
    });

    it("does nothing when there is no hold", async () => {
        const { session, server } = setup();
        await session.confirmExpiry();
        expect(server.log).toEqual([]);
    });
});

describe("hold session: server clock offsets", () => {
    it.each([
        ["the server is 5 minutes ahead", 5 * MINUTE],
        ["the server is 5 minutes behind", -5 * MINUTE],
        ["the clocks agree", 0],
    ])("%s", async (name, ahead) => {
        const { session } = setup({ serverAhead: ahead });
        await session.start("1", lines(["ga", 1]));
        expect(session.offset).toBe(ahead);
    });
});

describe("hold session: late answers", () => {
    it("an answer after the page is gone changes nothing", async () => {
        const { session, server } = setup();
        const gate = deferred();
        server.api.createHold.mockImplementationOnce(async () => {
            await gate.promise;
            server.items = new Map([["ga", 1]]);
            return server.view();
        });
        const pending = session.start("1", lines(["ga", 1]));
        session.dispose();
        gate.resolve();
        expect(await pending).toBeNull();
        expect(session.hold).toBeNull();
        expect(session.phase).toBe("loading");
    });

    it("an older start never overwrites a newer one", async () => {
        const { session, server } = setup();
        const slow = deferred();
        server.api.createHold.mockImplementationOnce(async () => {
            await slow.promise;
            server.items = new Map([["ga", 1]]);
            return server.view();
        });
        const older = session.start("1", lines(["ga", 1]));
        const newer = session.start("1", lines(["vip", 2]));
        await newer;
        slow.resolve();
        expect(await older).toBeNull();
        await wait();
        expect(session.quantities).toEqual({ vip: 2 });
    });

    it("an answer from before a sign-out is dropped", async () => {
        const { session, server, bumpEpoch } = setup();
        await session.start("1", lines(["ga", 1]));
        const gate = deferred();
        server.api.updateHold.mockImplementationOnce(async () => {
            await gate.promise;
            server.items = new Map([["ga", 3]]);
            return server.view();
        });
        const change = session.change(lines(["ga", 3]));
        bumpEpoch();
        gate.resolve();
        await change;
        expect(session.hold.qty).toBe(1);
    });

    it("a GET answer that comes back after a newer start is dropped", async () => {
        const { session, server } = setup();
        const slow = deferred();
        server.api.fetchHold.mockImplementationOnce(async () => {
            await slow.promise;
            return { ...server.view(), status: "expired" };
        });
        server.items = new Map([["ga", 1]]);
        const open = session.open("h1");
        await session.start("1", lines(["vip", 1]));
        slow.resolve();
        await open;
        expect(session.phase).toBe("ready");
        expect(session.quantities).toEqual({ vip: 1 });
    });
});

describe("hold session: release", () => {
    it("gives the hold back now and forgets it", async () => {
        const { session, server } = setup();
        await session.start("1", lines(["ga", 2]));
        await session.release();
        expect(server.log).toEqual(["POST key-1", "DELETE h1"]);
        expect(session.hold).toBeNull();
        expect(session.phase).toBe("idle");
    });

    it("does not fail when the server says 404", async () => {
        const { session, server } = setup();
        await session.start("1", lines(["ga", 2]));
        server.fail.releaseHold.push({ error: refused(404, "Hold not found.") });
        await expect(session.release()).resolves.toBeUndefined();
        expect(session.hold).toBeNull();
    });
});
