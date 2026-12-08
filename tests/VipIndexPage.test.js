import { describe, expect, it } from "vitest";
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
});

describe("EventDetailPage VIP link", () => {
    it("shows a Compare VIP and GA link (EBS-33) only when the event has VIP tiers", async () => {
        const withVip = await mountDetail("/events/1");
        expect(withVip.wrapper.get("a.event-compare").attributes("href")).toBe("/events/1/vip");
        const without = await mountDetail("/events/4");
        expect(without.wrapper.find("a.event-compare").exists()).toBe(false);
    });
});
