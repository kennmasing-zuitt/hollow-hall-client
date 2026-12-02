import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import BookingDetailPage from "../src/pages/BookingDetailPage.vue";
import { POLL_MS } from "../src/utils/useBookingPoll.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

const START = new Date("2026-12-01T10:00:00.000Z");
const mounted = [];
const realGet = api.get.bind(api);

const GA = "HB-260418-0731";
const VIP = "HB-260418-0802";
const PENDING = "HB-260418-0915";
const FAILED = "HB-260418-0644";
const CANCELLED = "HB-260418-0520";
const PAST = "HB-251120-0210";
const ADMINS = "HB-260418-0999";

const signIn = () =>
    api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });

async function open(ref) {
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(`/bookings/${ref}`);
    await router.isReady();
    const wrapper = mount(BookingDetailPage, { global: { plugins: [pinia, router] } });
    mounted.push(wrapper);
    await flushPromises();
    return wrapper;
}

async function advance(ms) {
    vi.advanceTimersByTime(ms);
    await flushPromises();
}

const qr = (wrapper) => wrapper.find("[data-test=booking-qr]");

beforeEach(async () => {
    resetEnvironment();
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(START);
    await signIn();
    vi.spyOn(api, "get");
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("BookingDetailPage: confirmed booking", () => {
    it("shows reference, status, event, date, venue, tier, quantity and amount", async () => {
        const wrapper = await open(GA);
        const text = wrapper.text();
        expect(text).toContain(GA);
        expect(text).toContain("Booking confirmed");
        expect(wrapper.get("h1").text()).toContain("WAKAS AT SIMULA");
        expect(text).toContain("WAKAS AT SIMULA");
        expect(text).toContain("1 × General admission");
        expect(text).toContain("₱2,500");
        expect(text).toContain("GCash");
        expect(text).toContain("SMDC Festival Grounds");
        expect(text).toContain("Gates 15:00 PHT");
        expect(text).toContain("Show at the gate · " + GA);
    });

    it("shows the date as a time element in UTC and Manila text", async () => {
        const wrapper = await open(GA);
        const time = wrapper.get("[data-test=booking-ticket] time");
        expect(time.attributes("datetime")).toMatch(/Z$/);
        expect(time.text()).toMatch(/(MON|TUE|WED|THU|FRI|SAT|SUN), [A-Z]{3} \d+/);
    });

    it("shows the QR code as an SVG labelled with the reference", async () => {
        const wrapper = await open(GA);
        const svg = qr(wrapper).get("svg");
        expect(svg.attributes("aria-label")).toContain(GA);
    });

    it("puts only the reference in the QR code: no personal or payment data", async () => {
        const wrapper = await open(GA);
        const payload = qr(wrapper).attributes("data-payload");
        expect(payload).toMatch(/^HHB1:HB-\d{6}-\d{4}$/);
        expect(payload).toBe(`HHB1:${GA}`);
        const user = mockUsers[0];
        for (const secret of [user.email, user.name, user.id, "7731 0418"]) {
            expect(payload).not.toContain(secret);
        }
    });

    it("has no red button, and says cancel is not available inside 24 hours", async () => {
        const today = mockEvents.find((e) => e.id === "1");
        vi.setSystemTime(Date.parse(today.startsAt) - 2 * 3600000);
        const wrapper = await open(GA);
        expect(wrapper.findAll(".btn-primary")).toHaveLength(0);
        expect(wrapper.get("[data-test=booking-manage]").text()).toContain(
            "Cancel is not available",
        );
        expect(wrapper.get("a").attributes("href")).toBe("/my-bookings");
    });

    it("shows a past confirmed booking too", async () => {
        const wrapper = await open(PAST);
        expect(wrapper.text()).toContain("Midnight Static");
        expect(qr(wrapper).exists()).toBe(true);
    });
});

describe("BookingDetailPage: VIP booking", () => {
    it("shows the inclusions and the brass label and border", async () => {
        const wrapper = await open(VIP);
        const ticket = wrapper.get("[data-test=booking-ticket]");
        expect(ticket.classes()).toContain("vip-line");
        expect(ticket.get(".vip-label").text()).toBe("Admit one");
        const block = wrapper.get("[data-test=vip-inclusions]");
        expect(block.get(".vip-label").text()).toBe("VIP · VIP standing");
        for (const item of [
            "Front pit standing",
            "Gate 1 entry and VIP tent",
            "General admission included",
        ]) {
            expect(block.text()).toContain(item);
        }
        expect(wrapper.text()).toContain("2 × VIP standing");
        expect(wrapper.text()).toContain("₱13,000");
        expect(qr(wrapper).exists()).toBe(true);
    });

    it("has no VIP block or brass for general admission", async () => {
        const wrapper = await open(GA);
        expect(wrapper.find("[data-test=vip-inclusions]").exists()).toBe(false);
        expect(wrapper.find(".vip-line, .vip-label").exists()).toBe(false);
    });
});

describe("BookingDetailPage: pending, failed and cancelled", () => {
    it("shows Processing with no QR code, then Confirmed with the code, without a reload", async () => {
        const wrapper = await open(PENDING);
        expect(wrapper.text()).toContain("Processing");
        expect(wrapper.text()).toContain("Payment being checked.");
        expect(qr(wrapper).exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Booking confirmed");

        await advance(POLL_MS);
        expect(qr(wrapper).exists()).toBe(false);
        await advance(POLL_MS + 1000); // the mock confirms 6 s after the first read
        expect(wrapper.text()).toContain("Booking confirmed");
        expect(qr(wrapper).get("svg").attributes("aria-label")).toContain(PENDING);
    });

    it("offers Check again when it is still pending after 20 checks", async () => {
        const wrapper = await open(PENDING);
        api.get.mockImplementation(async (url, ...rest) => {
            const response = await realGet(url, ...rest);
            if (url.startsWith("/bookings/")) {
                response.data.booking.status = "pending";
            }
            return response;
        });
        for (let i = 0; i < 21; i++) await advance(POLL_MS);
        expect(wrapper.text()).toContain("Still processing");
        expect(wrapper.findAll("button").some((b) => b.text() === "Check again")).toBe(true);
    });

    it("says the payment was not completed and shows no QR code", async () => {
        const wrapper = await open(FAILED);
        expect(wrapper.text()).toContain("Payment not completed");
        expect(wrapper.text()).toContain("Not paid");
        expect(qr(wrapper).exists()).toBe(false);
    });

    it("says the booking was cancelled and shows no QR code", async () => {
        const wrapper = await open(CANCELLED);
        expect(wrapper.text()).toContain("This booking was cancelled.");
        expect(qr(wrapper).exists()).toBe(false);
    });
});

describe("BookingDetailPage: wording", () => {
    // The page must not say what the code does at the gate. The VIP inclusion "Gate 1 entry"
    // is the tier's own text, so VIP is checked with that block taken out.
    const FORBIDDEN =
        /entry|enter|reuse|re-use|one-time|single use|once|scan(ned)? in|check(ed)? in|valid for/i;

    it.each([GA, VIP, PENDING, FAILED, CANCELLED, PAST])(
        "does not say the code records entry or stops reuse (%s)",
        async (ref) => {
            const wrapper = await open(ref);
            const inclusions = wrapper.find("[data-test=vip-inclusions]");
            if (inclusions.exists()) inclusions.element.remove();
            expect(wrapper.text()).not.toMatch(FORBIDDEN);
        },
    );
});

describe("BookingDetailPage: only the owner", () => {
    it("shows Booking not found for another user's booking, with no QR and none of its data", async () => {
        const wrapper = await open(ADMINS);
        expect(wrapper.get("h1").text()).toBe("Booking not found");
        expect(qr(wrapper).exists()).toBe(false);
        expect(wrapper.text()).not.toContain(ADMINS);
        expect(wrapper.text()).not.toContain("7999 0418");
        expect(wrapper.get("a[href='/my-bookings']").exists()).toBe(true);
    });

    it("shows Booking not found for an unknown reference", async () => {
        const wrapper = await open("HB-000000-0000");
        expect(wrapper.get("h1").text()).toBe("Booking not found");
        expect(qr(wrapper).exists()).toBe(false);
    });
});

describe("BookingDetailPage: other states", () => {
    it("shows a loading state first", async () => {
        const { pinia, router } = await createTestApp({ guard: true });
        router.push(`/bookings/${GA}`);
        await router.isReady();
        const wrapper = mount(BookingDetailPage, { global: { plugins: [pinia, router] } });
        mounted.push(wrapper);
        expect(wrapper.text()).toContain("Loading your booking");
    });

    it("shows an error with a retry on a server error, and retries", async () => {
        let failed = false;
        api.get.mockImplementation((url, ...rest) => {
            if (url.startsWith("/bookings/") && !failed) {
                failed = true;
                return Promise.reject({ response: { status: 500 } });
            }
            return realGet(url, ...rest);
        });
        const wrapper = await open(GA);
        expect(wrapper.get("[role=alert]").text()).toContain("We could not load your booking");
        expect(qr(wrapper).exists()).toBe(false);
        await wrapper.get("[role=alert] button").trigger("click");
        await flushPromises();
        expect(wrapper.text()).toContain("Booking confirmed");
        expect(qr(wrapper).exists()).toBe(true);
    });
});
