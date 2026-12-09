import { flushPromises, mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { setMockPaymentMethods, setMockPaymentProvider } from "../src/mocks/payments.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import PaymentPage from "../src/pages/account/PaymentPage.vue";
import { createHold } from "../src/mods/checkout/checkout.api.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

// Stripe.js is not loaded in a test: the module answers "configured" on demand, with no Stripe.
const stripe = vi.hoisted(() => ({ configured: false }));
vi.mock("../src/mods/payments/lib/stripe.js", () => ({
    stripeConfigured: () => stripe.configured,
    getStripe: () => Promise.resolve(null),
}));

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
    stripe.configured = false;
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
        expect(wrapper.text()).not.toContain("All-in price");
        expect(wrapper.text()).toContain("Secure checkout · Test payments");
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

    it("with Stripe, card is the only row that is on; GCash and Maya say Coming soon", async () => {
        setMockPaymentProvider("stripe");
        stripe.configured = true;
        const { wrapper } = await openHold(await makeHold());
        expect(radios(wrapper)).toHaveLength(3);
        expect(radios(wrapper).map((r) => r.element.disabled)).toEqual([true, true, false]);
        expect(radios(wrapper)[2].element.checked).toBe(true);
        expect(wrapper.findAll(".pay-hint").map((n) => n.text())).toEqual([
            "Coming soon",
            "Coming soon",
            "Visa · Mastercard · JCB",
        ]);
        expect(wrapper.find("[data-provider=stripe]").exists()).toBe(true);
        expect(payButton(wrapper).text()).toBe("Pay ₱2,500 by card");
    });

    it("with Stripe but no key in the build, every row says Coming soon and Pay is off", async () => {
        setMockPaymentProvider("stripe");
        stripe.configured = false;
        const { wrapper } = await openHold(await makeHold());
        expect(radios(wrapper).every((r) => r.element.disabled)).toBe(true);
        expect(wrapper.findAll(".pay-hint").map((n) => n.text())).toEqual([
            "Coming soon",
            "Coming soon",
            "Coming soon",
        ]);
        expect(payButton(wrapper).attributes("disabled")).toBeDefined();
    });

    it("shows a row the server does not list as Coming soon, and turns it on when listed", async () => {
        setMockPaymentMethods(["gcash", "card"]);
        const hold = await makeHold();
        const first = await openHold(hold);
        expect(radios(first.wrapper).map((r) => r.element.disabled)).toEqual([false, true, false]);
        expect(first.wrapper.findAll(".pay-hint")[1].text()).toBe("Coming soon");
        first.wrapper.unmount();
        setMockPaymentMethods(null);
        const again = await openHold(hold);
        expect(radios(again.wrapper).map((r) => r.element.disabled)).toEqual([false, false, false]);
        expect(again.wrapper.findAll(".pay-hint")[1].text()).toBe("Opens the Maya app");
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

    it("has no test-mode line (Figma has none); the Processing screen still says Test payment", async () => {
        const { wrapper } = await openHold(await makeHold());
        expect(wrapper.find("[data-test=test-mode]").exists()).toBe(false);
        expect(wrapper.text()).not.toMatch(/test mode|no real money/i);
    });

    it("never shows Confirmed", async () => {
        const { wrapper } = await openHold(await makeHold());
        expect(wrapper.text()).not.toMatch(/confirmed|you're in/i);
    });
});

// jsdom has no matchMedia: a stand-in whose "(max-width: ...)" queries match at a phone width.
function setNarrow(narrow) {
    window.matchMedia = (query) => ({
        matches: narrow && query.includes("max-width"),
        media: query,
        addEventListener() {},
        removeEventListener() {},
    });
}

describe("PaymentPage Figma layout", () => {
    afterEach(() => {
        delete window.matchMedia;
        vi.unstubAllEnvs();
    });

    it("uses the shared checkout strip with step 02 active", async () => {
        const { wrapper } = await openHold(await makeHold());
        expect(wrapper.get("[data-test=strip-label]").text()).toBe("SB19 · WAKAS AT SIMULA");
        expect(wrapper.get("[data-test=strip-when]").text()).toContain("SMDC Festival Grounds");
        expect(wrapper.text()).toContain("02 Payment");
        expect(wrapper.find(".payment-strip").exists()).toBe(false);
    });

    it("shows the contact card with the email line and a plain NOT YOU? button", async () => {
        const { wrapper } = await openHold(await makeHold());
        expect(wrapper.get(".payment-contact-name").text()).toBe("Kenneth Masing");
        expect(wrapper.get(".payment-contact-email").text()).toBe(
            "kenneth@example.com · tickets go here",
        );
        const notYou = wrapper.get(".payment-notyou");
        expect(notYou.text()).toBe("Not you?");
        expect(notYou.classes()).toContain("label");
    });

    it("shows the mobile the hold carries, as sent, and no mobile line when there is none", async () => {
        const hold = await makeHold();
        const { wrapper } = await openHold(hold);
        expect(wrapper.get("[data-test=contact-mobile]").text()).toBe(hold.purchaser.mobile);
        wrapper.unmount();
        const real = api.get;
        vi.spyOn(api, "get").mockImplementation(async (url, ...rest) => {
            const response = await real(url, ...rest);
            if (url !== `/holds/${hold.id}`) return response;
            const purchaser = { ...response.data.hold.purchaser };
            delete purchaser.mobile;
            return { ...response, data: { hold: { ...response.data.hold, purchaser } } };
        });
        const again = await openHold(hold);
        expect(again.wrapper.find("[data-test=contact-mobile]").exists()).toBe(false);
    });

    it("signs out and goes to sign-in from NOT YOU?", async () => {
        const { wrapper, router } = await openHold(await makeHold());
        await wrapper.get(".payment-notyou").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("SignIn");
    });

    it("names the rows and hints for a desktop screen", async () => {
        setNarrow(false);
        const { wrapper } = await openHold(await makeHold());
        expect(wrapper.findAll(".pay-name").map((n) => n.text())).toEqual([
            "GCash",
            "Maya",
            "Credit or debit card",
        ]);
        expect(wrapper.findAll(".pay-hint").map((n) => n.text())).toEqual([
            "Opens the GCash app",
            "Opens the Maya app",
            "Visa · Mastercard · JCB",
        ]);
    });

    it("names the rows and hints for a 390 wide screen", async () => {
        setNarrow(true);
        const { wrapper } = await openHold(await makeHold());
        expect(wrapper.findAll(".pay-name").map((n) => n.text())).toEqual([
            "GCash",
            "Maya",
            "Card",
        ]);
        expect(wrapper.findAll(".pay-hint").map((n) => n.text())).toEqual([
            "App",
            "App",
            "Visa · MC · JCB",
        ]);
    });

    it("marks only the picked row as selected", async () => {
        const { wrapper } = await openHold(await makeHold());
        const rows = () => wrapper.findAll(".pay-method").map((r) => r.classes("is-selected"));
        expect(rows()).toEqual([true, false, false]);
        await radios(wrapper)[2].setValue(true);
        expect(rows()).toEqual([false, false, true]);
    });

    it("opens the card panel as its own box, with CARD NUMBER in the focus look until a field is focused", async () => {
        const { wrapper } = await openHold(await makeHold());
        radios(wrapper)[2].element.focus();
        await radios(wrapper)[2].setValue(true);
        const panel = wrapper.get("[data-test=card-fields]");
        expect(panel.classes()).not.toContain("is-attached");
        const number = wrapper.get("#card-number");
        expect(number.classes()).toContain("is-open");
        // Opening the panel does not move focus out of the radio group.
        expect(document.activeElement).toBe(radios(wrapper)[2].element);
        await wrapper.get("#card-expiry").trigger("focusin");
        expect(number.classes()).not.toContain("is-open");
    });

    it("sets the name on card in capitals and the footnote in the small mono style", async () => {
        const { wrapper } = await openHold(await makeHold());
        await radios(wrapper)[2].setValue(true);
        expect(wrapper.get("#card-name").classes()).toContain("is-upper");
        const note = wrapper.get(".card-note");
        expect(note.text()).toBe("No postal code needed · 3-D Secure may open your bank app");
        expect(note.classes()).not.toContain("label");
    });

    it("keeps the card fields empty", async () => {
        const { wrapper } = await openHold(await makeHold());
        await radios(wrapper)[2].setValue(true);
        for (const id of ["#card-number", "#card-expiry", "#card-cvc", "#card-name"]) {
            expect(wrapper.get(id).element.value).toBe("");
        }
    });

    it("shows the demo link for GCash and Maya, not for Card", async () => {
        const { wrapper } = await openHold(await makeHold());
        const demo = () => wrapper.findAll(".payment-demo");
        expect(demo()).toHaveLength(1);
        expect(demo()[0].text()).toBe("Demo: simulate a failed payment →");
        await radios(wrapper)[1].setValue(true);
        expect(demo()).toHaveLength(1);
        await radios(wrapper)[2].setValue(true);
        expect(demo()).toHaveLength(0);
        await radios(wrapper)[0].setValue(true);
        expect(demo()).toHaveLength(1);
    });

    it("leaves the demo link out when mocks are off", async () => {
        vi.stubEnv("VITE_USE_MOCKS", "false");
        vi.resetModules();
        const { default: Fresh } = await import("../src/pages/account/PaymentPage.vue");
        const { pinia, router } = await createTestApp({ guard: true });
        const hold = await makeHold();
        router.push(`/events/1/checkout/payment?hold=${hold.id}`);
        await router.isReady();
        const wrapper = mount(Fresh, { global: { plugins: [pinia, router] } });
        mounted.push(wrapper);
        await flushPromises();
        expect(wrapper.find(".payment-demo").exists()).toBe(false);
    });

    it("keeps the terms, the checkbox and the pay button where Figma has them", async () => {
        const { wrapper } = await openHold(await makeHold());
        expect(wrapper.get(".payment-policy").text()).toBe(
            "Paid tickets can't be cancelled here in v1. For changes, contact the organiser from My Bookings. Name changes allowed until 24 hours before gates.",
        );
        expect(wrapper.get(".check__label").text()).toBe(
            "Send me news from Live Nation PH (optional)",
        );
        const panel = wrapper.get("[data-test=summary-panel]");
        expect(panel.get("button.btn-primary").text()).toBe("Pay ₱2,500 with GCash");
        expect(panel.get("[data-test=pay-secure]").text()).toBe("Secure checkout · Test payments");
        // Summary is last, so on a phone it comes after the demo link.
        const order = [".payment-main", "[data-test=summary-panel]"].map((sel) =>
            wrapper.html().indexOf(wrapper.get(sel).html().slice(0, 40)),
        );
        expect(order[0]).toBeLessThan(order[1]);
    });

    it("has nothing pinned to the screen", async () => {
        const { wrapper } = await openHold(await makeHold());
        for (const el of wrapper.findAll("*")) {
            expect(el.attributes("style") ?? "").not.toContain("fixed");
        }
        for (const file of [
            "src/pages/account/PaymentPage.vue",
            "src/mods/payments/components/PaymentSummary.vue",
            "src/mods/payments/components/PaymentMethods.vue",
            "src/mods/payments/components/ProviderCardFields.vue",
        ]) {
            expect(readFileSync(resolve(file), "utf8"), file).not.toContain("position: fixed");
        }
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
        expect(status.text()).toMatch(/Order HHP-\d{6}-\d{4,} · ₱2,500/);
        expect(wrapper.text()).toContain("Test payment");
        expect(wrapper.find("button.btn-primary").exists()).toBe(false);

        await advance(2000);
        const route = router.currentRoute.value;
        expect(route.name).toBe("BookingConfirmation");
        expect(route.params.ref).toMatch(/^HHB-/);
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
            "src/pages/account/PaymentPage.vue",
            "src/mods/payments/components/ProviderCardFields.vue",
            "src/mods/payments/lib/provider.js",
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
