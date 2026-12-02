import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { createBooking } from "../src/mocks/bookings.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import ConfirmationPage from "../src/pages/ConfirmationPage.vue";
import { POLL_MS, MAX_POLLS } from "../src/utils/useBookingPoll.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

const START = new Date("2026-12-01T10:00:00.000Z");
const mounted = [];
const realGet = api.get.bind(api);

const GA = "HB-260418-0731";
const VIP = "HB-260418-0802";
const PENDING = "HB-260418-0915";
const FAILED = "HB-260418-0644";

const signIn = () =>
    api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });
const bookingGets = () => api.get.mock.calls.filter(([url]) => url.startsWith("/bookings/"));

async function open(ref) {
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(`/bookings/${ref}/confirmation`);
    await router.isReady();
    const wrapper = mount(ConfirmationPage, { global: { plugins: [pinia, router] } });
    mounted.push(wrapper);
    await flushPromises();
    return wrapper;
}

async function advance(ms) {
    vi.advanceTimersByTime(ms);
    await flushPromises();
}

const links = (wrapper) => wrapper.findAll("a").map((a) => a.attributes("href"));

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

describe("ConfirmationPage: confirmed booking", () => {
    it("shows the reference, status, event, tier, quantity and amount", async () => {
        const wrapper = await open(GA);
        const text = wrapper.text();
        expect(text).toContain("Booking confirmed");
        expect(wrapper.get("h1").text()).toBe("YOU'RE IN");
        expect(text).toContain(`Order ${GA}`);
        expect(text).toContain("WAKAS AT SIMULA");
        expect(text).toContain("1 × General admission");
        expect(text).toContain("₱2,500 paid by GCash · Ref 7731 0418");
        expect(text).toContain(`Tickets sent to ${mockUsers[0].email}`);
    });

    it("shows the date and gates in Manila time", async () => {
        const wrapper = await open(GA);
        const facts = wrapper.get("[data-test=booking-facts]");
        expect(facts.get("time").attributes("datetime")).toMatch(/Z$/);
        expect(facts.text()).toMatch(/(MON|TUE|WED|THU|FRI|SAT|SUN), [A-Z]{3} \d+/);
        // Gates: doors at 15:00 Manila time for event 1.
        expect(facts.text()).toContain("15:00 PHT");
    });

    it("shows the VIP inclusions and the brass label for a VIP booking", async () => {
        const wrapper = await open(VIP);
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
        expect(wrapper.text()).toContain("₱25,000 paid by GCash");
    });

    it("has no VIP block for general admission", async () => {
        const wrapper = await open(GA);
        expect(wrapper.find("[data-test=vip-inclusions]").exists()).toBe(false);
    });

    it("has only the My bookings link, one red button and nothing to sell", async () => {
        const wrapper = await open(GA);
        expect(links(wrapper)).toEqual(["/my-bookings"]);
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
        expect(wrapper.find(".btn-primary").text()).toBe("Go to My bookings");
        expect(wrapper.findAll(".event-card, .pick-of-week")).toHaveLength(0);
    });
});

