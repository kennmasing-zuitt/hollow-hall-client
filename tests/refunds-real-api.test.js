import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Cancel and refund over the real transport (VITE_USE_MOCKS=false) against a test double of the
// server's HTTP layer (hollow-hall-server v1.3.0): GET /bookings/:ref, POST /bookings/:ref/cancel,
// GET /auth/csrf. The mock adapter is replaced by one that counts and throws: every test ends by
// asserting it was never asked to handle a request.
//
// What the double copies from the server (written out here, not shared with the client code):
//   - the cancel answer is 200 { booking } at the moment of the commit: status "cancelled",
//     refund { status: "pending", amount, reason: "buyer_cancel", updatedAt, attempts } or null
//     when nothing was paid. It is never "refunded" there;
//   - the provider settles later: only a later GET shows refund.status "refunded" or "failed";
//   - 404 { message: "Booking not found." } (not yours, malformed ref), 409 { code, message } with
//     code "not_cancellable" | "cancel_closed", 401 signed out, 403 "Invalid CSRF token.";
//   - there is no buyer endpoint to retry a refund.
const mocks = vi.hoisted(() => ({ calls: 0 }));
vi.mock("../src/mocks/adapter.js", () => ({
    mockAdapter: () => {
        mocks.calls += 1;
        throw new Error("The mock adapter handled a request in real-API mode.");
    },
    expireMockSession: () => {
        mocks.calls += 1;
    },
}));

const DAY = 24 * 60 * 60 * 1000;
const POLL_MS = 3000;
const MAX_POLLS = 20;
const iso = (days, hour = 12) => {
    const day = new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
    return `${day}T${String(hour).padStart(2, "0")}:00:00.000Z`;
};

const ME = "user-me";
const REF_PATTERN = /^HHB-\d{6}-\d{4,}$/;
const CSRF = "csrf-1";
const REF1 = "HHB-261209-0001";
const REF2 = "HHB-261209-0002";
const cancelKey = (ref) => `POST /bookings/${ref}/cancel`;
const getKey = (ref) => `GET /bookings/${ref}`;

const gaLine = {
    tierId: "t-ga",
    name: "General admission",
    type: "ga",
    qty: 2,
    unitPrice: 1500,
    lineTotal: 3000,
    inclusions: ["Entry to the event"],
};

// One booking as the server sends it. `n` is its reference number; the default is a paid,
// confirmed booking that can be cancelled for four more days.
function serverBooking(n, over = {}) {
    const items = over.items ?? [gaLine];
    const seq = String(n).padStart(4, "0");
    return {
        ref: `HHB-261209-${seq}`,
        status: "confirmed",
        event: {
            id: "65f000000000000000000001",
            title: "Wakas at Simula",
            acts: ["SB19"],
            startsAt: iso(5),
            doorsAt: iso(5, 10),
            doorsLabel: "Doors",
            organiserName: "Hollow Hall Live Inc.",
            venue: "Main Hall, Quezon City",
            venueName: "Main Hall",
            venueAddress: "1 Sample St",
            venueDetail: null,
            city: "Quezon City",
        },
        tier: { id: items[0].tierId, name: items[0].name, vip: false },
        items,
        qty: items.reduce((sum, line) => sum + line.qty, 0),
        total: items.reduce((sum, line) => sum + line.lineTotal, 0),
        currency: "PHP",
        payment: {
            method: "Card",
            ref: `HHP-261209-${seq}`,
            statementDescriptor: "LN*SB19 WAKAS",
            verifiedAt: iso(-1),
        },
        name: "Kenneth Masing",
        email: "kenneth@example.com",
        createdAt: new Date(Date.now() - n * 60000).toISOString(),
        confirmedAt: iso(-1),
        cancelledAt: null,
        refund: null,
        cancelUntil: iso(4),
        cancellable: true,
        serverNow: new Date().toISOString(),
        ...over,
        _owner: over._owner ?? ME,
        _secret: "K7M2QX",
    };
}

