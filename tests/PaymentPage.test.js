import { flushPromises, mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { setMockPaymentProvider } from "../src/mocks/payments.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import PaymentPage from "../src/pages/PaymentPage.vue";
import { createHold } from "../src/services/checkout.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

const START = new Date("2026-12-01T10:00:00.000Z");
const CARD = "4242424242424242";
const mounted = [];
const originalPost = api.post;
const originalGet = api.get;

const makeHold = (tierId = "ga", qty = 1) => createHold({ eventId: "1", tierId, qty });
const payButton = (wrapper) => wrapper.get("button.btn-primary");
const radios = (wrapper) => wrapper.findAll("input[type=radio]");
const payPosts = () => api.post.mock.calls.filter(([url]) => url.endsWith("/payments"));

// The page at a path, with the sign-in guard. Attached to the document so focus works.
async function open(path) {
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(path);
    await router.isReady();
    const wrapper = mount(PaymentPage, {
        global: { plugins: [pinia, router] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    await flushPromises();
    return { wrapper, router };
}

async function openHold(hold) {
    return open(`/events/1/checkout/payment?hold=${hold.id}`);
}

async function advance(ms) {
    vi.advanceTimersByTime(ms);
    await flushPromises();
    await flushPromises();
}

async function fillCard(wrapper, number = CARD) {
    await wrapper.get("#card-number").setValue(number);
    await wrapper.get("#card-expiry").setValue("0829");
    await wrapper.get("#card-cvc").setValue("123");
    await wrapper.get("#card-name").setValue("Kenneth Masing");
}

beforeEach(async () => {
    resetEnvironment();
    vi.useFakeTimers({
        toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
    });
    vi.setSystemTime(START);
    await api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    api.post = originalPost;
    api.get = originalGet;
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("PaymentPage ready state", () => {
    it("shows the event strip in PHT, the steps, the countdown and the summary", async () => {
        const hold = await makeHold();
        const { wrapper } = await openHold(hold);
        expect(wrapper.text()).toContain("WAKAS AT SIMULA");
        expect(wrapper.text()).toContain("PHT");
        expect(wrapper.text()).toContain("SMDC Festival Grounds");
        expect(wrapper.text()).toContain("02 Payment");
        expect(wrapper.get("[data-test=hold-time]").text()).toBe("20:00");
        expect(wrapper.text()).toContain("Order summary");
        expect(wrapper.text()).toContain("All-in price. Fees included.");
        expect(wrapper.text()).toContain("Secure checkout · PH payment provider");
        expect(wrapper.text()).toContain(mockUsers[0].email);
    });

    it("offers GCash, Maya and card, with GCash picked first", async () => {
        const { wrapper } = await openHold(await makeHold());
        const labels = wrapper.findAll(".pay-name").map((n) => n.text());
        expect(labels).toEqual(["GCash", "Maya", "Credit or debit card"]);
        expect(radios(wrapper)).toHaveLength(3);
        expect(radios(wrapper)[0].element.checked).toBe(true);
        expect(payButton(wrapper).text()).toBe("Pay ₱2,500 with GCash");
        expect(wrapper.find("[data-test=card-fields]").exists()).toBe(false);
    });

    it("offers card only with the Stripe fallback", async () => {
        setMockPaymentProvider("stripe");
        const { wrapper } = await openHold(await makeHold());
        expect(radios(wrapper)).toHaveLength(1);
        expect(radios(wrapper)[0].element.value).toBe("card");
        expect(radios(wrapper)[0].element.checked).toBe(true);
        expect(wrapper.text()).not.toContain("GCash");
        expect(wrapper.text()).not.toContain("Maya");
        expect(wrapper.find("[data-test=card-fields]").exists()).toBe(true);
        expect(payButton(wrapper).text()).toBe("Pay ₱2,500 by card");
    });

    it("changes the button text and opens the card fields when card is picked", async () => {
        const { wrapper } = await openHold(await makeHold());
        await radios(wrapper)[2].setValue(true);
        expect(payButton(wrapper).text()).toBe("Pay ₱2,500 by card");
        expect(wrapper.find("[data-test=card-fields]").exists()).toBe(true);
        await radios(wrapper)[1].setValue(true);
        expect(payButton(wrapper).text()).toBe("Pay ₱2,500 with Maya");
        expect(wrapper.find("[data-test=card-fields]").exists()).toBe(false);
    });

    it("labels the page as a test payment", async () => {
        const { wrapper } = await openHold(await makeHold());
        expect(wrapper.findAll("[data-test=test-mode]")).toHaveLength(2);
        expect(wrapper.text()).toContain("Test mode");
    });

    it("never shows Confirmed", async () => {
        const { wrapper } = await openHold(await makeHold());
        expect(wrapper.text()).not.toMatch(/confirmed|you're in/i);
    });
});

describe("PaymentPage other states", () => {
    it("shows loading first", async () => {
        const hold = await makeHold();
        const { pinia, router } = await createTestApp({ guard: true });
        router.push(`/events/1/checkout/payment?hold=${hold.id}`);
        await router.isReady();
        const wrapper = mount(PaymentPage, { global: { plugins: [pinia, router] } });
        mounted.push(wrapper);
        expect(wrapper.text()).toContain("Loading your order");
        await flushPromises();
        expect(wrapper.text()).not.toContain("Loading your order");
    });

    it("says the tickets are not available for an unknown hold", async () => {
        const { wrapper } = await open("/events/1/checkout/payment?hold=hold_nope");
        expect(wrapper.text()).toContain("Tickets not available");
        expect(wrapper.text()).toContain("We could not find those tickets.");
    });

    it("says the tickets are not available without a hold in the address", async () => {
        const { wrapper } = await open("/events/1/checkout/payment");
        expect(wrapper.text()).toContain("Tickets not available");
    });

    it("says the tickets are not available for a released hold", async () => {
        const hold = await makeHold();
        await api.delete(`/holds/${hold.id}`);
        const { wrapper } = await openHold(hold);
        expect(wrapper.text()).toContain("These tickets were given back.");
        expect(wrapper.find("button.btn-primary").exists()).toBe(false);
    });

    it("sends an empty hold back to Checkout instead of showing Pay", async () => {
        const hold = await makeHold();
        await api.put(`/holds/${hold.id}`, { lines: [] });
        const { wrapper, router } = await openHold(hold);
        expect(router.currentRoute.value.name).toBe("Checkout");
        expect(router.currentRoute.value.query.hold).toBe(hold.id);
        expect(wrapper.find("button.btn-primary").exists()).toBe(false);
    });

    it("shows an error with Try again, then loads", async () => {
        const hold = await makeHold();
        const spy = vi
            .spyOn(api, "get")
            .mockImplementation((url, ...rest) =>
                url.endsWith("/payment-options")
                    ? Promise.reject(new Error("Network Error"))
                    : originalGet.call(api, url, ...rest),
            );
        const { wrapper } = await openHold(hold);
        expect(wrapper.get("[role=alert]").text()).toContain("Payment did not load");
        spy.mockRestore();
        await wrapper.get("[role=alert] button").trigger("click");
        await flushPromises();
        expect(payButton(wrapper).text()).toBe("Pay ₱2,500 with GCash");
    });

    it("shows Time's up and a disabled pay button for a hold that has ended", async () => {
        const hold = await makeHold();
        vi.setSystemTime(new Date(Date.parse(hold.expiresAt) + 1000));
        const { wrapper } = await openHold(hold);
        expect(wrapper.get("[role=dialog]").text()).toContain("Time's up");
        expect(payButton(wrapper).element.disabled).toBe(true);
        expect(wrapper.get("[inert]").exists()).toBe(true);
    });
});

describe("PaymentPage paying", () => {
    it("shows Processing payment, then goes to the confirmation page with the new ref", async () => {
        const { wrapper, router } = await openHold(await makeHold());
        await payButton(wrapper).trigger("click");
        await flushPromises();

        const status = wrapper.get("[role=status]");
        expect(status.text()).toContain("Processing payment");
        expect(status.text()).toContain("Finish paying in the GCash app");
        expect(status.text()).toMatch(/Order HP-\w+ · ₱2,500/);
        expect(wrapper.text()).toContain("Test mode");
        expect(wrapper.text()).toContain("Test payment");
        expect(wrapper.find("button.btn-primary").exists()).toBe(false);

        await advance(2000);
        const route = router.currentRoute.value;
        expect(route.name).toBe("BookingConfirmation");
        expect(route.params.ref).toMatch(/^HB-/);
        expect(wrapper.text()).not.toMatch(/confirmed|you're in/i);
    });

    it("asks the server every 2 seconds until it is done", async () => {
        const { wrapper, router } = await openHold(await makeHold());
        await payButton(wrapper).trigger("click");
        await flushPromises();
        const spy = vi.spyOn(api, "get");
        await advance(1000);
        expect(spy).not.toHaveBeenCalled();
        await advance(1000);
        expect(spy.mock.calls[0][0]).toMatch(/^\/payments\//);
        expect(router.currentRoute.value.name).toBe("BookingConfirmation");
    });

    it("sends the method, a token and the news choice, and never the card", async () => {
        const logs = ["log", "info", "warn", "error"].map((name) =>
            vi.spyOn(console, name).mockImplementation(() => {}),
        );
        vi.spyOn(api, "post");
        const { wrapper, router } = await openHold(await makeHold());
        await radios(wrapper)[2].setValue(true);
        await fillCard(wrapper);
        await wrapper.get("input[type=checkbox]").setValue(true);
        await payButton(wrapper).trigger("click");
        await flushPromises();

        const posts = payPosts();
        expect(posts).toHaveLength(1);
        const body = posts[0][1];
        expect(body).toMatchObject({ method: "card", newsOptIn: true });
        expect(body.token).toMatch(/^tok_test_/);
        const sent = JSON.stringify(body);
        for (const secret of [CARD, "0829", "08 / 29", "123", "Kenneth Masing"]) {
            expect(sent).not.toContain(secret);
        }

        await advance(2000);
        expect(router.currentRoute.value.name).toBe("BookingConfirmation");
        for (const store of [localStorage, sessionStorage]) {
            expect(JSON.stringify({ ...store })).not.toContain(CARD);
        }
        for (const spy of logs) {
            expect(JSON.stringify(spy.mock.calls)).not.toContain(CARD);
        }
    });

    it("keeps the card source files free of logging and web storage", () => {
        for (const file of [
            "src/pages/PaymentPage.vue",
            "src/components/payment/ProviderCardFields.vue",
            "src/payments/provider.js",
        ]) {
            const source = readFileSync(resolve(file), "utf8");
            expect(source, file).not.toContain("console.");
            expect(source, file).not.toContain("Storage");
        }
    });

    it("clears the card fields after the token is made", async () => {
        const { wrapper } = await openHold(await makeHold());
        await radios(wrapper)[2].setValue(true);
        await fillCard(wrapper);
        await payButton(wrapper).trigger("click");
        await flushPromises();
        // The form is gone while the payment runs; nothing holds the card number.
        expect(wrapper.html()).not.toContain(CARD);
        expect(wrapper.find("#card-number").exists()).toBe(false);
    });

    it("shows messages and sends nothing when the card fields are wrong", async () => {
        vi.spyOn(api, "post");
        const { wrapper } = await openHold(await makeHold());
        await radios(wrapper)[2].setValue(true);
        await payButton(wrapper).trigger("click");
        await flushPromises();
        expect(payPosts()).toHaveLength(0);
        expect(wrapper.text()).toContain("Enter the card number.");
        expect(wrapper.text()).toContain("Enter the name on the card.");
    });
});

describe("PaymentPage failures", () => {
    it("shows the reason for a declined card and lets the user try again", async () => {
        vi.spyOn(api, "post");
        const hold = await makeHold();
        const { wrapper, router } = await openHold(hold);
        await radios(wrapper)[2].setValue(true);
        await fillCard(wrapper, "4000000000000002");
        await payButton(wrapper).trigger("click");
        await flushPromises();
        await advance(2000);

        const banner = wrapper.get("[role=alert]");
        expect(banner.text()).toContain("card payment failed");
        expect(banner.text()).toContain("You weren't charged.");
        expect(banner.text()).toContain("Your tickets are still held for 19:58");
        expect(banner.text()).toContain(
            "Reason from Credit or debit card: Card declined by your bank",
        );
        expect(wrapper.text()).toContain("Test mode");
        expect(payButton(wrapper).text()).toBe("Try card again");
        expect(wrapper.get("[data-test=hold-time]").text()).toBe("19:58");

        await fillCard(wrapper);
        await payButton(wrapper).trigger("click");
        await flushPromises();
        await advance(2000);
        expect(payPosts()).toHaveLength(2);
        expect(router.currentRoute.value.name).toBe("BookingConfirmation");
    });

    it("shows Cancelled in app from the demo link and then pays on retry", async () => {
        vi.spyOn(api, "post");
        const { wrapper, router } = await openHold(await makeHold());
        const demo = wrapper.findAll("button").find((b) => b.text().startsWith("Demo:"));
        await demo.trigger("click");
        await flushPromises();
        expect(wrapper.text()).toContain("Processing payment");
        await advance(2000);

        const banner = wrapper.get("[role=alert]");
        expect(banner.text()).toContain("GCash payment failed");
        expect(banner.text()).toContain("Reason from GCash: Cancelled in app");
        expect(payButton(wrapper).text()).toBe("Try GCash again");

        // Another way to pay gets the normal button text.
        await radios(wrapper)[1].setValue(true);
        expect(payButton(wrapper).text()).toBe("Pay ₱2,500 with Maya");
        await radios(wrapper)[0].setValue(true);

        await payButton(wrapper).trigger("click");
        await flushPromises();
        await advance(2000);
        expect(payPosts()).toHaveLength(2);
        expect(router.currentRoute.value.name).toBe("BookingConfirmation");
    });
});

describe("PaymentPage when the hold ends", () => {
    it("opens Time's up, disables Pay and sends no payment", async () => {
        vi.spyOn(api, "post");
        const hold = await makeHold();
        const { wrapper } = await openHold(hold);
        await advance(20 * 60000 + 1000);

        expect(wrapper.get("[role=dialog]").text()).toContain("Time's up");
        expect(payButton(wrapper).element.disabled).toBe(true);
        await payButton(wrapper).trigger("click");
        await flushPromises();
        expect(payPosts()).toHaveLength(0);
    });

    it("opens Time's up when the server answers 410", async () => {
        const hold = await makeHold();
        const { wrapper } = await openHold(hold);
        await api.delete(`/holds/${hold.id}`);
        await payButton(wrapper).trigger("click");
        await flushPromises();
        expect(wrapper.get("[role=dialog]").text()).toContain("Time's up");
        expect(payButton(wrapper).element.disabled).toBe(true);
    });
});
