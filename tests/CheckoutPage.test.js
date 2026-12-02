import { flushPromises, mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import CheckoutPage from "../src/pages/CheckoutPage.vue";
import { createHold } from "../src/services/checkout.js";
import { formatPrice } from "../src/utils/format.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

const MINUTE = 60000;
const START = new Date("2026-12-01T10:00:00.000Z");
const mounted = [];
const original = api.post;

const signIn = () =>
    api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });
const soldOutGa = mockEvents.find((e) => e.tiers.find((t) => t.id === "ga")?.soldOut);
const time = (wrapper) => wrapper.get("[data-test=hold-time]").text();
const holdPosts = () => api.post.mock.calls.filter(([url]) => url === "/holds");
const button = (wrapper, text) =>
    wrapper.findAll("button").find((b) => b.text().includes(text)) ?? null;

// The whole page at a path, with the sign-in guard. Attached to the document so focus works.
async function open(path) {
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(path);
    await router.isReady();
    const wrapper = mount(CheckoutPage, {
        global: { plugins: [pinia, router] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    await flushPromises();
    return { wrapper, router };
}

async function advance(ms) {
    vi.advanceTimersByTime(ms);
    await flushPromises();
}

beforeEach(async () => {
    resetEnvironment();
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(START);
    await signIn();
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    api.post = original;
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("CheckoutPage hold time", () => {
    it("tells a general admission buyer the hold is 20 minutes", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=1");
        const note = wrapper.get("[data-test=hold-note]").text();
        expect(note).toBe("We hold these tickets for 20 minutes.");
        expect(wrapper.get("[data-test=checkout-tier]").text()).toContain("General admission");
    });

    it("tells a VIP buyer the hold is 30 minutes", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=vip&qty=1");
        expect(wrapper.get("[data-test=hold-note]").text()).toBe(
            "We hold these tickets for 30 minutes.",
        );
        expect(time(wrapper)).toBe("30:00");
    });
});

describe("CheckoutPage review", () => {
    it("shows the event, one tier, the quantity, what is included and the total", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=2");
        expect(wrapper.get("h1").text()).toBe("Review your tickets");
        expect(wrapper.text()).toContain("WAKAS AT SIMULA");
        expect(wrapper.text()).toContain("SMDC Festival Grounds");
        expect(wrapper.text()).toContain("PHT");
        const tier = wrapper.get("[data-test=checkout-tier]").text();
        expect(tier).toContain("General admission");
        expect(tier).toContain("2 tickets");
        expect(tier).toContain("Entry to the event");
        expect(tier).toContain("E-ticket by email");
        expect(tier).not.toContain("VIP lane");
        expect(wrapper.get("[data-test=review-total]").text()).toBe(formatPrice(5000));
        expect(wrapper.text()).toContain("You won't be charged yet.");
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
    });

    it("shows the VIP lane label, the VIP benefits and a 30 minute countdown", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=vip&qty=1");
        const tier = wrapper.get("[data-test=checkout-tier]").text();
        expect(tier).toContain("VIP lane");
        expect(tier).toContain("1 ticket");
        expect(tier).toContain("Front pit standing");
        expect(tier).toContain("General admission included");
        expect(time(wrapper)).toBe("30:00");
    });

    it("shows the purchaser and no inputs for guest names", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=4");
        const text = wrapper.get(".purchaser").text();
        expect(text).toContain("Kenneth Masing");
        expect(text).toContain("kenneth.masing@example.com");
        expect(text).toContain("+63 917 555 0142");
        expect(text).toContain("We do not need the name of each guest");
        expect(wrapper.find("input").exists()).toBe(false);
        expect(wrapper.find("textarea").exists()).toBe(false);
        expect(wrapper.get(".purchaser a").attributes("href")).toBe("/account/profile");
    });

    it("clamps a bad quantity in the link to 1 to 6", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=99");
        expect(wrapper.get("[data-test=checkout-tier]").text()).toContain("6 tickets");
    });

    it("shows the total the server sent, not price times quantity", async () => {
        const real = await createHold({ eventId: "1", tierId: "ga", qty: 2 });
        const odd = {
            ...real,
            total: 4321,
            lines: [
                { label: "2 × General admission", amount: 4000 },
                { label: "Delivery · e-ticket", amount: 321 },
            ],
        };
        api.post = vi.fn().mockResolvedValue({ data: { hold: odd } });
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=2");
        expect(wrapper.get("[data-test=review-total]").text()).toBe(formatPrice(4321));
        expect(wrapper.text()).toContain(formatPrice(4000));
        expect(wrapper.text()).toContain(formatPrice(321));
        expect(wrapper.text()).not.toContain(formatPrice(5000));
    });

    it("does no price arithmetic in the page or the summary", () => {
        for (const file of ["pages/CheckoutPage.vue", "components/checkout/ReviewSummary.vue"]) {
            const source = readFileSync(resolve("src", file), "utf8");
            expect(source).not.toContain("totalFor");
            expect(source).not.toMatch(/\.price\b/);
        }
    });
});