function answer(config, status, data) {
    const response = { data, status, statusText: "", headers: {}, config, request: {} };
    if (status < 400) return response;
    throw new AxiosError(
        `Request failed with status code ${status}`,
        status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
        config,
        {},
        response,
    );
}

const publicView = (booking) => {
    const view = { ...booking };
    delete view._owner;
    delete view._secret;
    view.serverNow = new Date().toISOString();
    return view;
};

function createServer() {
    const server = {
        user: ME, // the signed-in account; null is signed out
        csrf: CSRF,
        bookings: [],
        log: [], // { key, headers }
        force: {}, // "GET /path" -> [status, data] | "network": answered INSTEAD of the route
        once: {}, // same, for the first request only
        lost: {}, // "POST /path" -> "network" | [status, data]: the route RUNS, the answer is lost
        gates: {}, // "GET /path" -> { promise, once }: the answer waits for it (delivery delay)
        count: (key) => server.log.filter((entry) => entry.key === key).length,
        // The provider answers: the refund moves on, but only a later GET shows it.
        settle(ref, status) {
            const booking = server.bookings.find((b) => b.ref === ref);
            booking.refund = { ...booking.refund, status, updatedAt: new Date().toISOString() };
        },
    };
    return server;
}

function cancelRoute(server, config, ref) {
    const found = REF_PATTERN.test(ref)
        ? server.bookings.find((b) => b.ref === ref && b._owner === server.user)
        : null;
    if (!found) return answer(config, 404, { message: "Booking not found." });
    if (found.status !== "confirmed") {
        return answer(config, 409, {
            code: "not_cancellable",
            message: "This booking cannot be cancelled.",
        });
    }
    if (Date.now() >= Date.parse(found.cancelUntil)) {
        return answer(config, 409, {
            code: "cancel_closed",
            message: "Cancel is not available. The event starts in 24 hours or less.",
        });
    }
    // One transaction: status, stock and the refund intent together.
    found.status = "cancelled";
    found.cancelledAt = new Date().toISOString();
    found.cancellable = false;
    found.refund =
        found.total > 0
            ? {
                  status: "pending",
                  amount: found.total,
                  reason: "buyer_cancel",
                  updatedAt: found.cancelledAt,
                  attempts: 1,
              }
            : null;
    return answer(config, 200, { booking: publicView(found) });
}

function handle(server, config) {
    const path = String(config.url).split("?")[0];
    const method = String(config.method).toUpperCase();
    if (path === "/auth/csrf") return answer(config, 200, { token: server.csrf });
    if (!server.user) return answer(config, 401, { message: "Not signed in." });
    const read = /^\/bookings\/([^/]+)$/.exec(path);
    if (read && method === "GET") {
        const ref = decodeURIComponent(read[1]);
        const found = REF_PATTERN.test(ref)
            ? server.bookings.find((b) => b.ref === ref && b._owner === server.user)
            : null;
        if (!found) return answer(config, 404, { message: "Booking not found." });
        const view = publicView(found);
        if (found.status === "confirmed") view.qrCode = `HHB1:${found.ref}.${found._secret}`;
        return answer(config, 200, { booking: view });
    }
    const cancel = /^\/bookings\/([^/]+)\/cancel$/.exec(path);
    if (cancel && method === "POST") {
        const token = config.headers?.get?.("X-CSRF-Token");
        if (token !== server.csrf) return answer(config, 403, { message: "Invalid CSRF token." });
        return cancelRoute(server, config, decodeURIComponent(cancel[1]));
    }
    return answer(config, 404, { message: "Not found." });
}

let server;
let app;
let pages;
const mounted = [];

