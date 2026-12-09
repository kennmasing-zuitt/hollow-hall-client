import { flushPromises, mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Stripe.js is replaced by a stand-in with the same calls we use: elements().create(type) gives an
// element with mount/on/clear/destroy, and createPaymentMethod takes the card NUMBER element (the
// expiry and security code come with it inside Stripe's iframes). Our code never sees card data:
// the only thing it gets back is the PaymentMethod id.
const stripe = vi.hoisted(() => ({ object: null, key: "configured" }));
vi.mock("../src/mods/payments/lib/stripe.js", () => ({
    stripeConfigured: () => Boolean(stripe.key),
    getStripe: () => Promise.resolve(stripe.object),
}));

import StripeCardFields from "../src/mods/payments/components/StripeCardFields.vue";

function fakeStripe({ result = { paymentMethod: { id: "pm_1Test" } } } = {}) {
    const created = [];
    const object = {
        created,
        createPaymentMethod: vi.fn(async () => result),
        elements: () => ({
            create: (type, options) => {
                const handlers = {};
                const element = {
                    type,
                    options,
                    handlers,
                    mount: vi.fn(),
                    clear: vi.fn(),
                    destroy: vi.fn(),
                    on: (event, handler) => (handlers[event] = handler),
                };
                created.push(element);
                return element;
            },
        }),
    };
    return object;
}

const mounted = [];
async function open() {
    const wrapper = mount(StripeCardFields, { attachTo: document.body });
    mounted.push(wrapper);
    await flushPromises();
    return wrapper;
}

beforeEach(() => {
    stripe.key = "configured";
    stripe.object = fakeStripe();
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
});

describe("StripeCardFields", () => {
    it("mounts Stripe's card number, expiry and security code fields and our name field", async () => {
        const wrapper = await open();
        expect(stripe.object.created.map((e) => e.type)).toEqual([
            "cardNumber",
            "cardExpiry",
            "cardCvc",
        ]);
        for (const element of stripe.object.created) expect(element.mount).toHaveBeenCalledOnce();
        expect(wrapper.get("[data-provider=stripe]").exists()).toBe(true);
        expect(wrapper.find("input#card-name").exists()).toBe(true);
        // The three card inputs are Stripe's own: there is no input of ours for them.
        expect(wrapper.findAll("input")).toHaveLength(1);
    });

    it("tokenize() makes a PaymentMethod from the number element and the name, and returns its id only", async () => {
        const wrapper = await open();
        await wrapper.get("#card-name").setValue("Kenneth Masing");
        const card = await wrapper.vm.tokenize();
        expect(card).toEqual({ token: "pm_1Test" });
        expect(stripe.object.createPaymentMethod).toHaveBeenCalledWith({
            type: "card",
            card: stripe.object.created[0],
            billing_details: { name: "Kenneth Masing" },
        });
        // The fields are cleared after the token is made.
        for (const element of stripe.object.created) expect(element.clear).toHaveBeenCalled();
        expect(wrapper.get("#card-name").element.value).toBe("");
    });

    it("asks for the name and does not call Stripe without it", async () => {
        const wrapper = await open();
        expect(await wrapper.vm.tokenize()).toBeNull();
        await flushPromises();
        expect(stripe.object.createPaymentMethod).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain("Enter the name on the card.");
    });

    it("shows Stripe's own message under the field it names and returns null", async () => {
        stripe.object = fakeStripe({
            result: {
                error: {
                    code: "incomplete_expiry",
                    message: "Your card's expiration date is incomplete.",
                },
            },
        });
        const wrapper = await open();
        await wrapper.get("#card-name").setValue("Kenneth Masing");
        expect(await wrapper.vm.tokenize()).toBeNull();
        await flushPromises();
        expect(wrapper.text()).toContain("Your card's expiration date is incomplete.");
        expect(wrapper.find("#stripe-card-expiry").classes()).toContain("is-invalid");
        expect(wrapper.find("#stripe-card-number").classes()).not.toContain("is-invalid");
    });

    it("shows an element's change error and clears it when the entry is fine", async () => {
        const wrapper = await open();
        const number = stripe.object.created[0];
        number.handlers.change({ error: { message: "Your card number is invalid." } });
        await flushPromises();
        expect(wrapper.text()).toContain("Your card number is invalid.");
        number.handlers.change({});
        await flushPromises();
        expect(wrapper.text()).not.toContain("Your card number is invalid.");
    });

    it("says so when Stripe.js did not load, and gives no token", async () => {
        stripe.object = null;
        const wrapper = await open();
        expect(wrapper.text()).toContain("We could not load the card form.");
        expect(await wrapper.vm.tokenize()).toBeNull();
    });

    it("destroys the Stripe elements when it goes away", async () => {
        const wrapper = await open();
        wrapper.unmount();
        for (const element of stripe.object.created) expect(element.destroy).toHaveBeenCalled();
    });
});

describe("the card never reaches our code", () => {
    it("the Stripe card source has no console, web storage or card number field of its own", () => {
        for (const file of [
            "src/mods/payments/components/StripeCardFields.vue",
            "src/mods/payments/lib/stripe.js",
        ]) {
            const source = readFileSync(resolve(file), "utf8");
            expect(source, file).not.toContain("console.");
            expect(source, file).not.toMatch(/Storage|document\.cookie/);
        }
    });

    it("the publishable key is read from the build only, never written in the source", () => {
        const source = readFileSync(resolve("src/mods/payments/lib/stripe.js"), "utf8");
        expect(source).toContain("import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY");
        expect(source).not.toMatch(/pk_(test|live)_/);
    });
});
