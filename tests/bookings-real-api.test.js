import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Real-API transport (VITE_USE_MOCKS=false) against a test double of the server's HTTP layer
// (hollow-hall-server v1.3.0, GET /bookings and GET /bookings/:ref). The mock adapter is replaced
// by one that counts and throws: every test ends by asserting it was never asked to handle a
// request.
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
const iso = (days, hour = 12) => {
    const day = new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
    return `${day}T${String(hour).padStart(2, "0")}:00:00.000Z`;
};

const ME = "user-me";
const OTHER = "user-other";
const REF_PATTERN = /^HHB-\d{6}-\d{4,}$/;
const QR_PATTERN = /^HHB1:HHB-\d{6}-\d{4,}\.[2-9A-HJKMNP-TV-Z]{6}$/;

const gaLine = {
    tierId: "t-ga",
    name: "General admission",
    type: "ga",
    qty: 2,
    unitPrice: 1500,
    lineTotal: 3000,
    inclusions: ["Entry to the event"],
};
const vipLine = {
    tierId: "t-gold",
    name: "Gold",
    type: "vip",
    qty: 1,
    unitPrice: 6000,
    lineTotal: 6000,
    inclusions: ["Front pit standing", "General admission included"],
};

// One booking as the server sends it: pesos, `items`, no `qrCode` (the detail adds it).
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
        tier: { id: items[0].tierId, name: items[0].name, vip: items[0].type === "vip" },
        items,
        qty: items.reduce((sum, line) => sum + line.qty, 0),
        total: items.reduce((sum, line) => sum + line.lineTotal, 0),
        currency: "PHP",
        payment: {
            method: "GCash",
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
        // owner and secret never leave the double: they are the server's records
        _owner: over._owner ?? ME,
        _secret: over._secret ?? "K7M2QX",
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
    return view;
};

function createServer() {
    const server = {
        user: ME, // the signed-in account; null is signed out
        bookings: [],
        log: [], // { key, params }
        force: {}, // "GET /path" -> [status, data] | "network"
        gates: {}, // "GET /path" -> promise the answer waits for (delivery delay)
        count: (key) => server.log.filter((entry) => entry.key === key).length,
    };
    return server;
}

