import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { createBooking, failNextRefund } from "../src/mocks/bookings.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import BookingDetailPage from "../src/pages/account/BookingDetailPage.vue";
import { POLL_MS } from "../src/mods/bookings/composables/useBookingPoll.js";
import { addFreeBookingEvent, bookFor, createTestApp, resetEnvironment } from "./helpers.js";

const HOUR = 3600000;
const MINUTE = 60000;
// The cancel button shows for a paid booking too (EBS-96: the server allows it and the refund
// follows). A free booking is made in beforeEach from a test-only free event (24 days out): the
// mock data has no free event.
const FREE_EVENT = addFreeBookingEvent();
const START = Date.parse(FREE_EVENT.startsAt);
const FREE_TIER = FREE_EVENT.tiers.find((t) => t.id === "ga").name;
const TODAY_START = Date.parse(mockEvents.find((e) => e.id === "1").startsAt);
const PAID_START = Date.parse(mockEvents.find((e) => e.id === "2").startsAt);

const PAID = "HHB-260418-0610"; // confirmed, event 2, 2 × General admission, paid
let FREE; // confirmed, free test event, 2 free tickets, can be cancelled
const TODAY = "HHB-260418-0731"; // confirmed, event 1, starts today
const PENDING = "HHB-260418-0915";
const FAILED_PAYMENT = "HHB-260418-0644";
const REFUNDED = "HHB-260418-0520";
const REFUND_FAILED = "HHB-260418-0611";
const REFUND_PENDING = "HHB-260418-0612";

const mounted = [];
const realGet = api.get.bind(api);
const total = 2 * mockEvents.find((e) => e.id === "2").tiers.find((t) => t.id === "ga").price; // PAID
const money = (n) => `₱${n.toLocaleString("en-US")}`;

const at = (ms) => vi.setSystemTime(new Date(ms));
const signIn = () =>
    api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });

async function open(ref) {
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(`/bookings/${ref}`);
    await router.isReady();
    const wrapper = mount(BookingDetailPage, {
        attachTo: document.body,
        global: { plugins: [pinia, router] },
    });
    mounted.push(wrapper);
    await flushPromises();
    return wrapper;
}

async function advance(ms) {
    vi.advanceTimersByTime(ms);
    await flushPromises();
}

const button = (wrapper) => wrapper.find("[data-test=cancel-booking]");
const dialog = (wrapper) => wrapper.find("[data-test=cancel-booking-dialog]");
const qr = (wrapper) => wrapper.find("[data-test=booking-qr]");

async function confirmCancel(wrapper) {
    await button(wrapper).trigger("click");
    await dialog(wrapper).get("[data-test=cancel-confirm]").trigger("click");
    await flushPromises();
}

