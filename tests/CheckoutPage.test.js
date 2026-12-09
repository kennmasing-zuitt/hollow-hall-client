import { flushPromises, mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import CheckoutPage from "../src/pages/account/CheckoutPage.vue";
import { createHold } from "../src/mods/checkout/checkout.api.js";
import { formatPrice } from "../src/lib/format.js";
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

const stepperOf = (wrapper, tierName) =>
    wrapper.findAll(".tier").find((row) => row.get(".tier-name").text() === tierName);
const valueOf = (row) => row.get(".stepper-value").text();
const holdPuts = () => api.put.mock.calls.filter(([url]) => url.startsWith("/holds/"));

describe("CheckoutPage hold time", () => {
    it("counts down 20 minutes for a general admission buyer", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=1");
        expect(time(wrapper)).toBe("20:00");
    });

    it("counts down 30 minutes for a VIP buyer", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=vip&qty=1");
        expect(time(wrapper)).toBe("30:00");
    });

    it("holds for 30 minutes when the order has a VIP ticket among others", async () => {
        const { wrapper } = await open("/events/1/checkout?lines=vip:1,ga:1");
        expect(time(wrapper)).toBe("30:00");
    });
});

describe("CheckoutPage review", () => {
    it("shows the strip, the picker and the summary, and no title, ticket card or purchaser", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=2");
        expect(wrapper.get("[data-test=strip-label]").text()).toBe("SB19 · WAKAS AT SIMULA");
        expect(wrapper.get("[data-test=strip-when]").text()).toContain("SMDC Festival Grounds");
        expect(wrapper.get("[data-test=strip-when]").text()).toContain("PHT");
        expect(wrapper.findAll("h1")).toHaveLength(1);
        expect(wrapper.get("h1").classes()).toContain("visually-hidden");
        expect(wrapper.text()).not.toContain("Review your tickets");
        expect(wrapper.find(".purchaser").exists()).toBe(false);
        expect(wrapper.find("[data-test=checkout-tier]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Cancel and give the tickets back");
        expect(wrapper.findAll(".tier")).toHaveLength(4);
    });

    it("puts CONTINUE and the note inside the sticky panel, and it is the only red button", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=2");
        const panel = wrapper.get("[data-test=summary-panel]");
        expect(panel.findAll(".btn-primary")).toHaveLength(1);
        expect(panel.text()).toContain("Continue to payment");
        expect(panel.text()).toContain("You won't be charged yet.");
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
        const grid = wrapper.get(".checkout-grid");
        expect(grid.element.children).toHaveLength(2);
        expect(grid.element.children[1]).toBe(panel.element);
        const source = readFileSync(
            resolve("src/mods/checkout/components/CheckoutSummary.vue"),
            "utf8",
        );
        expect(source).toMatch(/position:\s*sticky/);
    });

    it("shows the summary from the server: lines, delivery and total", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=1");
        const panel = wrapper.get("[data-test=summary-panel]").text();
        expect(panel).toContain("1 × General admission");
        expect(panel).toContain("Delivery · e-ticket");
        expect(panel).toContain(formatPrice(2500));
        expect(wrapper.get("[data-test=review-total]").text()).toBe(formatPrice(2500));
    });

    it("starts from ?lines with the steppers set, and keeps the first 6 tickets", async () => {
        const { wrapper } = await open("/events/1/checkout?lines=vip:4,ga:4");
        expect(valueOf(stepperOf(wrapper, "VIP standing"))).toBe("4");
        expect(valueOf(stepperOf(wrapper, "General admission"))).toBe("2");
        expect(wrapper.get("[data-test=review-total]").text()).toBe(formatPrice(12500 * 4 + 5000));
    });

    it("clamps a bad quantity in an older link to 1 to 6", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=99");
        expect(valueOf(stepperOf(wrapper, "General admission"))).toBe("6");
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
        expect(wrapper.get("[data-test=summary-panel]").text()).not.toContain(formatPrice(5000));
    });

    it("does no price arithmetic in the page or the summary", () => {
        for (const file of [
            "pages/account/CheckoutPage.vue",
            "mods/checkout/components/ReviewSummary.vue",
            "mods/checkout/components/CheckoutSummary.vue",
        ]) {
            const source = readFileSync(resolve("src", file), "utf8");
            expect(source).not.toContain("totalFor");
            expect(source).not.toMatch(/\.price\b/);
        }
    });
});

