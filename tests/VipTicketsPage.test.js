import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { HOLD_MINUTES } from "../src/mods/checkout/lib/hold.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import VipTicketsPage from "../src/pages/public/VipTicketsPage.vue";
import { useAuthStore } from "../src/mods/auth/auth.store.js";
import { formatDateMixed, formatPrice } from "../src/lib/format.js";
import { useVipPageTest, withLounge } from "./vipHelpers.js";

const mountVip = useVipPageTest(VipTicketsPage, (id) => `/events/${id}/vip/tickets?tier=vip&qty=2`);
const event1 = mockEvents.find((e) => e.id === "1");
const plus = (wrapper) => wrapper.get("[aria-label='More tickets']");
const minus = (wrapper) => wrapper.get("[aria-label='Fewer tickets']");

describe("VipTicketsPage", () => {
    it("shows the header strip, the question and the tier row", async () => {
        const { wrapper } = await mountVip();
        expect(wrapper.get(".vip-label").text()).toBe("VIP lane · 01 tickets");
        expect(wrapper.get(".vip-tickets-event").text()).toBe(
            `SB19 · Wakas at Simula · ${formatDateMixed(event1.startsAt)} · Gate 1 from 15:00 PHT`,
        );
        expect(wrapper.get(".vip-tickets-held").text()).toBe(
            `Your spot is held for ${HOLD_MINUTES.vip} min`,
        );
        expect(wrapper.get(".vip-tickets-held .vip-label").classes()).toContain("vip-label-dot");
        expect(wrapper.get("h1").text()).toBe("How many in your group?");
        const row = wrapper.get("[data-test=vip-tier-row]").text();
        expect(row).toContain("VIP standing");
        expect(row).toContain(`${formatPrice(12500)} each`);
    });

    it("says the tier's admin order, as the VIP page does (EBS-49)", async () => {
        const one = await mountVip("/events/1/vip/tickets?tier=vip");
        expect(one.wrapper.get("[data-test=vip-tier-row]").text()).toContain("Tier 1");
        // Event 6 lists general admission first, so VIP is tier 2 (not 1 among the VIP tiers).
        const six = await mountVip("/events/6/vip/tickets?tier=vip");
        expect(six.wrapper.get("[data-test=vip-tier-row]").text()).toContain("Tier 2");
    });

    it("shows a solid 56px heading and the 118 x 40 stepper", async () => {
        const { wrapper } = await mountVip();
        expect(wrapper.get("h1").classes()).not.toContain("outline");
        expect(wrapper.get("[data-test=vip-tier-row] .stepper").classes()).toContain(
            "stepper--vip",
        );
    });

    it("shows four wristband thumbnails with one-line captions", async () => {
        const { wrapper } = await mountVip();
        const items = wrapper.findAll(".vip-opens-strip li");
        expect(items).toHaveLength(4);
        expect(items.map((li) => li.get(".vip-opens-caption").text())).toEqual([
            "Soundcheck 14:00",
            "Gate 1",
            "VIP bar",
            "Front pit",
        ]);
        for (const li of items) expect(li.findAll(".vip-opens-caption *")).toHaveLength(0);
    });

    it("has no helper note under the wristband thumbnails (UI minimalism)", async () => {
        const { wrapper } = await mountVip();
        expect(wrapper.find(".vip-opens-note").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Under 12 must be with an adult");
    });

    it("the summary lists the tickets and delivery, with no merch pack", async () => {
        const { wrapper } = await mountVip();
        const rows = wrapper.findAll(".vip-summary-line").map((r) => r.text());
        expect(rows).toEqual([
            `2 × VIP standing${formatPrice(25000)}`,
            `Delivery · e-ticket${formatPrice(0)}`,
        ]);
        expect(wrapper.text()).not.toContain("Merch pack");
        const divider = wrapper.get(".vip-summary-divider");
        expect(divider.classes()).not.toContain("vip-line");
        const button = wrapper.get("[data-test=vip-continue]");
        expect(button.text()).toBe("Continue to payment");
        expect(button.classes()).not.toContain("d-none");
        const note = wrapper.get(".vip-summary-note");
        expect(note.text()).toBe("You won't be charged yet.");
        expect(note.classes()).not.toContain("mono");
        expect(wrapper.find(".bookbar").exists()).toBe(false);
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
        expect(wrapper.get(".vip-summary-line").text()).toBe(
            `3 × VIP standing${formatPrice(37500)}`,
        );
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

    it("asks for no names yet", async () => {
        const { wrapper } = await mountVip();
        expect(wrapper.findAll("input[type=text], input[type=email], textarea")).toHaveLength(0);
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

    it("does not promise a held spot when every VIP tier is sold out", async () => {
        const sold = await mountVip("/events/10/vip/tickets");
        expect(sold.wrapper.find(".vip-tickets-strip").exists()).toBe(true);
        expect(sold.wrapper.find(".vip-tickets-held").exists()).toBe(false);
        expect(sold.wrapper.text()).not.toContain("held for");
    });

    it("shows a retry after a network error", async () => {
        vi.spyOn(api, "get").mockRejectedValueOnce(new Error("offline"));
        const { wrapper } = await mountVip();
        expect(wrapper.get("[role=alert]").text()).toContain("Could not load this event");
    });
});
