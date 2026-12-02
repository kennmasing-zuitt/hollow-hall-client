import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import VipPage from "../src/pages/VipPage.vue";
import { formatDate, formatPrice } from "../src/utils/format.js";
import { vipTiers } from "../src/utils/vip.js";
import { mountAt } from "./helpers.js";
import { useVipPageTest, withLounge } from "./vipHelpers.js";

const mountVip = useVipPageTest(VipPage, (id) => `/events/${id}/vip`);
const event1 = mockEvents.find((e) => e.id === "1");

describe("VipPage content", () => {
    it("shows the loading state, then the content", async () => {
        const { wrapper } = await mountAt(VipPage, "/events/1/vip");
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(false);
        expect(wrapper.get("h1").text()).toBe("VIP experiences");
        wrapper.unmount();
    });

    it("shows every VIP tier with name, full price, description and each benefit as text", async () => {
        const { wrapper } = await mountVip();
        const cards = wrapper.findAll("[data-test=vip-tier]");
        expect(cards).toHaveLength(vipTiers(event1).length);
        vipTiers(event1).forEach((tier, index) => {
            const text = cards[index].text();
            expect(text).toContain(tier.name);
            expect(text).toContain(formatPrice(tier.price));
            expect(text).toContain("Includes general admission");
            expect(text).toContain(tier.description);
            const items = cards[index].findAll("li").map((li) => li.text());
            expect(items).toEqual(tier.benefits);
            for (const item of items) expect(item.length).toBeGreaterThan(0);
        });
    });

    it("the comparison lists GA and VIP rows", async () => {
        const { wrapper } = await mountVip();
        const compare = wrapper.get("#compare");
        const rows = compare.findAll(".vip-compare-row");
        expect(rows.map((r) => r.attributes("data-kind")).slice(0, 2)).toEqual(["ga", "vip"]);
        expect(rows[0].text()).toContain(formatPrice(2500));
        expect(rows[0].text()).toContain("Admission only");
        expect(rows[1].text()).toContain(formatPrice(12500));
        expect(rows[1].text()).toContain("Front pit standing");
        expect(compare.text()).toContain("On request");
        const request = compare.get("[data-kind=request]");
        expect(request.get("a").attributes("href")).toBe("/events/1/enquire/skybox");
        expect(request.text()).not.toMatch(/₱/);
    });

    it("shows the story and the wristband lists", async () => {
        const { wrapper } = await mountVip();
        expect(wrapper.findAll(".vip-step")).toHaveLength(event1.vipStory.length);
        expect(wrapper.text()).toContain("14:00 PHT");
        expect(wrapper.text()).toContain("In the VIP wristband /");
        expect(wrapper.text()).toContain("Not included /");
    });

    it("hides the story for an event without one", async () => {
        const { wrapper } = await mountVip("/events/2/vip");
        expect(wrapper.find(".vip-story").exists()).toBe(false);
        expect(wrapper.findAll("[data-test=vip-tier]")).toHaveLength(1);
    });
});