beforeEach(async () => {
    mocks.calls = 0;
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.resetModules();
    server = createServer();
    const [apiModule, bookingsApi, pinia, routerModule, vueRouter, detail] = await Promise.all([
        import("../src/api.js"),
        import("../src/mods/bookings/bookings.api.js"),
        import("pinia"),
        import("../src/router/index.js"),
        import("vue-router"),
        import("../src/pages/account/BookingDetailPage.vue"),
    ]);
    pinia.setActivePinia(pinia.createPinia());
    apiModule.api.defaults.adapter = async (config) => {
        const key = `${String(config.method).toUpperCase()} ${String(config.url).split("?")[0]}`;
        server.log.push({ key, headers: config.headers });
        const forced = server.once[key] ?? server.force[key];
        if (server.once[key]) delete server.once[key];
        if (forced === "network") throw new AxiosError("Network Error", "ERR_NETWORK", config);
        let result;
        let failure;
        try {
            result = forced ? answer(config, forced[0], forced[1]) : handle(server, config);
            const lost = server.lost[key];
            if (lost) {
                delete server.lost[key];
                // The server did its work; the answer never reaches the browser.
                if (lost === "network")
                    throw new AxiosError("Network Error", "ERR_NETWORK", config);
                answer(config, lost[0], lost[1]);
            }
        } catch (e) {
            failure = e;
        }
        const held = server.gates[key];
        if (held) {
            if (held.once) delete server.gates[key];
            await held.promise;
        }
        if (failure) throw failure;
        return result;
    };
    app = { ...apiModule, bookingsApi, pinia: pinia.createPinia() };
    pages = { detail: detail.default };
    app.makeRouter = () =>
        vueRouter.createRouter({
            history: vueRouter.createMemoryHistory(),
            routes: routerModule.routes,
        });
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.useRealTimers();
    vi.unstubAllEnvs();
});

function gate(key, { once = false } = {}) {
    let open;
    const promise = new Promise((resolve) => {
        open = () => {
            if (server.gates[key]?.promise === promise) delete server.gates[key];
            resolve();
        };
    });
    server.gates[key] = { promise, once };
    return open;
}

async function mountPage(component, path) {
    const router = app.makeRouter();
    router.push(path);
    await router.isReady();
    const wrapper = mount(component, {
        attachTo: document.body,
        global: { plugins: [app.pinia, router] },
    });
    mounted.push(wrapper);
    return { wrapper, router };
}
const open = async (path) => {
    const result = await mountPage(pages.detail, path);
    await flushPromises();
    return result;
};
const openRef = (ref) => open(`/bookings/${ref}`);

const timers = () => vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
async function advance(ms) {
    vi.advanceTimersByTime(ms);
    await flushPromises();
}

const button = (wrapper) => wrapper.find("[data-test=cancel-booking]");
const dialog = (wrapper) => wrapper.find("[data-test=cancel-booking-dialog]");
const band = (wrapper) => wrapper.find("[data-test=booking-cancelled-band]");
const refund = (wrapper) => wrapper.find("[data-test=booking-refund]");
const dialogError = (wrapper) => dialog(wrapper).find("[role=alert]");
async function confirmCancel(wrapper) {
    await button(wrapper).trigger("click");
    await dialog(wrapper).get("[data-test=cancel-confirm]").trigger("click");
    await flushPromises();
}
const noRetry = (wrapper) => {
    expect(wrapper.text()).not.toMatch(/retry/i);
    expect(wrapper.findAll("button, a").some((el) => /retry/i.test(el.text()))).toBe(false);
};