describe("ConfirmationPage: pending booking", () => {
    it("shows Processing and never says confirmed", async () => {
        const wrapper = await open(PENDING);
        expect(wrapper.text()).toContain("Processing");
        expect(wrapper.get("h1").text()).toBe("PROCESSING");
        expect(wrapper.text()).toContain("₱3,500 · payment being checked");
        expect(wrapper.text().toLowerCase()).not.toContain("confirmed");
        expect(wrapper.text()).not.toContain("YOU'RE IN");
        expect(links(wrapper)).toEqual(["/my-bookings"]);
        expect(wrapper.findAll(".btn-primary")).toHaveLength(0);
    });

    it("asks the server again every 3 seconds and shows Confirmed once it says so", async () => {
        const wrapper = await open(PENDING);
        expect(bookingGets()).toHaveLength(1);

        await advance(POLL_MS);
        expect(bookingGets()).toHaveLength(2);
        expect(wrapper.text()).toContain("Processing");

        await advance(POLL_MS + 1000); // the mock confirms 6 s after the first read
        expect(wrapper.text()).toContain("Booking confirmed");
        expect(wrapper.get("h1").text()).toBe("YOU'RE IN");
    });

    it("stops asking once confirmed", async () => {
        await open(PENDING);
        await advance(POLL_MS * 3);
        const count = bookingGets().length;
        await advance(POLL_MS * 5);
        expect(bookingGets()).toHaveLength(count);
    });

    it("stops asking when the page is left", async () => {
        const wrapper = await open(PENDING);
        wrapper.unmount();
        const count = bookingGets().length;
        await advance(POLL_MS * 5);
        expect(bookingGets()).toHaveLength(count);
    });

    it("gives up after 20 checks and offers Check again", async () => {
        const booking = createBooking({
            hold: { event: { id: "1" }, tier: { id: "ga" }, qty: 1 },
            userId: mockUsers[0].id,
            status: "pending",
            confirmInMs: 24 * 60 * 60 * 1000,
        });
        const wrapper = await open(booking.ref);
        for (let i = 0; i < MAX_POLLS; i++) await advance(POLL_MS);
        expect(bookingGets()).toHaveLength(MAX_POLLS + 1);
        expect(wrapper.text()).toContain("Still processing");

        await advance(POLL_MS * 5);
        expect(bookingGets()).toHaveLength(MAX_POLLS + 1);

        const button = wrapper.findAll("button").find((b) => b.text() === "Check again");
        await button.trigger("click");
        await flushPromises();
        expect(bookingGets()).toHaveLength(MAX_POLLS + 2);
        expect(wrapper.text()).not.toContain("Still processing");
    });
});

describe("ConfirmationPage: failed booking", () => {
    it("says the payment was not completed and never says confirmed", async () => {
        const wrapper = await open(FAILED);
        expect(wrapper.text()).toContain("Payment not completed");
        expect(wrapper.text().toLowerCase()).not.toContain("confirmed");
        expect(wrapper.text()).not.toContain("YOU'RE IN");
        expect(links(wrapper)).toEqual(["/events/3", "/my-bookings"]);
        await advance(POLL_MS * 3);
        expect(bookingGets()).toHaveLength(1);
    });
});

describe("ConfirmationPage: other states", () => {
    it("shows a loading state first", async () => {
        const { pinia, router } = await createTestApp({ guard: true });
        router.push(`/bookings/${GA}/confirmation`);
        await router.isReady();
        const wrapper = mount(ConfirmationPage, { global: { plugins: [pinia, router] } });
        mounted.push(wrapper);
        expect(wrapper.text()).toContain("Loading your booking");
    });

    it("shows Booking not found with a My bookings link for an unknown reference", async () => {
        const wrapper = await open("HB-000000-0000");
        expect(wrapper.get("h1").text()).toBe("Booking not found");
        expect(links(wrapper)).toEqual(["/my-bookings"]);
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
        expect(links(wrapper)).toEqual(["/my-bookings"]);
        await wrapper.get("[role=alert] button").trigger("click");
        await flushPromises();
        expect(wrapper.text()).toContain("Booking confirmed");
    });
});

describe("ConfirmationPage: a refresh", () => {
    it("shows the same confirmed booking each time it is opened", async () => {
        const first = await open(GA);
        const text = first.get(".confirmation").text();
        first.unmount();
        const second = await open(GA);
        expect(second.get(".confirmation").text()).toBe(text);
    });

    it("shows what the server says on a remount: Processing, then Confirmed", async () => {
        const first = await open(PENDING);
        expect(first.text()).toContain("Processing");
        first.unmount();

        const second = await open(PENDING);
        expect(second.text()).toContain("Processing");
        second.unmount();

        vi.setSystemTime(new Date(START.getTime() + 7000));
        const third = await open(PENDING);
        expect(third.text()).toContain("Booking confirmed");
    });
});
