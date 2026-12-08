import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { createBooking } from "../src/mocks/bookings.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ConfirmationPage from "../src/pages/account/ConfirmationPage.vue";
import { POLL_MS, MAX_POLLS } from "../src/mods/bookings/composables/useBookingPoll.js";
import { bookFor, createTestApp, resetEnvironment } from "./helpers.js";

const START = new Date("2026-12-01T10:00:00.000Z");
const mounted = [];
const realGet = api.get.bind(api);

const GA = "HHB-260418-0731";
const VIP = "HHB-260418-0802";
const PENDING = "HHB-260418-0915";
const FAILED = "HHB-260418-0644";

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
const statValue = (wrapper, label) => {
    const block = wrapper
        .findAll(".stat-block")
        .find((b) => b.get(".label").text().toLowerCase() === label.toLowerCase());
    return block.get(".stat-value").text();
};

beforeEach(async () => {
    resetEnvironment();
    bookFor(VIP); // seeded for another buyer; these tests open it as the first user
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
    it("shows the green status label, then the hollow title, then the order", async () => {
        const wrapper = await open(GA);
        const status = wrapper.get(".booking-status");
        expect(status.text()).toBe("Booking confirmed");
        expect(status.classes()).toContain("booking-status--confirmed");
        const title = wrapper.get("h1");
        expect(title.text()).toBe("YOU'RE IN");
        expect(title.classes()).toEqual(expect.arrayContaining(["display", "hollow"]));
        expect(wrapper.get(".confirmation-order").text()).toBe(`Order ${GA}`);
        const html = wrapper.html();
        expect(html.indexOf("booking-status")).toBeLessThan(html.indexOf("<h1"));
        expect(html.indexOf("<h1")).toBeLessThan(html.indexOf("confirmation-order"));
    });

    it("shows the four stat values under their labels", async () => {
        const wrapper = await open(GA);
        const labels = wrapper.findAll(".stat-block > .label").map((l) => l.text());
        expect(labels).toEqual(["Event", "Date", "Gates", "Tickets"]);
        expect(statValue(wrapper, "Event")).toBe("SB19 · WAKAS AT SIMULA");
        expect(statValue(wrapper, "Date")).toMatch(
            /^(MON|TUE|WED|THU|FRI|SAT|SUN)\. [A-Z]{3}\. \d+$/,
        );
        expect(statValue(wrapper, "Gates")).toBe("15:00 PHT");
        expect(statValue(wrapper, "Tickets")).toMatch(
            /^GA1 × General admission₱[\d,]+ each₱[\d,]+$/,
        );
    });

    it("keeps the event date as a <time> with an ISO value", async () => {
        const wrapper = await open(GA);
        const facts = wrapper.get("[data-test=booking-facts]");
        expect(facts.get("time").attributes("datetime")).toMatch(/Z$/);
    });

    it("says the confirmation was emailed only when the server says it was sent", async () => {
        const wrapper = await open(GA);
        const line = wrapper.get("[data-test=confirmation-email]");
        expect(line.text()).toBe(`We have emailed your confirmation to ${mockUsers[0].email}`);
        expect(line.find("a").exists()).toBe(false);
    });

    it("says the email is on its way while it is queued, then that it was emailed, without a reload", async () => {
        const made = createBooking({
            hold: { event: { id: "1" }, tier: { id: "ga" }, qty: 1 },
            userId: mockUsers[0].id,
            status: "confirmed",
        });
        const wrapper = await open(made.ref);
        const line = () => wrapper.get("[data-test=confirmation-email]").text();
        expect(line()).toBe("Your confirmation email is on its way.");
        expect(wrapper.text()).not.toContain("We have emailed");

        await advance(POLL_MS); // the mock provider accepts the email after 2 s
        expect(line()).toBe(`We have emailed your confirmation to ${mockUsers[0].email}`);
        const reads = bookingGets().length;
        for (let i = 0; i < 3; i += 1) await advance(POLL_MS); // nothing left to wait for: no more reads
        expect(bookingGets()).toHaveLength(reads);
    });

    it("says a failed email honestly, and the booking is still confirmed", async () => {
        const wrapper = await open("HHB-251120-0210");
        expect(wrapper.get("h1").text()).toBe("YOU'RE IN");
        expect(wrapper.get("[data-test=confirmation-email]").text()).toBe(
            "We could not send your confirmation email. Your booking is confirmed.",
        );
        expect(wrapper.text()).not.toContain("We have emailed");
    });

    it("has one red VIEW MY TICKETS button to the booking detail", async () => {
        const wrapper = await open(GA);
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
        const button = wrapper.get(".btn-primary");
        expect(button.text()).toBe("View my tickets");
        expect(button.attributes("href")).toBe(`/bookings/${GA}`);
    });

    it("has the three links in order", async () => {
        const wrapper = await open(GA);
        const labels = wrapper.get("[data-test=confirmation-links]").findAll(".text-link");
        expect(labels.map((l) => l.text())).toEqual([
            "Add to calendar",
            "Download PDF",
            "Getting there",
        ]);
    });

    it("shows the two receipt lines", async () => {
        const wrapper = await open(GA);
        expect(wrapper.get("[data-test=booking-amount]").text()).toMatch(
            /^₱2,500 paid by GCash · Ref\s+7731 0418$/i,
        );
        expect(wrapper.get("[data-test=booking-descriptor]").text()).toMatch(
            /^Appears on your statement as LN\*SB19 WAKAS$/i,
        );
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
        expect(statValue(wrapper, "Tickets")).toBe("VIP2 × VIP standing₱12,500 each₱25,000");
        expect(wrapper.text()).toContain("₱25,000 paid by GCash");
    });

    it("has no VIP block for general admission", async () => {
        const wrapper = await open(GA);
        expect(wrapper.find("[data-test=vip-inclusions]").exists()).toBe(false);
    });

    it("has DOWNLOAD PDF disabled: there is no PDF ticket to download", async () => {
        const wrapper = await open(GA);
        const pdf = wrapper.findAll(".text-link").find((l) => l.text() === "Download PDF");
        expect(pdf.element.tagName).toBe("BUTTON");
        expect(pdf.attributes("disabled")).toBeDefined();
        expect(pdf.attributes("aria-disabled")).toBe("true");
    });

    it("has nothing to sell", async () => {
        const wrapper = await open(GA);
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
        expect(wrapper.find("[data-test=confirmation-links]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("View my tickets");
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
        // Confirmed after 6 s, its email accepted 2 s later: nothing is left to wait for.
        for (let i = 0; i < 6; i += 1) await advance(POLL_MS);
        const count = bookingGets().length;
        for (let i = 0; i < 5; i += 1) await advance(POLL_MS);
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
        expect(wrapper.find("[data-test=confirmation-links]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("View my tickets");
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
        const wrapper = await open("HHB-000000-0000");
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

describe("ConfirmationPage: long text at 390 (EBS-41)", () => {
    // jsdom has no layout, so this reads the styles: nothing may force one line, and the
    // lines that use the wider Figma width must still be allowed to break.
    const source = (file) => readFileSync(join(import.meta.dirname, "../src", file), "utf8");

    it("never forces a single line on the stat values, email line or receipt lines", () => {
        for (const file of [
            "pages/account/ConfirmationPage.vue",
            "mods/bookings/components/BookingFacts.vue",
        ]) {
            expect(source(file)).not.toMatch(/white-space:\s*nowrap/);
        }
    });

    it("lets long values break", () => {
        expect(source("mods/bookings/components/BookingFacts.vue")).toMatch(
            /\.stat-value\)\s*\{\s*overflow-wrap: anywhere/,
        );
        expect(source("pages/account/ConfirmationPage.vue")).toMatch(
            /\.confirmation-receipt \{[^}]*overflow-wrap: anywhere/,
        );
    });
});
