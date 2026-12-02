import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import VipTicketsPage from "../src/pages/VipTicketsPage.vue";
import { useAuthStore } from "../src/stores/auth.js";
import { formatPrice } from "../src/utils/format.js";
import { useVipPageTest, withLounge } from "./vipHelpers.js";

const mountVip = useVipPageTest(VipTicketsPage, (id) => `/events/${id}/vip/tickets?tier=vip&qty=2`);
const event1 = mockEvents.find((e) => e.id === "1");
const plus = (wrapper) => wrapper.get("[aria-label='More tickets']");
const minus = (wrapper) => wrapper.get("[aria-label='Fewer tickets']");

describe("VipTicketsPage", () => {
    it("shows the header strip, the question and the tier row", async () => {
        const { wrapper } = await mountVip();
        expect(wrapper.get(".vip-label").text()).toBe("VIP lane · 02 tickets");
        expect(wrapper.text()).toContain("Gates 15:00 PHT");
        expect(wrapper.get("h1").text()).toBe("How many in your group?");
        const row = wrapper.get("[data-test=vip-tier-row]").text();
        expect(row).toContain("VIP standing");
        expect(row).toContain(`${formatPrice(12500)} each`);
        expect(wrapper.findAll(".vip-opens-strip li")).toHaveLength(event1.vipStory.length);
    });

    it("keeps the quantity between 1 and 6", async () => {
        const { wrapper } = await mountVip("/events/1/vip/tickets?tier=vip&qty=1");
        expect(minus(wrapper).attributes("disabled")).toBeDefined();
        for (let i = 0; i < 8; i++) await plus(wrapper).trigger("click");
        expect(wrapper.get("output").text()).toBe("6");
        expect(plus(wrapper).attributes("disabled")).toBeDefined();
    });

    it("keeps the quantity at or below what is left", async () => {
        const e = structuredClone(event1);
        e.tiers.find((t) => t.id === "vip").remaining = 3;
        vi.spyOn(api, "get").mockResolvedValue({ data: e });
        const { wrapper } = await mountVip("/events/1/vip/tickets?tier=vip&qty=6");
        expect(wrapper.get("output").text()).toBe("3");
        expect(plus(wrapper).attributes("disabled")).toBeDefined();
        expect(wrapper.get("[data-test=vip-tier-row]").text()).toContain("Max 3");
    });

    it("the total is price times quantity", async () => {
        const { wrapper } = await mountVip();
        expect(wrapper.get("[data-test=vip-total]").text()).toBe(formatPrice(25000));
        expect(wrapper.get(".vip-summary").text()).toContain("2 × VIP standing");
        await plus(wrapper).trigger("click");
        expect(wrapper.get("[data-test=vip-total]").text()).toBe(formatPrice(37500));
    });

    it("falls back when ?tier or ?qty are bad", async () => {
        const bad = await mountVip("/events/1/vip/tickets?tier=gold&qty=abc");
        expect(bad.wrapper.get("[data-test=vip-tier-row]").text()).toContain("VIP standing");
        expect(bad.wrapper.get("output").text()).toBe("1");
        vi.spyOn(api, "get").mockResolvedValue({
            data: withLounge(event1, { soldOut: true }),
        });
        const sold = await mountVip("/events/1/vip/tickets?tier=vip-lounge&qty=99");
        expect(sold.wrapper.get("[data-test=vip-tier-row]").text()).toContain("VIP standing");
        expect(sold.wrapper.get("output").text()).toBe("6");
    });

    it("asks for no names", async () => {
        const { wrapper } = await mountVip();
        expect(wrapper.findAll("input[type=text], input[type=email], textarea")).toHaveLength(0);
        expect(wrapper.text().toLowerCase()).not.toContain("names go on");
        expect(wrapper.text().toLowerCase()).not.toContain("held for 30");
    });

    it("a tier switcher shows only when more than one VIP tier is on sale", async () => {
        const one = await mountVip();
        expect(one.wrapper.find(".vip-switch").exists()).toBe(false);
        vi.spyOn(api, "get").mockResolvedValue({ data: withLounge(event1) });
        const two = await mountVip();
        expect(two.wrapper.findAll(".vip-switch input")).toHaveLength(2);
        await two.wrapper.findAll(".vip-switch input")[1].setValue(true);
        expect(two.wrapper.get("[data-test=vip-tier-row]").text()).toContain("VIP lounge");
    });
});

describe("VipTicketsPage Continue", () => {
    it("a signed-in user goes straight to checkout with tier and quantity", async () => {
        const { wrapper, router, pinia } = await mountVip(undefined, { guard: true });
        await useAuthStore(pinia).signIn({ email: mockUsers[0].email, password: MOCK_PASSWORD });
        await wrapper.get("[data-test=vip-continue]").trigger("click");
        await flushPromises();
        const route = router.currentRoute.value;
        expect(route.name).toBe("Checkout");
        expect(route.fullPath).toBe("/events/1/checkout?tier=vip&qty=2");
    });

    it("the bottom bar does the same", async () => {
        const { wrapper, router, pinia } = await mountVip(undefined, { guard: true });
        await useAuthStore(pinia).signIn({ email: mockUsers[0].email, password: MOCK_PASSWORD });
        await wrapper.get(".bookbar button").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("Checkout");
    });

    it("a guest goes to Sign in with the checkout link to come back to", async () => {
        const { wrapper, router } = await mountVip(undefined, { guard: true });
        await wrapper.get("[data-test=vip-continue]").trigger("click");
        await flushPromises();
        const route = router.currentRoute.value;
        expect(route.name).toBe("SignIn");
        expect(route.query.redirect).toBe("/events/1/checkout?tier=vip&qty=2");
    });

    it("never passes through an approval or request page", async () => {
        const { wrapper, router } = await mountVip();
        const visited = [];
        router.afterEach((to) => visited.push(to.name));
        await wrapper.get("[data-test=vip-continue]").trigger("click");
        await flushPromises();
        expect(visited).toEqual(["Checkout"]);
    });
});

describe("VipTicketsPage states", () => {
    it("handles not found, no VIP, cancelled and sold out", async () => {
        const missing = await mountVip("/events/nope/vip/tickets");
        expect(missing.wrapper.text()).toContain("We could not find that event.");
        const none = await mountVip("/events/4/vip/tickets");
        expect(none.wrapper.text()).toContain("No VIP for this event");
        const cancelled = await mountVip("/events/9/vip/tickets");
        expect(cancelled.wrapper.text()).toContain("This event was cancelled");
        const sold = await mountVip("/events/10/vip/tickets");
        expect(sold.wrapper.text()).toContain("Every VIP tier for this event is sold out.");
        expect(sold.wrapper.find("[data-test=vip-continue]").exists()).toBe(false);
    });

    it("shows a retry after a network error", async () => {
        vi.spyOn(api, "get").mockRejectedValueOnce(new Error("offline"));
        const { wrapper } = await mountVip();
        expect(wrapper.get("[role=alert]").text()).toContain("Could not load this event");
    });
});