// The server's rules for the two routes, written out (not shared with the client code).
function handle(server, config) {
    const path = String(config.url).split("?")[0];
    const params = config.params ?? {};
    if (!server.user) return answer(config, 401, { message: "Not signed in." });
    if (path === "/bookings") {
        const page = params.page === undefined ? 1 : Number(params.page);
        const limit = params.limit === undefined ? 50 : Number(params.limit);
        const errors = {};
        if (!Number.isInteger(page) || page < 1) errors.page = "Page must be 1 or more.";
        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
            errors.limit = "Limit must be 1 to 100.";
        }
        if (Object.keys(errors).length) {
            return answer(config, 422, { message: "Check the highlighted fields.", errors });
        }
        const own = server.bookings
            .filter(
                (b) => b._owner === server.user && ["confirmed", "cancelled"].includes(b.status),
            )
            .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        return answer(config, 200, {
            bookings: own.slice((page - 1) * limit, page * limit).map(publicView),
            page,
            pageSize: limit,
            total: own.length,
            totalPages: Math.max(1, Math.ceil(own.length / limit)),
        });
    }
    const match = /^\/bookings\/([^/]+)$/.exec(path);
    if (match) {
        const ref = decodeURIComponent(match[1]);
        const found = REF_PATTERN.test(ref)
            ? server.bookings.find((b) => b.ref === ref && b._owner === server.user)
            : null;
        if (!found) return answer(config, 404, { message: "Booking not found." });
        const view = publicView(found);
        if (found.status === "confirmed") view.qrCode = `HHB1:${found.ref}.${found._secret}`;
        return answer(config, 200, { booking: view });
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
    const [apiModule, bookingsApi, pinia, routerModule, vueRouter, list, detail, confirmation] =
        await Promise.all([
            import("../src/api.js"),
            import("../src/mods/bookings/bookings.api.js"),
            import("pinia"),
            import("../src/router/index.js"),
            import("vue-router"),
            import("../src/pages/account/MyBookingsPage.vue"),
            import("../src/pages/account/BookingDetailPage.vue"),
            import("../src/pages/account/ConfirmationPage.vue"),
        ]);
    pinia.setActivePinia(pinia.createPinia());
    apiModule.api.defaults.adapter = async (config) => {
        const key = `${String(config.method).toUpperCase()} ${String(config.url).split("?")[0]}`;
        server.log.push({ key, params: config.params });
        const forced = server.force[key];
        if (forced === "network") throw new AxiosError("Network Error", "ERR_NETWORK", config);
        let result;
        let failure;
        try {
            result = forced ? answer(config, forced[0], forced[1]) : handle(server, config);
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
    pages = { list: list.default, detail: detail.default, confirmation: confirmation.default };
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

// Hold the answer to `key` until the returned function is called. With { once: true } only the
// next request is held; later ones are answered at once.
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
    const wrapper = mount(component, { global: { plugins: [app.pinia, router] } });
    mounted.push(wrapper);
    return { wrapper, router };
}
const open = async (component, path) => {
    const result = await mountPage(component, path);
    await flushPromises();
    return result;
};

const rows = (wrapper) => wrapper.findAll("[data-test=booking-row]");
const qr = (wrapper) => wrapper.find("[data-test=booking-qr]");

describe("bookings over the real transport: the API calls", () => {
    it("uses the real adapter", () => {
        expect(app.useMocks).toBe(false);
    });

    it("reads every page of the list: limit 100, page 1, then page 2", async () => {
        server.bookings = Array.from({ length: 130 }, (_, i) => serverBooking(i + 1));
        const found = await app.bookingsApi.fetchMyBookings();
        expect(found).toHaveLength(130);
        expect(new Set(found.map((b) => b.ref)).size).toBe(130);
        expect(server.log.map((entry) => [entry.key, entry.params])).toEqual([
            ["GET /bookings", { page: 1, limit: 100 }],
            ["GET /bookings", { page: 2, limit: 100 }],
        ]);
    });

    it("asks once for a short list, and never asks for a page the server did not announce", async () => {
        server.bookings = [serverBooking(1)];
        expect(await app.bookingsApi.fetchMyBookings()).toHaveLength(1);
        expect(server.count("GET /bookings")).toBe(1);
    });

    it("stops after 20 pages even when the server keeps announcing more", async () => {
        server.force["GET /bookings"] = [
            200,
            { bookings: [], page: 1, pageSize: 100, total: 99999, totalPages: 5000 },
        ];
        await app.bookingsApi.fetchMyBookings();
        expect(server.count("GET /bookings")).toBe(20);
    });

    it("reads one booking with the server's path and keeps the qrCode as sent", async () => {
        server.bookings = [serverBooking(7, { items: [gaLine, vipLine] })];
        const booking = await app.bookingsApi.fetchBooking("HHB-261209-0007");
        expect(server.log.map((entry) => entry.key)).toEqual(["GET /bookings/HHB-261209-0007"]);
        expect(booking.items).toHaveLength(2);
        expect(booking.qrCode).toBe("HHB1:HHB-261209-0007.K7M2QX");
        expect(booking).not.toHaveProperty("_secret");
    });

    it("another user's reference and a malformed one are both a 404 with a message", async () => {
        server.bookings = [serverBooking(7, { _owner: OTHER })];
        for (const ref of ["HHB-261209-0007", "HHB-1", "nope"]) {
            await expect(app.bookingsApi.fetchBooking(ref)).rejects.toMatchObject({
                response: { status: 404, data: { message: "Booking not found." } },
            });
        }
    });

    it("a bad page or limit is a 422 with { message, errors } and no data", async () => {
        for (const params of [{ limit: 0 }, { limit: 101 }, { page: 0 }]) {
            await expect(app.api.get("/bookings", { params })).rejects.toMatchObject({
                response: { status: 422, data: { errors: expect.any(Object) } },
            });
        }
    });

    it("signed out is a 401 on both routes", async () => {
        server.user = null;
        await expect(app.bookingsApi.fetchMyBookings()).rejects.toMatchObject({
            response: { status: 401 },
        });
        await expect(app.bookingsApi.fetchBooking("HHB-261209-0001")).rejects.toMatchObject({
            response: { status: 401 },
        });
    });
});

describe("My bookings over the real transport", () => {
    it("lists what the server sent, one line per tier, the total once, and no QR code", async () => {
        server.bookings = [
            serverBooking(1, { items: [gaLine, vipLine] }),
            serverBooking(2, { status: "cancelled" }),
            serverBooking(3, { _owner: OTHER }),
        ];
        const { wrapper } = await open(pages.list, "/my-bookings");
        expect(server.log.map((entry) => entry.key)).toEqual(["GET /bookings"]);
        expect(rows(wrapper)).toHaveLength(1);
        expect(
            rows(wrapper)[0]
                .findAll("[data-test=booking-line]")
                .map((l) => l.text()),
        ).toEqual(["GA2 × General admission₱1,500 each₱3,000", "VIP1 × Gold₱6,000 each₱6,000"]);
        expect(rows(wrapper)[0].find(".booking-row-price").text()).toBe("₱9,000");
        expect(wrapper.text()).toContain("Cancelled · 1");
        expect(wrapper.find("[data-test=booking-qr]").exists()).toBe(false);
        expect(wrapper.html()).not.toContain("HHB1:");
        expect(wrapper.text()).not.toContain("HHB-261209-0003");
    });

    it("shows the empty state for an empty list", async () => {
        const { wrapper } = await open(pages.list, "/my-bookings");
        expect(wrapper.text()).toContain("No bookings yet");
        expect(rows(wrapper)).toHaveLength(0);
    });

    it("shows the loading state first, then the list", async () => {
        server.bookings = [serverBooking(1)];
        const release = gate("GET /bookings");
        const { wrapper } = await mountPage(pages.list, "/my-bookings");
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        expect(rows(wrapper)).toHaveLength(0);
        release();
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(false);
        expect(rows(wrapper)).toHaveLength(1);
    });

    it("shows an error state for a 500, and Try again reads the list", async () => {
        server.bookings = [serverBooking(1)];
        server.force["GET /bookings"] = [500, { message: "Something went wrong." }];
        const { wrapper } = await open(pages.list, "/my-bookings");
        expect(wrapper.text()).toContain("We could not load your bookings");
        expect(rows(wrapper)).toHaveLength(0);

        delete server.force["GET /bookings"];
        await wrapper.get("button").trigger("click");
        await flushPromises();
        expect(rows(wrapper)).toHaveLength(1);
        expect(wrapper.text()).not.toContain("We could not load");
    });

    it("a 401 ends the session: the handler is told and no booking is shown", async () => {
        const unauthorized = vi.fn();
        app.setUnauthorizedHandler(unauthorized);
        server.bookings = [serverBooking(1)];
        server.user = null;
        const { wrapper } = await open(pages.list, "/my-bookings");
        expect(unauthorized).toHaveBeenCalledTimes(1);
        expect(rows(wrapper)).toHaveLength(0);
        expect(wrapper.text()).not.toContain("Wakas at Simula");
    });

    it("a 422 or a lost connection shows the error state, never data", async () => {
        server.bookings = [serverBooking(1)];
        for (const forced of [
            [422, { message: "Check the highlighted fields.", errors: {} }],
            "network",
        ]) {
            server.force["GET /bookings"] = forced;
            const { wrapper } = await open(pages.list, "/my-bookings");
            expect(wrapper.text()).toContain("We could not load your bookings");
            expect(rows(wrapper)).toHaveLength(0);
        }
    });

    it("a 429 shows the error state too", async () => {
        server.force["GET /bookings"] = [429, { message: "Too many requests." }];
        const { wrapper } = await open(pages.list, "/my-bookings");
        expect(wrapper.text()).toContain("We could not load your bookings");
    });

    it("an answer that arrives after the page was left changes nothing and throws nothing", async () => {
        server.bookings = [serverBooking(1)];
        const release = gate("GET /bookings");
        const { wrapper } = await mountPage(pages.list, "/my-bookings");
        wrapper.unmount();
        mounted.splice(mounted.indexOf(wrapper), 1);
        release();
        await flushPromises();
        expect(server.count("GET /bookings")).toBe(1);
    });
});

describe("Booking details over the real transport", () => {
    it("shows both tier lines, the total once, and draws the qrCode the server sent", async () => {
        server.bookings = [serverBooking(7, { items: [gaLine, vipLine] })];
        const { wrapper } = await open(pages.detail, "/bookings/HHB-261209-0007");
        expect(server.log.map((entry) => entry.key)).toEqual(["GET /bookings/HHB-261209-0007"]);
        const lines = wrapper.findAll("[data-test=booking-line]");
        expect(lines).toHaveLength(2);
        expect(lines[0].text()).toBe("GA2 × General admission₱1,500 each₱3,000");
        expect(lines[1].text()).toBe("VIP1 × Gold₱6,000 each₱6,000");
        expect(wrapper.findAll("[data-test=booking-amount]")).toHaveLength(1);
        expect(wrapper.get("[data-test=booking-amount]").text()).toMatch(/^₱9,000 · GCash/);
        expect(wrapper.get("[data-test=vip-inclusions]").text()).toContain("Front pit standing");
        expect(wrapper.get("[data-test=booking-ticket]").classes()).toContain("vip-line");

        const payload = qr(wrapper).attributes("data-payload");
        expect(payload).toBe("HHB1:HHB-261209-0007.K7M2QX");
        expect(payload).toMatch(QR_PATTERN);
    });

    it("has the PDF button disabled and still offers the calendar", async () => {
        server.bookings = [serverBooking(7)];
        const { wrapper } = await open(pages.detail, "/bookings/HHB-261209-0007");
        const pdf = wrapper.get("[data-test=download-ticket]");
        expect(pdf.attributes("disabled")).toBeDefined();
        expect(pdf.attributes("aria-disabled")).toBe("true");
        expect(wrapper.text()).toContain("Add to calendar");
    });

    it("shows no QR code for a pending, failed or cancelled booking, even if one were sent", async () => {
        for (const [n, status] of [
            [1, "pending"],
            [2, "failed"],
            [3, "cancelled"],
        ]) {
            server.bookings = [
                serverBooking(n, {
                    status,
                    payment: { method: "GCash", ref: "HHP-1", verifiedAt: null },
                }),
            ];
            const { wrapper } = await open(pages.detail, `/bookings/HHB-261209-000${n}`);
            expect(qr(wrapper).exists()).toBe(false);
            expect(wrapper.html()).not.toContain("HHB1:");
        }
    });

    it("says Booking not found for another user's booking, with no data and no QR", async () => {
        server.bookings = [serverBooking(7, { _owner: OTHER })];
        const { wrapper } = await open(pages.detail, "/bookings/HHB-261209-0007");
        expect(wrapper.text()).toContain("Booking not found");
        expect(qr(wrapper).exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Wakas at Simula");
    });

    it("says Booking not found for a malformed reference", async () => {
        const { wrapper } = await open(pages.detail, "/bookings/HHB-1");
        expect(wrapper.text()).toContain("Booking not found");
    });

    it("shows the loading state, then an error state with retry for a 500", async () => {
        server.bookings = [serverBooking(7)];
        server.force["GET /bookings/HHB-261209-0007"] = [500, { message: "Something went wrong." }];
        const release = gate("GET /bookings/HHB-261209-0007", { once: true });
        const { wrapper } = await mountPage(pages.detail, "/bookings/HHB-261209-0007");
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        release();
        await flushPromises();
        expect(wrapper.text()).toContain("We could not load your booking");
        expect(qr(wrapper).exists()).toBe(false);

        delete server.force["GET /bookings/HHB-261209-0007"];
        await wrapper.get("button.btn-outline").trigger("click");
        await flushPromises();
        expect(qr(wrapper).exists()).toBe(true);
    });

    it("a 401, a 422 and a 429 show the error state, not the booking", async () => {
        server.bookings = [serverBooking(7)];
        for (const status of [401, 422, 429]) {
            server.force["GET /bookings/HHB-261209-0007"] = [status, { message: "No." }];
            const { wrapper } = await open(pages.detail, "/bookings/HHB-261209-0007");
            expect(wrapper.text()).toContain("We could not load your booking");
            expect(wrapper.text()).not.toContain("Wakas at Simula");
        }
    });

    it("ignores a late answer for the booking the user already left", async () => {
        server.bookings = [
            serverBooking(1, { event: { ...serverBooking(1).event, title: "Slow Show" } }),
            serverBooking(2, { event: { ...serverBooking(2).event, title: "Quick Show" } }),
        ];
        const release = gate("GET /bookings/HHB-261209-0001", { once: true });
        const { wrapper, router } = await mountPage(pages.detail, "/bookings/HHB-261209-0001");
        await router.push("/bookings/HHB-261209-0002");
        await flushPromises();
        expect(wrapper.text()).toContain("Quick Show");

        release(); // the first answer arrives last
        await flushPromises();
        expect(wrapper.text()).toContain("Quick Show");
        expect(wrapper.text()).not.toContain("Slow Show");
        expect(wrapper.get("[data-test=booking-qr]").attributes("data-payload")).toContain(
            "HHB-261209-0002",
        );
    });
});

describe("Confirmation over the real transport", () => {
    const emailLine = (wrapper) => wrapper.find("[data-test=confirmation-email]");

    it("asks the server for the booking by its reference and ignores the route state", async () => {
        server.bookings = [serverBooking(7, { items: [gaLine, vipLine] })];
        const router = app.makeRouter();
        // A redirect that claims a different, pending booking: nothing of it may be shown.
        await router.push({
            path: "/bookings/HHB-261209-0007/confirmation",
            state: { booking: { status: "pending", ref: "HHB-999999-9999" } },
        });
        const wrapper = mount(pages.confirmation, { global: { plugins: [app.pinia, router] } });
        mounted.push(wrapper);
        await flushPromises();
        expect(server.log.map((entry) => entry.key)).toEqual(["GET /bookings/HHB-261209-0007"]);
        expect(wrapper.get("h1").text()).toBe("YOU'RE IN");
        expect(wrapper.get(".confirmation-order").text()).toBe("Order HHB-261209-0007");
        expect(wrapper.text()).not.toContain("HHB-999999-9999");
        expect(
            wrapper
                .findAll(".stat-block")
                .find((b) => b.text().startsWith("Tickets"))
                .findAll("[data-test=booking-line]")
                .map((l) => l.text()),
        ).toEqual(["GA2 × General admission₱1,500 each₱3,000", "VIP1 × Gold₱6,000 each₱6,000"]);
        expect(wrapper.get("[data-test=vip-inclusions]").text()).toContain("Gold");
    });

    it("shows PROCESSING until the server says confirmed", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        server.bookings = [
            serverBooking(7, {
                status: "pending",
                payment: { method: "GCash", ref: "HHP-1", verifiedAt: null },
            }),
        ];
        const { wrapper } = await open(
            pages.confirmation,
            "/bookings/HHB-261209-0007/confirmation",
        );
        expect(wrapper.get("h1").text()).toBe("PROCESSING");
        expect(wrapper.text()).not.toContain("YOU'RE IN");
        expect(emailLine(wrapper).exists()).toBe(false);

        server.bookings[0].status = "confirmed";
        vi.advanceTimersByTime(3000);
        await flushPromises();
        expect(server.count("GET /bookings/HHB-261209-0007")).toBe(2);
        expect(wrapper.get("h1").text()).toBe("YOU'RE IN");
    });

    it("keeps a confirmed booking on screen when a poll for its queued email fails", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        server.bookings = [
            serverBooking(7, {
                confirmationEmail: {
                    status: "queued",
                    sentAt: null,
                    toEmail: "kenneth@example.com",
                },
            }),
        ];
        const { wrapper } = await open(
            pages.confirmation,
            "/bookings/HHB-261209-0007/confirmation",
        );
        expect(wrapper.get("h1").text()).toBe("YOU'RE IN");
        expect(emailLine(wrapper).text()).toBe("Your confirmation email is on its way.");

        server.force["GET /bookings/HHB-261209-0007"] = [429, { message: "Too many requests." }];
        vi.advanceTimersByTime(3000);
        await flushPromises();
        expect(server.count("GET /bookings/HHB-261209-0007")).toBe(2);
        expect(wrapper.get("h1").text()).toBe("YOU'RE IN");
        expect(emailLine(wrapper).text()).toBe("Your confirmation email is on its way.");
        expect(wrapper.text()).not.toMatch(/something went wrong|try again/i);

        // It stopped asking: no further reads, the booking stays.
        vi.advanceTimersByTime(30000);
        await flushPromises();
        expect(server.count("GET /bookings/HHB-261209-0007")).toBe(2);
        expect(wrapper.get("h1").text()).toBe("YOU'RE IN");
    });

    it("says the email was sent only when the server says sent", async () => {
        server.bookings = [
            serverBooking(7, {
                confirmationEmail: {
                    status: "sent",
                    sentAt: iso(0),
                    toEmail: "kenneth@example.com",
                },
            }),
        ];
        const { wrapper } = await open(
            pages.confirmation,
            "/bookings/HHB-261209-0007/confirmation",
        );
        expect(emailLine(wrapper).text()).toBe(
            "We have emailed your confirmation to kenneth@example.com",
        );
    });

    it("says queued and failed honestly, and the booking stays confirmed", async () => {
        const cases = [
            [
                { status: "queued", sentAt: null, toEmail: "kenneth@example.com" },
                "Your confirmation email is on its way.",
            ],
            [
                { status: "failed", sentAt: null, toEmail: "kenneth@example.com" },
                "We could not send your confirmation email. Your booking is confirmed.",
            ],
        ];
        for (const [confirmationEmail, line] of cases) {
            server.bookings = [serverBooking(7, { confirmationEmail })];
            const { wrapper } = await open(
                pages.confirmation,
                "/bookings/HHB-261209-0007/confirmation",
            );
            expect(wrapper.get("h1").text()).toBe("YOU'RE IN");
            expect(emailLine(wrapper).text()).toBe(line);
            expect(wrapper.text()).not.toContain("We have emailed");
        }
    });

    it("shows no email line, and no claim, when the server sends no confirmationEmail (v1.3.0)", async () => {
        server.bookings = [serverBooking(7)];
        const { wrapper } = await open(
            pages.confirmation,
            "/bookings/HHB-261209-0007/confirmation",
        );
        expect(wrapper.get("h1").text()).toBe("YOU'RE IN");
        expect(emailLine(wrapper).exists()).toBe(false);
        expect(wrapper.text()).not.toMatch(/emailed|sent to|Ticket sent/i);
        // The rest of the confirmed state is still there.
        expect(wrapper.text()).toContain("View my tickets");
    });

    it("has Download PDF disabled and Add to calendar working from the server's event", async () => {
        server.bookings = [serverBooking(7)];
        const { wrapper } = await open(
            pages.confirmation,
            "/bookings/HHB-261209-0007/confirmation",
        );
        const pdf = wrapper.findAll(".text-link").find((l) => l.text() === "Download PDF");
        expect(pdf.attributes("disabled")).toBeDefined();
        expect(wrapper.findAll(".text-link").map((l) => l.text())).toContain("Add to calendar");
    });

    it("says Booking not found for another user's booking, and shows the error state for a 500", async () => {
        server.bookings = [serverBooking(7, { _owner: OTHER })];
        const notFound = await open(pages.confirmation, "/bookings/HHB-261209-0007/confirmation");
        expect(notFound.wrapper.text()).toContain("Booking not found");
        expect(notFound.wrapper.text()).not.toContain("YOU'RE IN");

        server.force["GET /bookings/HHB-261209-0007"] = [500, { message: "Something went wrong." }];
        const failed = await open(pages.confirmation, "/bookings/HHB-261209-0007/confirmation");
        expect(failed.wrapper.text()).toContain("We could not load your booking");
        expect(failed.wrapper.text()).not.toContain("YOU'RE IN");
    });
});