describe("CheckoutPage hold and countdown", () => {
    it("makes one hold and puts its id in the address", async () => {
        vi.spyOn(api, "post");
        const { wrapper, router } = await open("/events/1/checkout?tier=ga&qty=2");
        expect(holdPosts()).toHaveLength(1);
        expect(holdPosts()[0][1]).toEqual({ eventId: "1", tierId: "ga", qty: 2 });
        const { query } = router.currentRoute.value;
        expect(query.hold).toMatch(/^hold_/);
        expect(query.tier).toBe("ga");
        expect(query.qty).toBe("2");
        expect(time(wrapper)).toBe("20:00");
        await advance(1000);
        expect(time(wrapper)).toBe("19:59");
        // Adding ?hold did not start another hold.
        expect(holdPosts()).toHaveLength(1);
    });

    it("keeps the same countdown after a reload and makes no new hold", async () => {
        const first = await open("/events/1/checkout?tier=ga&qty=2");
        await advance(65000);
        expect(time(first.wrapper)).toBe("18:55");
        const path = first.router.currentRoute.value.fullPath;
        first.wrapper.unmount();

        vi.spyOn(api, "post");
        const { wrapper } = await open(path);
        expect(holdPosts()).toHaveLength(0);
        expect(time(wrapper)).toBe("18:55");
        expect(wrapper.get("[data-test=review-total]").text()).toBe(formatPrice(5000));
    });

    it("opens the Time's up dialog when time runs out", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=2");
        await advance(20 * MINUTE + 1000);
        const dialog = wrapper.get("[role=dialog]");
        expect(dialog.attributes("aria-modal")).toBe("true");
        expect(dialog.text()).toContain("Time's up");
        expect(dialog.text()).toContain("We held your tickets for 20 minutes");
        expect(dialog.text()).toContain("2 × General admission");
        expect(dialog.get("a").text()).toBe("Back to the event");
        expect(dialog.get("a").attributes("href")).toBe("/events/1");
        expect(document.activeElement).toBe(dialog.get("h2").element);
        expect(wrapper.get("[inert]").exists()).toBe(true);
    });

    it("opens the dialog at once when the server says the hold has expired", async () => {
        const first = await open("/events/1/checkout?tier=vip&qty=1");
        const path = first.router.currentRoute.value.fullPath;
        first.wrapper.unmount();
        vi.setSystemTime(START.getTime() + 31 * MINUTE);
        const { wrapper } = await open(path);
        expect(wrapper.get("[role=dialog]").text()).toContain(
            "We held your tickets for 30 minutes",
        );
    });

    it("Hold them again drops the old hold and makes a new one with the same choice", async () => {
        const { wrapper, router } = await open("/events/1/checkout?tier=vip&qty=3");
        const oldId = router.currentRoute.value.query.hold;
        await advance(30 * MINUTE + 1000);
        await button(wrapper, "Hold them again").trigger("click");
        await flushPromises();
        const { query } = router.currentRoute.value;
        expect(query.hold).toMatch(/^hold_/);
        expect(query.hold).not.toBe(oldId);
        expect(query.tier).toBe("vip");
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(time(wrapper)).toBe("30:00");
        expect(wrapper.get("[data-test=checkout-tier]").text()).toContain("3 tickets");
    });
});

describe("CheckoutPage actions", () => {
    it("Cancel releases the hold and goes back to the event page", async () => {
        const { wrapper, router } = await open("/events/1/checkout?tier=ga&qty=2");
        const id = router.currentRoute.value.query.hold;
        await button(wrapper, "Cancel").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("EventDetail");
        expect(router.currentRoute.value.params.id).toBe("1");
        const { data } = await api.get(`/holds/${id}`);
        expect(data.hold.status).toBe("released");
    });

    it("Continue to payment goes to the payment placeholder", async () => {
        const { wrapper, router } = await open("/events/1/checkout?tier=ga&qty=2");
        const id = router.currentRoute.value.query.hold;
        await button(wrapper, "Continue to payment").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("CheckoutPayment");
        expect(router.currentRoute.value.query.hold).toBe(id);
    });
});

describe("CheckoutPage states", () => {
    it("shows a loading state first", async () => {
        const { pinia, router } = await createTestApp({ guard: true });
        router.push("/events/1/checkout?tier=ga&qty=1");
        await router.isReady();
        const wrapper = mount(CheckoutPage, { global: { plugins: [pinia, router] } });
        mounted.push(wrapper);
        expect(wrapper.get("[role=status]").text()).toContain("Holding your tickets");
        await flushPromises();
        expect(wrapper.find("[role=status]").exists()).toBe(false);
    });

    it("shows an error with Try again, and retrying works", async () => {
        const failing = vi
            .fn()
            .mockRejectedValueOnce(new Error("Network Error"))
            .mockImplementation(original);
        api.post = failing;
        const { wrapper, router } = await open("/events/1/checkout?tier=ga&qty=1");
        expect(wrapper.get("[role=alert]").text()).toContain("Checkout did not load");
        expect(router.currentRoute.value.query.hold).toBeUndefined();
        await wrapper.get("[role=alert] button").trigger("click");
        await flushPromises();
        expect(wrapper.find("[role=alert]").exists()).toBe(false);
        expect(wrapper.get("[data-test=checkout-tier]").exists()).toBe(true);
    });

    it("says the tickets are not available (409) and links back to the event", async () => {
        const { wrapper } = await open(`/events/${soldOutGa.id}/checkout?tier=ga&qty=1`);
        expect(wrapper.get("h1").text()).toBe("Tickets not available");
        expect(wrapper.text()).toContain("not available any more");
        expect(wrapper.get("a").attributes("href")).toBe(`/events/${soldOutGa.id}`);
        expect(wrapper.find(".btn-primary").exists()).toBe(false);
    });

    it("says the tickets are not available for a hold that was cancelled", async () => {
        const { wrapper, router } = await open("/events/1/checkout?tier=ga&qty=1");
        const id = router.currentRoute.value.query.hold;
        await api.delete(`/holds/${id}`);
        wrapper.unmount();
        const again = await open(`/events/1/checkout?tier=ga&qty=1&hold=${id}`);
        expect(again.wrapper.get("h1").text()).toBe("Tickets not available");
    });
});