beforeEach(async () => {
    resetEnvironment();
    // These seeds belong to other buyers; this file opens them as the first user.
    bookFor([PAID, REFUNDED, REFUND_FAILED, REFUND_PENDING]);
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    at(PAID_START - 3 * 24 * HOUR);
    await signIn();
    FREE = createBooking({
        hold: { event: { id: FREE_EVENT.id }, tier: { id: "ga" }, qty: 2 },
        userId: mockUsers[0].id,
        status: "confirmed",
    }).ref;
    vi.spyOn(api, "get");
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("BookingCancel: when the button shows", () => {
    it("shows it for a free confirmed booking that starts in more than 24 hours", async () => {
        const wrapper = await open(FREE);
        expect(button(wrapper).exists()).toBe(true);
        expect(wrapper.get("[data-test=booking-manage]").text()).toContain("Need to cancel?");
        expect(wrapper.text()).toContain("You can cancel until");
        expect(wrapper.text()).toContain("Nothing was charged.");
    });

    it('shows it for a paid booking too, with the cutoff and no "nothing was charged"', async () => {
        const wrapper = await open(PAID);
        expect(button(wrapper).exists()).toBe(true);
        const manage = wrapper.get("[data-test=booking-manage]");
        expect(manage.text()).toContain("You can cancel until");
        expect(manage.text()).not.toContain("Nothing was charged");
        expect(manage.text()).not.toContain("Paid tickets can't be cancelled");
        expect(manage.find("[data-test=contact-organiser]").exists()).toBe(false);
    });

    it("points a paid booking to the organiser once the cutoff has passed", async () => {
        at(TODAY_START - 2 * HOUR);
        const wrapper = await open(TODAY);
        const text = wrapper.get("[data-test=contact-organiser-text]").text();
        expect(text).toContain("It is too late to cancel in the app.");
        expect(text).toContain("about refunds or changes");
        expect(wrapper.get("[data-test=contact-organiser]").text()).toBe("Contact organiser");
    });

    it("is not red: the cancel button is an outline button", async () => {
        const wrapper = await open(FREE);
        expect(button(wrapper).classes()).toContain("btn-outline");
        expect(button(wrapper).classes()).not.toContain("btn-primary");
    });

    it("has no cancel button inside 24 hours, and at exactly 24 hours", async () => {
        at(TODAY_START - 2 * HOUR);
        const wrapper = await open(TODAY);
        expect(button(wrapper).exists()).toBe(false);
        expect(wrapper.get("[data-test=contact-organiser]").exists()).toBe(true);
        expect(wrapper.text()).not.toContain("Cancel is not available");

        const second = await open(FREE);
        expect(button(second).exists()).toBe(true);
        at(START - 24 * HOUR);
        const exact = await open(FREE);
        expect(button(exact).exists()).toBe(false);
        expect(exact.text()).toContain("too late to cancel in the app");
        expect(exact.text()).toContain("Message the organiser");
    });

    it("shows nothing to cancel for a pending booking or one that was not paid", async () => {
        for (const ref of [PENDING, FAILED_PAYMENT]) {
            const wrapper = await open(ref);
            expect(button(wrapper).exists()).toBe(false);
            expect(wrapper.find("[data-test=booking-manage]").exists()).toBe(false);
            expect(wrapper.text()).not.toContain("Cancel is not available");
        }
    });

    it("uses server time: a browser clock that is behind does not show the button", async () => {
        at(START - 25 * HOUR); // the browser thinks there is an hour left...
        api.get.mockImplementation(async (url, ...rest) => {
            const response = await realGet(url, ...rest);
            if (url.startsWith("/bookings/")) {
                // ...but the server clock says 23 hours.
                response.data.booking.serverNow = new Date(START - 23 * HOUR).toISOString();
            }
            return response;
        });
        const wrapper = await open(FREE);
        expect(button(wrapper).exists()).toBe(false);
        expect(wrapper.text()).toContain("too late to cancel in the app");
    });

    it("takes the button away at the cutoff while the page stays open", async () => {
        at(START - 24 * HOUR - 30000);
        const wrapper = await open(FREE);
        expect(button(wrapper).exists()).toBe(true);
        await advance(MINUTE);
        expect(button(wrapper).exists()).toBe(false);
        expect(wrapper.text()).toContain("too late to cancel in the app");
    });
});

describe("BookingCancel: the dialog", () => {
    it("asks first and says nothing was charged, with no quantity control", async () => {
        const wrapper = await open(FREE);
        expect(dialog(wrapper).exists()).toBe(false);
        await button(wrapper).trigger("click");
        const box = dialog(wrapper);
        expect(box.text()).toContain("Cancel the whole booking?");
        expect(box.text()).toContain(`2 × ${FREE_TIER}. Nothing was charged.`);
        expect(box.text()).toContain("You cannot undo this.");
        expect(box.find("input, select, textarea").exists()).toBe(false);
        expect(box.findAll("button").map((b) => b.text())).toEqual([
            "Keep booking",
            "Cancel booking",
        ]);
    });

    it("closes on Keep booking without calling the API", async () => {
        const post = vi.spyOn(api, "post");
        const wrapper = await open(FREE);
        await button(wrapper).trigger("click");
        await dialog(wrapper).get("[data-test=cancel-keep]").trigger("click");
        expect(dialog(wrapper).exists()).toBe(false);
        expect(post).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain("Confirmed");
    });

    it("moves focus into the dialog, closes on Esc and gives focus back", async () => {
        const wrapper = await open(FREE);
        await button(wrapper).trigger("click");
        expect(document.activeElement.id).toBe("cancel-booking-title");
        await dialog(wrapper).trigger("keydown", { key: "Escape" });
        expect(dialog(wrapper).exists()).toBe(false);
        expect(document.activeElement).toBe(button(wrapper).element);
    });

    it("keeps Tab inside the dialog", async () => {
        const wrapper = await open(FREE);
        await button(wrapper).trigger("click");
        const [keep, cancel] = dialog(wrapper)
            .findAll("button")
            .map((b) => b.element);
        cancel.focus();
        await dialog(wrapper).trigger("keydown", { key: "Tab" });
        expect(document.activeElement).toBe(keep);
        await dialog(wrapper).trigger("keydown", { key: "Tab", shiftKey: true });
        expect(document.activeElement).toBe(cancel);
    });
});

describe("BookingCancel: after cancelling", () => {
    it("shows Cancelled at once for a free booking, and sends no body", async () => {
        const post = vi.spyOn(api, "post");
        const wrapper = await open(FREE);
        await confirmCancel(wrapper);

        // Whole booking: no body is sent.
        expect(post).toHaveBeenCalledTimes(1);
        expect(post.mock.calls[0][0]).toBe(`/bookings/${FREE}/cancel`);
        expect(post.mock.calls[0][1]).toBeUndefined();

        expect(dialog(wrapper).exists()).toBe(false);
        expect(button(wrapper).exists()).toBe(false);
        expect(document.activeElement).toBe(
            wrapper.get("[data-test=booking-cancelled-band]").element,
        );
        expect(wrapper.get("[data-test=booking-cancelled-band]").text()).toContain(
            "Booking cancelled",
        );
        expect(wrapper.text()).toContain("This booking was cancelled.");
        expect(wrapper.text()).not.toContain("Confirmed");
        expect(wrapper.get("[data-test=booking-cancelled-at]").text()).toMatch(/PHT$/);
        expect(qr(wrapper).exists()).toBe(false);
    });

    it("shows Refund pending for a paid booking cancelled earlier, then Refunded without a reload", async () => {
        // A paid booking is not cancelled in the app: the organiser cancels, or the API does.
        await api.post(`/bookings/${PAID}/cancel`);
        const wrapper = await open(PAID);
        expect(wrapper.get("[data-test=booking-refund]").text()).toContain(money(total));
        expect(wrapper.get("[data-test=booking-refund]").text()).toContain("Refund pending");
        expect(wrapper.get("[data-test=booking-cancelled-band]").text()).toContain(
            "is being processed",
        );
        expect(wrapper.text()).not.toContain("Confirmed");
        expect(qr(wrapper).exists()).toBe(false);

        await advance(POLL_MS); // 3 s: still pending
        expect(wrapper.get("[data-test=booking-refund]").text()).toContain("Refund pending");
        await advance(POLL_MS); // 6 s: the mock refund settles after 5 s
        expect(wrapper.get("[data-test=booking-refund]").text()).toContain("Refunded");
        expect(wrapper.get("[data-test=booking-cancelled-band]").text()).toContain("was refunded");
        expect(wrapper.text()).not.toContain("Refund pending");
    });

    it("cancels a paid booking in the app: the dialog names the refund, Refund pending, then Refunded after a read says so", async () => {
        const post = vi.spyOn(api, "post");
        const wrapper = await open(PAID);
        await button(wrapper).trigger("click");
        expect(dialog(wrapper).text()).toContain(`Refund: ${money(total)}.`);
        expect(dialog(wrapper).text()).not.toContain("Nothing was charged");
        await dialog(wrapper).get("[data-test=cancel-confirm]").trigger("click");
        await flushPromises();

        expect(post).toHaveBeenCalledTimes(1);
        expect(post.mock.calls[0][0]).toBe(`/bookings/${PAID}/cancel`);
        expect(dialog(wrapper).exists()).toBe(false);
        expect(button(wrapper).exists()).toBe(false);
        // The cancel answer is "pending": cancelled is not refunded.
        expect(wrapper.get("[data-test=booking-refund]").text()).toContain(money(total));
        expect(wrapper.get("[data-test=booking-refund]").text()).toContain("Refund pending");
        expect(wrapper.get("[data-test=booking-cancelled-band]").text()).toContain(
            "is being processed",
        );
        expect(wrapper.text()).not.toContain("Refunded");

        await advance(POLL_MS);
        expect(wrapper.text()).not.toContain("Refunded");
        await advance(POLL_MS); // the mock provider settles after 5 s, on a read
        expect(wrapper.get("[data-test=booking-refund]").text()).toContain("Refunded");
        expect(wrapper.get("[data-test=booking-cancelled-band]").text()).toContain(
            `${money(total)} was refunded to your`,
        );
        expect(wrapper.text()).not.toContain("Refund pending");
        expect(wrapper.text().toLowerCase()).not.toContain("retry");
    });

    it("shows no refund line for a booking that was not paid", async () => {
        // The free test event starts in 24 days, so it can be cancelled.
        const free = createBooking({
            hold: { event: { id: FREE_EVENT.id }, tier: { id: "ga" }, qty: 3 },
            userId: mockUsers[0].id,
            status: "confirmed",
        });
        const wrapper = await open(free.ref);
        await confirmCancel(wrapper);

        expect(wrapper.get("[data-test=booking-cancelled-band]").text()).toBe("Booking cancelled");
        expect(wrapper.find("[data-test=booking-refund]").exists()).toBe(false);
        expect(wrapper.find("[data-test=refund-status]").exists()).toBe(false);
        // The only ₱0 left are the ticket line and the "Paid" row of the order.
        const withoutOrder = () => wrapper.text().replace("₱0 each₱0", "").replace("Paid₱0", "");
        expect(withoutOrder()).not.toContain("₱0");
        expect(wrapper.text()).not.toContain("Refund");

        // Still no refund once the page has polled for a while.
        await advance(2 * POLL_MS);
        expect(wrapper.find("[data-test=refund-status]").exists()).toBe(false);
        expect(withoutOrder()).not.toContain("₱0");
    });

    it("offers Book again only while the event is still to come, and See other events", async () => {
        const wrapper = await open(FREE);
        await confirmCancel(wrapper);
        const manage = wrapper.get("[data-test=booking-manage]");
        expect(manage.text()).toContain("What happened /");
        const again = manage.findAll("a").find((a) => a.text() === "Book again");
        expect(again.attributes("href")).toBe(`/events/${FREE_EVENT.id}`);
        expect(again.classes()).toContain("btn-primary");
        expect(manage.findAll("a").some((a) => a.text().startsWith("See other events"))).toBe(true);

        // An event in the past is not offered again.
        at(START + HOUR);
        const past = await open(REFUNDED);
        const link = past.get("[data-test=booking-manage]");
        expect(link.text()).not.toContain("Book again");
    });

    it("shows Refund failed and Cancelled, never Confirmed, when the refund fails", async () => {
        failNextRefund(PAID);
        await api.post(`/bookings/${PAID}/cancel`);
        const wrapper = await open(PAID);
        await advance(POLL_MS);
        await advance(POLL_MS);
        expect(wrapper.text()).toContain("Refund failed");
        expect(wrapper.get("[data-test=booking-cancelled-band]").text()).toContain(
            "did not go through",
        );
        expect(wrapper.text()).not.toContain("Confirmed");
        expect(wrapper.text()).toContain("Cancelled");
        expect(qr(wrapper).exists()).toBe(false);
        expect(button(wrapper).exists()).toBe(false);
    });

    it("shows the seeded failed refund as Cancelled, with no QR and no cancel button", async () => {
        const wrapper = await open(REFUND_FAILED);
        expect(wrapper.text()).toContain("Refund failed");
        expect(wrapper.text()).toContain("This booking was cancelled.");
        expect(wrapper.text()).not.toContain("Confirmed");
        expect(qr(wrapper).exists()).toBe(false);
        expect(button(wrapper).exists()).toBe(false);
    });

    it("shows the seeded refunded and pending refunds", async () => {
        const done = await open(REFUNDED);
        expect(done.get("[data-test=booking-refund]").text()).toContain("Refunded");
        const waiting = await open(REFUND_PENDING);
        expect(waiting.get("[data-test=booking-refund]").text()).toContain("Refund pending");
        await advance(POLL_MS);
        await advance(POLL_MS);
        expect(waiting.get("[data-test=booking-refund]").text()).toContain("Refunded");
    });
});

describe("BookingCancel: when it goes wrong", () => {
    it("shows the closed message when the server says it is too late", async () => {
        const wrapper = await open(FREE);
        await button(wrapper).trigger("click");
        at(START - 23 * HOUR); // the cutoff passes while the dialog is open
        await dialog(wrapper).get("[data-test=cancel-confirm]").trigger("click");
        await flushPromises();
        expect(dialog(wrapper).exists()).toBe(false);
        expect(button(wrapper).exists()).toBe(false);
        expect(wrapper.get("[data-test=contact-organiser-text]").text()).toContain(
            "too late to cancel in the app",
        );
        expect(wrapper.text()).toContain("Confirmed");
    });

    it("shows an error in the dialog and leaves the booking as it was", async () => {
        vi.spyOn(api, "post").mockRejectedValue({ response: { status: 500 } });
        const wrapper = await open(FREE);
        await confirmCancel(wrapper);
        expect(dialog(wrapper).get("[role=alert]").text()).toContain(
            "We could not cancel the booking",
        );
        expect(wrapper.text()).toContain("Confirmed");
        expect(wrapper.find("[data-test=booking-cancelled-band]").exists()).toBe(false);
        // The buttons work again, so it can be tried once more.
        expect(dialog(wrapper).get("[data-test=cancel-confirm]").attributes("disabled")).toBe(
            undefined,
        );
    });
});