describe("VipPage hero, intro, price block and perks (EBS-35)", () => {
    it("has the back link inside the hero and nothing before the hero", async () => {
        const { wrapper } = await mountVip();
        const hero = wrapper.get("header.vip-hero");
        const back = hero.get("a.vip-hero-back");
        expect(back.text()).toBe("← SB19 · WAKAS AT SIMULA");
        expect(back.attributes("href")).toBe("/events/1");
        expect(wrapper.get(".vip-page").element.firstElementChild).toBe(hero.element);
    });

    it("has no VIP strip, no hero photo credit and no ghost links", async () => {
        const { wrapper } = await mountVip();
        const hero = wrapper.get("header.vip-hero");
        expect(hero.text()).not.toContain("VIP ·");
        expect(hero.find("time").exists()).toBe(false);
        expect(hero.find("[class*=credit]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Compare VIP and general admission");
        expect(wrapper.text()).not.toContain("Back to the event");
    });

    it("shows the brass label, then the headline", async () => {
        const { wrapper } = await mountVip();
        const label = wrapper.get(".vip-intro-label");
        expect(label.classes()).toContain("vip-label");
        expect(label.text()).toBe(`YOUR NIGHT · ${formatDate(event1.startsAt)} /`);
        const headline = wrapper.get(".vip-headline");
        expect(headline.text()).toBe(event1.vipHeadline);
        expect(
            label.element.compareDocumentPosition(headline.element) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
    });

    it("has the price block with label, price, note and an inline Book VIP button", async () => {
        const { wrapper } = await mountVip();
        const panel = wrapper.get(".vip-panel");
        expect(panel.get(".vip-label").text()).toBe("VIP STANDING · TIER 1 · 38 LEFT");
        expect(panel.text()).toContain(formatPrice(12500));
        expect(panel.get(".vip-panel-note").text()).toBe(
            "All-in price. 7 and up, under 12 with an adult.",
        );
        const book = panel.get("[data-test=vip-book]");
        expect(book.text()).toBe("Book VIP");
        expect(book.classes().filter((c) => c.startsWith("d-"))).toEqual([]);
        expect(wrapper.find(".bookbar").exists()).toBe(false);
    });

    it("lists the five perk rows in order, with Big Shoulders capitals for titles", async () => {
        const { wrapper } = await mountVip();
        const titles = wrapper.findAll(".vip-story h3");
        expect(titles.map((t) => t.text())).toEqual(event1.vipStory.map((s) => s.title));
        expect(titles).toHaveLength(5);
        const story = wrapper.get(".vip-story").text();
        expect(story).toContain("Watch SB19 run two songs");
        expect(story).toContain("Only 1,500 wristbands for 25,000 people.");
        expect(story).toContain("22:30 PHT");
        expect(wrapper.get(".vip-heading--night").text()).toBe("The VIP night /");
    });
});

describe("VipPage booking", () => {
    it("Book VIP goes to the tickets page with the first VIP tier on sale", async () => {
        const { wrapper, router } = await mountVip();
        await wrapper.get("[data-test=vip-book]").trigger("click");
        await flushPromises();
        const route = router.currentRoute.value;
        expect(route.name).toBe("VipTickets");
        expect(route.params.id).toBe("1");
        expect(route.query.tier).toBe("vip");
    });

    it("the sold-out VIP tier cannot be picked", async () => {
        vi.spyOn(api, "get").mockResolvedValue({ data: withLounge(event1, { soldOut: true }) });
        const { wrapper } = await mountVip();
        const radios = wrapper.findAll("input[type=radio]");
        expect(radios[0].element.checked).toBe(true);
        expect(radios[1].attributes("disabled")).toBeDefined();
        expect(wrapper.findAll(".chip-sold-out")).toHaveLength(1);
    });

    it("picking another VIP tier changes the tier sent on", async () => {
        vi.spyOn(api, "get").mockResolvedValue({ data: withLounge(event1) });
        const { wrapper, router } = await mountVip();
        await wrapper.findAll("input[type=radio]")[1].setValue(true);
        await wrapper.get("[data-test=vip-book]").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.tier).toBe("vip-lounge");
    });

    it("when every VIP tier is sold out, the cards show and Book is disabled", async () => {
        const { wrapper, router } = await mountVip("/events/10/vip");
        expect(wrapper.findAll("[data-test=vip-tier]")).toHaveLength(1);
        const book = wrapper.get("[data-test=vip-book]");
        expect(book.text()).toBe("Sold out");
        expect(book.attributes("disabled")).toBeDefined();
        expect(wrapper.find(".bookbar").exists()).toBe(false);
        await book.trigger("click");
        expect(router.currentRoute.value.name).toBe("VipEvent");
    });
});

describe("VipPage other states", () => {
    it("shows not found with no retry for an unknown event", async () => {
        const { wrapper } = await mountVip("/events/nope/vip");
        expect(wrapper.text()).toContain("We could not find that event.");
        expect(wrapper.text()).not.toContain("Try again");
    });

    it("shows a retry after a network error, then loads", async () => {
        const spy = vi.spyOn(api, "get").mockRejectedValueOnce(new Error("offline"));
        const { wrapper } = await mountVip();
        expect(wrapper.get("[role=alert]").text()).toContain("Could not load this event");
        spy.mockRestore();
        await wrapper.get("[role=alert] button").trigger("click");
        await flushPromises();
        expect(wrapper.get("h1").text()).toBe("VIP experiences");
    });

    it("an event without VIP tiers says so and links back to the event", async () => {
        const { wrapper } = await mountVip("/events/4/vip");
        expect(wrapper.text()).toContain("No VIP for this event");
        expect(wrapper.get("a[href='/events/4']").exists()).toBe(true);
        expect(wrapper.find("[data-test=vip-book]").exists()).toBe(false);
    });

    it("a cancelled event shows a notice and no Book button", async () => {
        const { wrapper } = await mountVip("/events/9/vip");
        expect(wrapper.text()).toContain("This event was cancelled");
        expect(wrapper.find("button.btn-primary").exists()).toBe(false);
    });
});