describe("cancel over the real transport: the API call", () => {
    it("uses the real adapter", () => {
        expect(app.useMocks).toBe(false);
    });

    it("POSTs /bookings/:ref/cancel with no body and the CSRF header, and returns the booking", async () => {
        server.bookings = [serverBooking(1)];
        const booking = await app.bookingsApi.cancelBooking(REF1);
        expect(server.log.map((entry) => entry.key)).toEqual(["GET /auth/csrf", cancelKey(REF1)]);
        expect(server.log[1].headers.get("X-CSRF-Token")).toBe(CSRF);
        expect(booking).toMatchObject({
            ref: REF1,
            status: "cancelled",
            refund: { status: "pending", amount: 3000, reason: "buyer_cancel" },
        });
        expect(booking).not.toHaveProperty("_owner");
    });

    it("answers pending, never refunded, whatever the provider will do later", async () => {
        server.bookings = [serverBooking(1)];
        const booking = await app.bookingsApi.cancelBooking(REF1);
        expect(booking.refund.status).toBe("pending");
    });

    it("another user's booking and a malformed reference are 404 with a message", async () => {
        server.bookings = [serverBooking(1, { _owner: "user-other" })];
        for (const ref of [REF1, "HHB-1", "nope"]) {
            await expect(app.bookingsApi.cancelBooking(ref)).rejects.toMatchObject({
                response: { status: 404, data: { message: "Booking not found." } },
            });
        }
    });

    it("a booking that is not confirmed is 409 not_cancellable; past the cutoff is 409 cancel_closed", async () => {
        server.bookings = [
            serverBooking(1, { status: "cancelled" }),
            serverBooking(2, { cancelUntil: iso(-1) }),
        ];
        await expect(app.bookingsApi.cancelBooking(REF1)).rejects.toMatchObject({
            response: { status: 409, data: { code: "not_cancellable" } },
        });
        await expect(app.bookingsApi.cancelBooking(REF2)).rejects.toMatchObject({
            response: { status: 409, data: { code: "cancel_closed" } },
        });
    });

    it("signed out is a 401", async () => {
        server.bookings = [serverBooking(1)];
        server.user = null;
        await expect(app.bookingsApi.cancelBooking(REF1)).rejects.toMatchObject({
            response: { status: 401 },
        });
    });
});

