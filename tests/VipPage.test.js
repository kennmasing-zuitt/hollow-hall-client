import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import VipPage from "../src/pages/public/VipPage.vue";
import { formatDate, formatPrice } from "../src/lib/format.js";
import { vipTiers } from "../src/mods/vip/lib/vip.js";
import { mountAt } from "./helpers.js";
import { useVipPageTest } from "./vipHelpers.js";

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

    it("shows the same tier number in the hero label and its row, and no waitlist action", async () => {
        const one = await mountVip();
        expect(one.wrapper.get("[data-test=vip-tier-line]").text()).toContain("TIER 1");
        expect(one.wrapper.get(".vip-row.is-selected .vip-row-meta").text()).toContain("TIER 1");
        expect(one.wrapper.text()).not.toMatch(/waitlist/i);
        const six = await mountVip("/events/6/vip");
        expect(six.wrapper.get("[data-test=vip-tier-line]").text()).toContain("TIER 2");
        expect(six.wrapper.get(".vip-row.is-selected .vip-row-meta").text()).toContain("TIER 2");
    });

    it("has no Pick a tier block or tier cards", async () => {
        const { wrapper } = await mountVip();
        expect(wrapper.text()).not.toMatch(/pick a tier/i);
        expect(wrapper.find("[data-test=vip-tier]").exists()).toBe(false);
        expect(wrapper.find("input[type=radio]").exists()).toBe(false);
    });

    it("the comparison lists GA, VIP standing and Gold, with no request row", async () => {
        const { wrapper } = await mountVip();
        const compare = wrapper.get("#compare");
        expect(compare.get("h2").text()).toBe("Three ways in /");
        expect(compare.get("h2").classes()).not.toContain("vip-label");
        const rows = compare.findAll(".vip-row");
        expect(rows.map((r) => r.attributes("data-kind"))).toEqual(["ga", "vip", "other"]);
        expect(rows[0].text()).toContain(formatPrice(2500));
        expect(rows[0].text()).toContain("TIER 2");
        expect(rows[1].text()).toContain(formatPrice(12500));
        expect(compare.text()).not.toContain("On request");
        expect(compare.find("[data-kind=request]").exists()).toBe(false);
        expect(compare.find(".ghost").exists()).toBe(false);
    });

    it("shows the story and the wristband lists", async () => {
        const { wrapper } = await mountVip();
        expect(wrapper.findAll(".vip-step")).toHaveLength(event1.vipStory.length);
        expect(wrapper.text()).toContain("14:00 PHT");
        expect(wrapper.text()).toContain("In the VIP wristband /");
        expect(wrapper.text()).toContain("Not included /");
        expect(wrapper.findAll("[data-test=vip-included]")).toHaveLength(
            vipTiers(event1)[0].benefits.length,
        );
        const notIncluded = wrapper.findAll("[data-test=vip-not-included]");
        expect(notIncluded).toHaveLength(event1.vipNotIncluded.length);
        expect(notIncluded[1].text()).toBe("A seat");
    });

    it("hides the story for an event without one", async () => {
        const { wrapper } = await mountVip("/events/2/vip");
        expect(wrapper.find(".vip-story").exists()).toBe(false);
        expect(wrapper.find("[data-test=vip-tier]").exists()).toBe(false);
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

    it("has the price block with label, price and an inline Book VIP button, and no note", async () => {
        const { wrapper } = await mountVip();
        const panel = wrapper.get(".vip-panel");
        expect(panel.get(".vip-label").text()).toBe("VIP STANDING · TIER 1 · 38 LEFT");
        expect(panel.text()).toContain(formatPrice(12500));
        expect(panel.find(".vip-panel-note").exists()).toBe(false);
        expect(panel.text()).not.toContain("All-in price");
        const book = panel.get("[data-test=vip-book]");
        expect(book.text()).toBe("Book VIP");
        expect(book.classes().filter((c) => c.startsWith("d-"))).toEqual([]);
        expect(wrapper.find(".bookbar").exists()).toBe(false);
    });

    it("the price label and the matching row show the same tier number on every seeded VIP event", async () => {
        const ids = mockEvents.filter((e) => vipTiers(e).length).map((e) => e.id);
        expect(ids).toContain("6");
        for (const id of ids) {
            const { wrapper } = await mountVip(`/events/${id}/vip`);
            const line = wrapper.find("[data-test=vip-tier-line]");
            if (!line.exists()) continue;
            const hero = line.text().match(/^(.*) · TIER (\d+)/);
            if (!hero) continue;
            const row = wrapper
                .findAll(".vip-row")
                .find((r) => r.get(".vip-row-name").text().toUpperCase() === hero[1]);
            expect(row, `event ${id}`).toBeTruthy();
            const meta = row.get(".vip-row-meta").text();
            // A sold-out row says only "SOLD OUT" (Figma), so it has no number to compare.
            if (meta !== "SOLD OUT") expect(meta, `event ${id}`).toContain(`TIER ${hero[2]}`);
        }
    });

    it("event 6: VIP sorted after GA says TIER 2 in the price label and in its row", async () => {
        const { wrapper } = await mountVip("/events/6/vip");
        expect(wrapper.get("[data-test=vip-tier-line]").text()).toContain("TIER 2");
        const rows = wrapper.findAll(".vip-row");
        expect(rows[0].get(".vip-row-meta").text()).toContain("TIER 1");
        expect(rows[1].get(".vip-row-meta").text()).toContain("TIER 2");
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

    it("when every VIP tier is sold out, Book is disabled", async () => {
        const { wrapper, router } = await mountVip("/events/10/vip");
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
