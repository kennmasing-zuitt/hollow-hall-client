import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import BookingDetailPage from "../src/pages/account/BookingDetailPage.vue";
import { POLL_MS } from "../src/mods/bookings/composables/useBookingPoll.js";
import { bookFor, createTestApp, resetEnvironment } from "./helpers.js";

vi.mock("../src/lib/download.js", () => ({ downloadText: vi.fn() }));
const notifyOpen = vi.hoisted(() => vi.fn());
vi.mock("../src/lib/notify.js", () => ({ notify: () => ({ open: notifyOpen }) }));

const START = new Date("2026-12-01T10:00:00.000Z");
const mounted = [];
const realGet = api.get.bind(api);

const GA = "HHB-260418-0731";
const VIP = "HHB-260418-0802";
const PENDING = "HHB-260418-0915";
const FAILED = "HHB-260418-0644";
const CANCELLED = "HHB-260418-0520";
const PAST = "HHB-251120-0210";
const ADMINS = "HHB-260418-0999";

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
    bookFor([VIP, CANCELLED]); // seeded for other buyers; these tests open them as the first user
    notifyOpen.mockClear();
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
    it("shows the card: Admit one, Confirmed, the title, the date line, the venue and the caption", async () => {
        const wrapper = await open(GA);
        const card = wrapper.get("[data-test=booking-ticket]");
        expect(card.text()).toContain("Admit one");
        expect(card.get(".booking-status").text()).toBe("Confirmed");
        expect(wrapper.get("h1").text()).toBe("SB19 · WAKAS AT SIMULA");
        expect(card.text()).toMatch(
            /(MON|TUE|WED|THU|FRI|SAT|SUN), [A-Z]{3} \d+ · Gates 15:00 PHT/,
        );
        expect(card.text()).toContain("SMDC Festival Grounds");
        expect(card.text()).toContain("Show at the gate · " + GA);
    });

    it("shows the order rows ORDER, TICKETS, PAID, NAME and no STATUS row", async () => {
        const wrapper = await open(GA);
        const rows = wrapper.findAll(".booking-order-row").map((row) => row.text());
        expect(rows).toEqual([
            `Order${GA}`,
            "TicketsGA1 × General admission₱2,500 each₱2,500",
            "Paid₱2,500 · GCash · Apr 1",
            "NameKenneth Masing",
        ]);
        expect(wrapper.get("[data-test=booking-order]").text()).not.toMatch(/status/i);
    });

    it("has a back link with a long arrow to My bookings", async () => {
        const wrapper = await open(GA);
        const back = wrapper.get(".booking-detail-back");
        expect(back.text()).toBe("My bookings");
        expect(back.attributes("href")).toBe("/my-bookings");
        expect(back.classes()).toContain("text-link--back");
    });

    it("has the red Download ticket (PDF) button, disabled: there is no PDF ticket yet", async () => {
        const wrapper = await open(GA);
        const button = wrapper.get("[data-test=download-ticket]");
        expect(button.text()).toBe("Download ticket (PDF)");
        expect(button.classes()).toContain("btn-primary");
        expect(button.attributes("disabled")).toBeDefined();
        await button.trigger("click");
        expect(notifyOpen).not.toHaveBeenCalled();
    });

    it("has the three links under the button", async () => {
        const wrapper = await open(GA);
        const links = wrapper.get("[data-test=booking-actions]").findAll(".text-link");
        expect(links.map((l) => l.text())).toEqual([
            "Add to calendar",
            "Getting there",
            "Change name",
        ]);
    });

    it("tells a paid booking to message the organiser, with a Contact organiser button", async () => {
        const wrapper = await open(GA);
        const manage = wrapper.get("[data-test=booking-manage]");
        expect(manage.text()).toContain("Need to cancel? /");
        expect(manage.get("[data-test=contact-organiser-text]").text()).toBe(
            "Paid tickets can't be cancelled in the app. Message the organiser, Live Nation PH, about refunds or changes. They usually reply within 2 working days.",
        );
        const contact = manage.get("[data-test=contact-organiser]");
        expect(contact.text()).toBe("Contact organiser");
        expect(contact.classes()).toContain("btn-outline");
        expect(contact.attributes("href")).toMatch(/^mailto:/);
        expect(manage.find("[data-test=cancel-booking]").exists()).toBe(false);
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

    it("draws the qrCode the server sent, and nothing else: no personal or payment data", async () => {
        const wrapper = await open(GA);
        const payload = qr(wrapper).attributes("data-payload");
        expect(payload).toMatch(/^HHB1:HHB-\d{6}-\d{4,}\.[2-9A-HJKMNP-TV-Z]{6}$/);
        expect(payload.startsWith(`HHB1:${GA}.`)).toBe(true);
        const { data } = await api.get(`/bookings/${GA}`);
        expect(payload).toBe(data.booking.qrCode);
        const user = mockUsers[0];
        for (const secret of [user.email, user.name, user.id, "7731 0418"]) {
            expect(payload).not.toContain(secret);
        }
    });

    it("keeps the organiser help inside 24 hours, with no cancel button", async () => {
        const today = mockEvents.find((e) => e.id === "1");
        vi.setSystemTime(Date.parse(today.startsAt) - 2 * 3600000);
        const wrapper = await open(GA);
        const text = wrapper.get("[data-test=booking-manage]").text();
        expect(text).toContain("Message the organiser");
        expect(text).not.toContain("Cancel is not available");
        expect(wrapper.find("[data-test=cancel-booking]").exists()).toBe(false);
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
        expect(wrapper.text()).toContain("₱25,000");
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
        expect(wrapper.text()).not.toContain("Confirmed");
        expect(wrapper.find("[data-test=booking-actions]").exists()).toBe(false);

        await advance(POLL_MS);
        expect(qr(wrapper).exists()).toBe(false);
        await advance(POLL_MS + 1000); // the mock confirms 6 s after the first read
        expect(wrapper.text()).toContain("Confirmed");
        expect(wrapper.find("[data-test=booking-actions]").exists()).toBe(true);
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
        expect(wrapper.text()).toContain("Not completed");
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
        const wrapper = await open("HHB-000000-0000");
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
        expect(wrapper.text()).toContain("Confirmed");
        expect(qr(wrapper).exists()).toBe(true);
    });
});