describe("CheckoutPage changing the tickets", () => {
    it("sends a PUT (not a second POST), takes the total from the server and keeps the deadline", async () => {
        vi.spyOn(api, "post");
        vi.spyOn(api, "put");
        const { wrapper, router } = await open("/events/1/checkout?lines=ga:1");
        expect(valueOf(stepperOf(wrapper, "General admission"))).toBe("1");
        expect(valueOf(stepperOf(wrapper, "VIP standing"))).toBe("0");
        await advance(65000);
        expect(time(wrapper)).toBe("18:55");

        await stepperOf(wrapper, "General admission").get("[aria-label^='More']").trigger("click");
        await flushPromises();
        expect(holdPosts()).toHaveLength(1);
        expect(holdPuts()).toHaveLength(1);
        expect(holdPuts()[0][0]).toBe(`/holds/${router.currentRoute.value.query.hold}`);
        expect(holdPuts()[0][1]).toEqual({ lines: [{ tierId: "ga", qty: 2 }] });
        expect(valueOf(stepperOf(wrapper, "General admission"))).toBe("2");
        expect(wrapper.get("[data-test=review-total]").text()).toBe(formatPrice(5000));
        expect(time(wrapper)).toBe("18:55");
    });

    it("mixes tiers and adds the lines up on the server", async () => {
        const { wrapper } = await open("/events/1/checkout?lines=ga:1");
        await stepperOf(wrapper, "VIP standing").get("[aria-label^='More']").trigger("click");
        await flushPromises();
        const panel = wrapper.get("[data-test=summary-panel]").text();
        expect(panel).toContain("1 × VIP standing");
        expect(panel).toContain("1 × General admission");
        expect(wrapper.get("[data-test=review-total]").text()).toBe(formatPrice(15000));
    });

    it("stops at 6 tickets in all: the plus buttons go off, the minus buttons stay", async () => {
        const six = await open("/events/1/checkout?lines=ga:6");
        const gaRow = stepperOf(six.wrapper, "General admission");
        const vipRow = stepperOf(six.wrapper, "VIP standing");
        expect(gaRow.get("[aria-label^='More']").attributes("disabled")).toBeDefined();
        expect(vipRow.get("[aria-label^='More']").attributes("disabled")).toBeDefined();
        expect(gaRow.get("[aria-label^='Fewer']").attributes("disabled")).toBeUndefined();
        six.wrapper.unmount();

        const mixed = await open("/events/1/checkout?lines=vip:3,ga:3");
        const vip = stepperOf(mixed.wrapper, "VIP standing");
        expect(vip.get("[aria-label^='More']").attributes("disabled")).toBeDefined();
        expect(vip.get("[aria-label^='Fewer']").attributes("disabled")).toBeUndefined();
    });

    it("keeps 1 ticket when the last one is taken out: the server answers 422 and the page rolls back", async () => {
        vi.spyOn(api, "put");
        const { wrapper } = await open("/events/1/checkout?lines=ga:1");
        await stepperOf(wrapper, "General admission").get("[aria-label^='Fewer']").trigger("click");
        await flushPromises();
        expect(holdPuts()).toHaveLength(1);
        expect(holdPuts()[0][1]).toEqual({ lines: [] });
        await expect(api.put.mock.results[0].value).rejects.toMatchObject({
            response: { status: 422, data: { message: "Choose between 1 and 6 tickets." } },
        });
        expect(valueOf(stepperOf(wrapper, "General admission"))).toBe("1");
        expect(wrapper.get("[data-test=review-total]").text()).toBe(formatPrice(2500));
        expect(wrapper.get(".btn-primary").attributes("disabled")).toBeUndefined();
    });

    it("puts the steppers back and says so when the server refuses", async () => {
        const { wrapper } = await open("/events/1/checkout?lines=ga:1");
        vi.spyOn(api, "put").mockRejectedValue({
            response: { status: 422, data: { message: "Nope." } },
        });
        await stepperOf(wrapper, "General admission").get("[aria-label^='More']").trigger("click");
        await flushPromises();
        expect(valueOf(stepperOf(wrapper, "General admission"))).toBe("1");
        expect(wrapper.get("[data-test=review-total]").text()).toBe(formatPrice(2500));
    });
});