describe("cancel and refund on the booking page, over the real transport", () => {
    it("a paid booking: the dialog names the refund, the cancel answer is Refund pending, Refunded only after a GET says so", async () => {
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        expect(wrapper.text()).toContain("Confirmed");
        expect(button(wrapper).exists()).toBe(true);
        expect(wrapper.get("[data-test=booking-manage]").text()).not.toContain(
            "Paid tickets can't be cancelled",
        );

        await button(wrapper).trigger("click");
        expect(dialog(wrapper).text()).toContain("Refund: ₱3,000.");
        await dialog(wrapper).get("[data-test=cancel-confirm]").trigger("click");
        await flushPromises();

        expect(server.count(cancelKey(REF1))).toBe(1);
        expect(server.count(getKey(REF1))).toBe(1); // the cancel answer is used as it is
        expect(dialog(wrapper).exists()).toBe(false);
        expect(button(wrapper).exists()).toBe(false);
        expect(band(wrapper).text()).toContain("Booking cancelled");
        expect(band(wrapper).text()).toContain("Your refund of ₱3,000 is being processed.");
        expect(refund(wrapper).text()).toContain("Refund pending");
        expect(wrapper.text()).not.toContain("Refunded");
        expect(wrapper.text()).not.toContain("Confirmed");

        // The provider settles on the server; the page knows nothing until it reads.
        server.settle(REF1, "refunded");
        await flushPromises();
        expect(refund(wrapper).text()).toContain("Refund pending");
        expect(wrapper.text()).not.toContain("Refunded");
    });

    it("keeps reading while the refund is pending and shows Refunded when a GET says so", async () => {
        timers();
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        await confirmCancel(wrapper);
        expect(refund(wrapper).text()).toContain("Refund pending");

        await advance(POLL_MS); // the provider has not answered yet
        expect(server.count(getKey(REF1))).toBe(2);
        expect(refund(wrapper).text()).toContain("Refund pending");

        server.settle(REF1, "refunded");
        await advance(POLL_MS);
        expect(server.count(getKey(REF1))).toBe(3);
        expect(refund(wrapper).text()).toContain("Refunded");
        expect(refund(wrapper).text()).not.toContain("pending");
        expect(band(wrapper).text()).toContain("₱3,000 was refunded to your Card.");

        await advance(5 * POLL_MS); // settled: no more reads
        expect(server.count(getKey(REF1))).toBe(3);
        noRetry(wrapper);
    });

    it("a refund the provider failed: Refund failed, the booking stays Cancelled, no retry control", async () => {
        timers();
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        await confirmCancel(wrapper);
        server.settle(REF1, "failed");
        await advance(POLL_MS);
        expect(refund(wrapper).text()).toContain("Refund failed");
        expect(band(wrapper).text()).toContain("Booking cancelled");
        expect(wrapper.get("[data-test=booking-manage]").text()).toContain(
            "The refund of ₱3,000 did not go through. The booking stays cancelled.",
        );
        expect(wrapper.text()).not.toContain("Confirmed");
        expect(button(wrapper).exists()).toBe(false);
        noRetry(wrapper);
        const before = server.log.length;
        await advance(5 * POLL_MS); // failed is final for the buyer: no polling, no retry call
        expect(server.log.length).toBe(before);
        expect(server.log.some((entry) => /refund|retry/i.test(entry.key))).toBe(false);
    });

    it("a booking with nothing paid: refund is null, no refund line, no refund state", async () => {
        const free = { ...gaLine, unitPrice: 0, lineTotal: 0 };
        server.bookings = [serverBooking(1, { items: [free] })];
        const { wrapper } = await openRef(REF1);
        await button(wrapper).trigger("click");
        expect(dialog(wrapper).text()).toContain("Nothing was charged.");
        await dialog(wrapper).get("[data-test=cancel-confirm]").trigger("click");
        await flushPromises();
        expect(band(wrapper).text()).toBe("Booking cancelled");
        expect(refund(wrapper).exists()).toBe(false);
        expect(wrapper.find("[data-test=refund-status]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Refund");
    });

    it("an unknown refund status renders nothing", async () => {
        server.bookings = [
            serverBooking(1, {
                status: "cancelled",
                cancellable: false,
                refund: { status: "settled", amount: 3000, reason: "buyer_cancel" },
            }),
        ];
        const { wrapper } = await openRef(REF1);
        expect(band(wrapper).text()).toBe("Booking cancelled");
        expect(wrapper.find("[data-test=refund-status]").exists()).toBe(false);
    });

    it("no button when the server says cancellable is false, or the cutoff passed", async () => {
        server.bookings = [
            serverBooking(1, { cancellable: false }),
            serverBooking(2, { cancelUntil: iso(-1) }),
        ];
        for (const ref of [REF1, REF2]) {
            const { wrapper } = await openRef(ref);
            expect(button(wrapper).exists()).toBe(false);
            expect(wrapper.get("[data-test=contact-organiser-text]").text()).toContain(
                "It is too late to cancel in the app.",
            );
            expect(wrapper.text()).toContain("Confirmed");
        }
    });
});

describe("cancel refused by the server", () => {
    it("409 cancel_closed: the dialog closes, the booking is read again and the closed copy shows", async () => {
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        // The cutoff passed on the server while the page was open.
        Object.assign(server.bookings[0], { cancellable: false, cancelUntil: iso(-1) });
        server.force[cancelKey(REF1)] = [
            409,
            { code: "cancel_closed", message: "Cancel is not available." },
        ];
        await confirmCancel(wrapper);
        expect(server.count(cancelKey(REF1))).toBe(1);
        expect(server.count(getKey(REF1))).toBe(2);
        expect(dialog(wrapper).exists()).toBe(false);
        expect(button(wrapper).exists()).toBe(false);
        expect(wrapper.get("[data-test=contact-organiser-text]").text()).toContain(
            "too late to cancel in the app",
        );
        expect(wrapper.text()).not.toContain("We could not cancel");
        expect(wrapper.text()).toContain("Confirmed");
    });

    it("409 cancel_closed closes the button even when the re-read still says cancellable", async () => {
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        server.force[cancelKey(REF1)] = [409, { code: "cancel_closed", message: "Closed." }];
        await confirmCancel(wrapper);
        expect(button(wrapper).exists()).toBe(false);
        expect(wrapper.get("[data-test=contact-organiser-text]").exists()).toBe(true);
    });

    it("409 not_cancellable: the booking was cancelled elsewhere, the page shows what the server says now", async () => {
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        Object.assign(server.bookings[0], {
            status: "cancelled",
            cancellable: false,
            cancelledAt: new Date().toISOString(),
            refund: { status: "pending", amount: 3000, reason: "buyer_cancel", attempts: 1 },
        });
        await confirmCancel(wrapper);
        expect(server.count(cancelKey(REF1))).toBe(1);
        expect(dialog(wrapper).exists()).toBe(false);
        expect(band(wrapper).text()).toContain("Booking cancelled");
        expect(refund(wrapper).text()).toContain("Refund pending");
        expect(wrapper.text()).not.toContain("We could not cancel");
    });

    it("404: the booking is gone, the page says Booking not found", async () => {
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        server.bookings = [];
        await confirmCancel(wrapper);
        expect(server.count(cancelKey(REF1))).toBe(1);
        expect(wrapper.text()).toContain("Booking not found");
        expect(dialog(wrapper).exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Wakas at Simula");
    });

    it("401: the session ended, the handler is told once and no error copy shows", async () => {
        const unauthorized = vi.fn();
        app.setUnauthorizedHandler(unauthorized);
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        server.user = null;
        await confirmCancel(wrapper);
        expect(unauthorized).toHaveBeenCalledTimes(1);
        expect(server.count(cancelKey(REF1))).toBe(1);
        expect(server.count(getKey(REF1))).toBe(1); // nothing is read: the session is over
        expect(dialog(wrapper).exists()).toBe(false);
        expect(wrapper.text()).not.toContain("We could not cancel");
    });

    it("403 invalid CSRF token: one fresh token, one retry, then it works", async () => {
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        server.once[cancelKey(REF1)] = [403, { message: "Invalid CSRF token." }];
        await confirmCancel(wrapper);
        expect(server.count(cancelKey(REF1))).toBe(2);
        expect(server.count("GET /auth/csrf")).toBe(2);
        expect(band(wrapper).text()).toContain("Booking cancelled");
        expect(refund(wrapper).text()).toContain("Refund pending");
        expect(wrapper.text()).not.toContain("We could not cancel");
    });

    it("any other 403 is not retried and is treated as no clear answer", async () => {
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        server.force[cancelKey(REF1)] = [403, { message: "Forbidden." }];
        await confirmCancel(wrapper);
        expect(server.count(cancelKey(REF1))).toBe(1);
        expect(dialogError(wrapper).text()).toContain("We could not cancel the booking");
        expect(wrapper.text()).toContain("Confirmed");
    });
});

describe("cancel with no clear answer (the server may have committed)", () => {
    it.each([
        ["a lost connection", "network"],
        ["a 502", [502, { message: "Bad gateway." }]],
        ["a 503", [503, { message: "Unavailable." }]],
    ])(
        "%s AFTER the commit: the page reads the booking and shows it cancelled, no error",
        async (_name, lost) => {
            server.bookings = [serverBooking(1)];
            const { wrapper } = await openRef(REF1);
            server.lost[cancelKey(REF1)] = lost;
            await confirmCancel(wrapper);
            expect(server.count(cancelKey(REF1))).toBe(1); // never sent twice by the client
            expect(server.count(getKey(REF1))).toBe(2);
            expect(dialog(wrapper).exists()).toBe(false);
            expect(band(wrapper).text()).toContain("Booking cancelled");
            expect(refund(wrapper).text()).toContain("Refund pending");
            expect(wrapper.text()).not.toContain("We could not cancel");
            expect(wrapper.text()).not.toContain("Confirmed");
        },
    );

    it.each([
        ["a lost connection", "network"],
        ["a 500", [500, { message: "Something went wrong." }]],
        ["a 504", [504, { message: "Gateway timeout." }]],
    ])(
        "%s BEFORE the commit: the re-read says confirmed, so the dialog shows the error and can try again",
        async (_name, forced) => {
            server.bookings = [serverBooking(1)];
            const { wrapper } = await openRef(REF1);
            server.force[cancelKey(REF1)] = forced;
            await confirmCancel(wrapper);
            expect(server.count(cancelKey(REF1))).toBe(1);
            expect(server.count(getKey(REF1))).toBe(2);
            expect(dialogError(wrapper).text()).toContain("We could not cancel the booking");
            expect(wrapper.text()).toContain("Confirmed");
            expect(band(wrapper).exists()).toBe(false);
            expect(
                dialog(wrapper).get("[data-test=cancel-confirm]").attributes("disabled"),
            ).toBeUndefined();

            // The user tries again by hand; this time it goes through.
            delete server.force[cancelKey(REF1)];
            await dialog(wrapper).get("[data-test=cancel-confirm]").trigger("click");
            await flushPromises();
            expect(server.count(cancelKey(REF1))).toBe(2);
            expect(band(wrapper).text()).toContain("Booking cancelled");
        },
    );

    it("when the re-read fails too the dialog shows the error and the booking stays on the page", async () => {
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        server.force[cancelKey(REF1)] = "network";
        server.force[getKey(REF1)] = "network";
        await confirmCancel(wrapper);
        expect(dialogError(wrapper).text()).toContain("We could not cancel the booking");
        expect(wrapper.text()).toContain("Wakas at Simula");
        expect(wrapper.text()).not.toContain("We could not load your booking");
    });

    it("the button is disabled while the cancel is on its way: one press, one POST", async () => {
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        const release = gate(cancelKey(REF1), { once: true });
        await button(wrapper).trigger("click");
        const confirm = dialog(wrapper).get("[data-test=cancel-confirm]");
        await confirm.trigger("click");
        await confirm.trigger("click");
        expect(confirm.attributes("disabled")).toBeDefined();
        release();
        await flushPromises();
        expect(server.count(cancelKey(REF1))).toBe(1);
        expect(band(wrapper).text()).toContain("Booking cancelled");
    });
});

describe("late answers, polling clean-up and states", () => {
    it("a read that started before the cancel and arrives after it cannot bring the old booking back", async () => {
        timers();
        // A queued confirmation email keeps a confirmed booking polling.
        server.bookings = [
            serverBooking(1, { confirmationEmail: { status: "queued", sentAt: null } }),
        ];
        const { wrapper } = await openRef(REF1);
        const release = gate(getKey(REF1), { once: true });
        await advance(POLL_MS); // the poll's GET is on its way, answered with the old booking
        expect(server.count(getKey(REF1))).toBe(2);

        await confirmCancel(wrapper); // the cancel commits and answers first
        expect(band(wrapper).text()).toContain("Booking cancelled");
        release(); // the late GET carries `confirmed`
        await flushPromises();
        expect(band(wrapper).exists()).toBe(true);
        expect(refund(wrapper).text()).toContain("Refund pending");
        expect(wrapper.text()).not.toContain("Confirmed");
        expect(button(wrapper).exists()).toBe(false);
    });

    it("leaving the page while the refund is pending stops all reads", async () => {
        timers();
        server.bookings = [
            serverBooking(1, {
                status: "cancelled",
                cancellable: false,
                refund: { status: "pending", amount: 3000, reason: "buyer_cancel", attempts: 1 },
            }),
        ];
        const { wrapper } = await openRef(REF1);
        expect(server.count(getKey(REF1))).toBe(1);
        wrapper.unmount();
        mounted.splice(mounted.indexOf(wrapper), 1);
        await advance(10 * POLL_MS);
        expect(server.count(getKey(REF1))).toBe(1);
    });

    it("an answer that arrives after the page was left changes nothing and throws nothing", async () => {
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        const release = gate(cancelKey(REF1), { once: true });
        await button(wrapper).trigger("click");
        await dialog(wrapper).get("[data-test=cancel-confirm]").trigger("click");
        wrapper.unmount();
        mounted.splice(mounted.indexOf(wrapper), 1);
        release();
        await flushPromises();
        expect(server.count(cancelKey(REF1))).toBe(1);
    });

    it("going to another booking clears the old timer: only the new reference is read", async () => {
        timers();
        const pending = {
            status: "cancelled",
            cancellable: false,
            refund: { status: "pending", amount: 3000, reason: "buyer_cancel", attempts: 1 },
        };
        server.bookings = [serverBooking(1, pending), serverBooking(2, pending)];
        const { router } = await openRef(REF1);
        expect(server.count(getKey(REF1))).toBe(1);
        await router.push(`/bookings/${REF2}`);
        await flushPromises();
        expect(server.count(getKey(REF2))).toBe(1);

        await advance(POLL_MS);
        expect(server.count(getKey(REF1))).toBe(1); // the first page's timer never fired
        expect(server.count(getKey(REF2))).toBe(2);
    });

    it("a refund still pending after 20 more reads shows Check again, which reads once and starts over", async () => {
        timers();
        server.bookings = [
            serverBooking(1, {
                status: "cancelled",
                cancellable: false,
                refund: { status: "pending", amount: 3000, reason: "buyer_cancel", attempts: 1 },
            }),
        ];
        const { wrapper } = await openRef(REF1);
        const again = () => wrapper.findAll("button").find((b) => /check again/i.test(b.text()));
        for (let i = 0; i < MAX_POLLS - 1; i += 1) await advance(POLL_MS); // one read per tick
        expect(again()).toBeUndefined();
        await advance(POLL_MS);
        expect(server.count(getKey(REF1))).toBe(1 + MAX_POLLS);
        expect(again()).toBeDefined();
        expect(refund(wrapper).text()).toContain("Refund pending");

        for (let i = 0; i < 10; i += 1) await advance(POLL_MS); // it gave up: no reads on its own
        expect(server.count(getKey(REF1))).toBe(1 + MAX_POLLS);
        noRetry(wrapper);

        server.settle(REF1, "refunded");
        await again().trigger("click");
        await flushPromises();
        expect(server.count(getKey(REF1))).toBe(2 + MAX_POLLS);
        expect(refund(wrapper).text()).toContain("Refunded");
        expect(again()).toBeUndefined();
    });

    it("shows the loading state, then an error with Try again for a 500", async () => {
        server.bookings = [serverBooking(1)];
        server.force[getKey(REF1)] = [500, { message: "Something went wrong." }];
        const release = gate(getKey(REF1), { once: true });
        const { wrapper } = await mountPage(pages.detail, `/bookings/${REF1}`);
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        release();
        await flushPromises();
        expect(wrapper.text()).toContain("We could not load your booking");
        expect(button(wrapper).exists()).toBe(false);

        delete server.force[getKey(REF1)];
        await wrapper.get("button.btn-outline").trigger("click");
        await flushPromises();
        expect(button(wrapper).exists()).toBe(true);
    });

    it("says Booking not found for a malformed reference, with no cancel button", async () => {
        const { wrapper } = await open("/bookings/HHB-1");
        expect(wrapper.text()).toContain("Booking not found");
        expect(button(wrapper).exists()).toBe(false);
    });

    it("never sends a request to a refund or retry route", async () => {
        timers();
        server.bookings = [serverBooking(1)];
        const { wrapper } = await openRef(REF1);
        await confirmCancel(wrapper);
        server.settle(REF1, "failed");
        await advance(3 * POLL_MS);
        const keys = new Set(server.log.map((entry) => entry.key));
        expect([...keys].sort()).toEqual(["GET /auth/csrf", cancelKey(REF1), getKey(REF1)].sort());
    });
});
