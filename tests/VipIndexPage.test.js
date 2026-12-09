import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import EventDetailPage from "../src/pages/public/EventDetailPage.vue";
import VipIndexPage from "../src/pages/public/VipIndexPage.vue";
import { formatPrice } from "../src/lib/format.js";
import { useVipPageTest } from "./vipHelpers.js";

const mountIndex = useVipPageTest(VipIndexPage, () => "/vip");
const mountDetail = useVipPageTest(EventDetailPage, (id) => `/events/${id}`);

describe("VipIndexPage", () => {
    it("lists upcoming events with VIP tiers, each linking to its VIP page", async () => {
        const { wrapper } = await mountIndex();
        const links = wrapper.findAll("a.event-row").map((a) => a.attributes("href"));
        expect(links).toContain("/events/1/vip");
        expect(links).toContain("/events/2/vip");
        // GA-only and cancelled events are left out.
        expect(links).not.toContain("/events/4/vip");
        expect(links).not.toContain("/events/9/vip");
        const first = wrapper.get("a[href='/events/1/vip']");
        expect(first.text()).toContain(formatPrice(12500));
    });

    it("shows the lowest VIP price per event, never 0 and never the Skybox", async () => {
        const { wrapper } = await mountIndex();
        expect(wrapper.get("a[href='/events/6/vip']").text()).toContain(formatPrice(3800));
        for (const row of wrapper.findAll("a.event-row")) expect(row.text()).not.toContain("₱0");
    });

    it("an error shows Try again, and it loads the list", async () => {
        const get = vi.spyOn(api, "get").mockRejectedValueOnce(new Error("offline"));
        const { wrapper } = await mountIndex();
        expect(wrapper.text()).toContain("Could not load VIP events");
        get.mockRestore();
        await wrapper.get(".state-error button").trigger("click");
        await flushPromises();
        expect(wrapper.find(".state-error").exists()).toBe(false);
        expect(wrapper.find("a.event-row").exists()).toBe(true);
    });
});

describe("EventDetailPage VIP link", () => {
    it("shows a Compare VIP and GA link (EBS-33) only when the event has VIP tiers", async () => {
        const withVip = await mountDetail("/events/1");
        expect(withVip.wrapper.get("a.event-compare").attributes("href")).toBe("/events/1/vip");
        const without = await mountDetail("/events/4");
        expect(without.wrapper.find("a.event-compare").exists()).toBe(false);
    });
});