describe("CheckoutPage hold and countdown", () => {
    it("makes one hold and puts its id in the address", async () => {
        vi.spyOn(api, "post");
        const { wrapper, router } = await open("/events/1/checkout?tier=ga&qty=2");
        expect(holdPosts()).toHaveLength(1);
        expect(holdPosts()[0][1]).toEqual({ eventId: "1", lines: [{ tierId: "ga", qty: 2 }] });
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
        expect(valueOf(stepperOf(wrapper, "General admission"))).toBe("2");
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
        expect(valueOf(stepperOf(wrapper, "VIP standing"))).toBe("3");
    });

    it("two quick clicks on Hold them again make one new hold and give the old one back", async () => {
        const { wrapper, router } = await open("/events/1/checkout?tier=vip&qty=2");
        const oldId = router.currentRoute.value.query.hold;
        await advance(30 * MINUTE + 1000);
        vi.spyOn(api, "post");
        vi.spyOn(api, "delete");
        const again = button(wrapper, "Hold them again");
        await again.trigger("click");
        await again.trigger("click");
        await flushPromises();
        expect(holdPosts()).toHaveLength(1);
        const deletes = api.delete.mock.calls.map(([url]) => url);
        expect(deletes).toEqual([`/holds/${oldId}`]);
        const newId = router.currentRoute.value.query.hold;
        expect(newId).not.toBe(oldId);
        const stored = JSON.parse(sessionStorage.getItem("hh-mock-holds"));
        expect(stored.find((h) => h.id === oldId).status).toBe("expired");
        expect(stored.find((h) => h.id === newId).status).toBe("active");
    });

    it("a new ?lines choice gives the replaced hold back before it makes the next one", async () => {
        const { wrapper, router } = await open("/events/1/checkout?lines=ga:2");
        const oldId = router.currentRoute.value.query.hold;
        vi.spyOn(api, "delete");
        await router.push({ query: { lines: "vip:1" } });
        await flushPromises();
        expect(api.delete.mock.calls.map(([url]) => url)).toEqual([`/holds/${oldId}`]);
        const stored = JSON.parse(sessionStorage.getItem("hh-mock-holds"));
        expect(stored.find((h) => h.id === oldId).status).toBe("released");
        expect(valueOf(stepperOf(wrapper, "VIP standing"))).toBe("1");
    });

    it("asks the server when time runs out, and sends no DELETE or expiry time", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=2");
        vi.spyOn(api, "get");
        vi.spyOn(api, "delete");
        vi.spyOn(api, "put");
        await advance(20 * MINUTE + 1000);
        expect(wrapper.get("[role=dialog]").text()).toContain("Time's up");
        expect(api.get.mock.calls.filter(([url]) => url.startsWith("/holds/"))).toHaveLength(1);
        expect(api.delete).not.toHaveBeenCalled();
        expect(api.put).not.toHaveBeenCalled();
    });

    it("keeps going when the browser clock is ahead but the server says the hold is active", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=2");
        const real = api.get;
        // The server clock is 10 minutes behind the browser: the hold is still active.
        vi.spyOn(api, "get").mockImplementation(async (url, ...rest) => {
            const response = await real(url, ...rest);
            if (!url.startsWith("/holds/")) return response;
            const hold = { ...response.data.hold, status: "active" };
            hold.serverNow = new Date(Date.now() - 10 * MINUTE).toISOString();
            hold.expiresAt = new Date(Date.now() + 10 * MINUTE).toISOString();
            return { ...response, data: { hold } };
        });
        await advance(20 * MINUTE + 1000);
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(wrapper.get("[data-test=review-total]").text()).toBe(formatPrice(5000));
    });

    it("Hold them again keeps a mix of tiers", async () => {
        const { wrapper } = await open("/events/1/checkout?lines=vip:1,ga:2");
        await advance(30 * MINUTE + 1000);
        expect(wrapper.get("[role=dialog]").text()).toContain(
            "1 × VIP standing, 2 × General admission",
        );
        await button(wrapper, "Hold them again").trigger("click");
        await flushPromises();
        expect(valueOf(stepperOf(wrapper, "VIP standing"))).toBe("1");
        expect(valueOf(stepperOf(wrapper, "General admission"))).toBe("2");
    });
});

describe("CheckoutPage actions", () => {
    it("Continue to payment goes to the payment placeholder", async () => {
        const { wrapper, router } = await open("/events/1/checkout?tier=ga&qty=2");
        const id = router.currentRoute.value.query.hold;
        await button(wrapper, "Continue to payment").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("CheckoutPayment");
        expect(router.currentRoute.value.query.hold).toBe(id);
    });

    it("has no cancel link", async () => {
        const { wrapper } = await open("/events/1/checkout?tier=ga&qty=2");
        expect(button(wrapper, "Cancel")).toBeNull();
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
        // The first POST and its one automatic resend are both lost; Try again goes through.
        const failing = vi
            .fn()
            .mockRejectedValueOnce(new Error("Network Error"))
            .mockRejectedValueOnce(new Error("Network Error"))
            .mockImplementation(original);
        api.post = failing;
        const { wrapper, router } = await open("/events/1/checkout?tier=ga&qty=1");
        expect(wrapper.get("[role=alert]").text()).toContain("Checkout did not load");
        expect(router.currentRoute.value.query.hold).toBeUndefined();
        await wrapper.get("[role=alert] button").trigger("click");
        await flushPromises();
        expect(wrapper.find("[role=alert]").exists()).toBe(false);
        expect(wrapper.findAll(".tier")).toHaveLength(4);
        // One intent, one key: the two lost sends and Try again all carry the same one.
        const keys = failing.mock.calls.map(([, , config]) => config.headers["Idempotency-Key"]);
        expect(keys).toHaveLength(3);
        expect(new Set(keys).size).toBe(1);
        expect(keys[0]).toBeTruthy();
    });

    it("sends again once when the answer is lost, and the same key gives one hold", async () => {
        // The POST reaches the mock server, the answer is lost on the way back.
        const first = vi.fn().mockImplementationOnce(async (...args) => {
            await original(...args);
            throw new Error("Network Error");
        });
        first.mockImplementation(original);
        api.post = first;
        const { wrapper, router } = await open("/events/1/checkout?tier=ga&qty=1");
        expect(first).toHaveBeenCalledTimes(2);
        expect(wrapper.find("[role=alert]").exists()).toBe(false);
        const id = router.currentRoute.value.query.hold;
        expect(id).toMatch(/^hold_/);
        const mine = JSON.parse(sessionStorage.getItem("hh-mock-holds")).filter(
            (h) => h.eventId === "1",
        );
        expect(mine).toHaveLength(1);
        expect(mine[0].id).toBe(id);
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
