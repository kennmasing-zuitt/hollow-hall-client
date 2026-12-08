import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import HomePage from "../src/pages/public/HomePage.vue";
import { fetchUpcomingEvents } from "../src/mods/events/events.api.js";
import { pickHero } from "../src/mods/events/lib/events.js";
import { mountAt, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

let mounted = [];
// Unmount after each test: a mounted faded photo keeps its one-per-screen claim.
afterEach(() => {
    vi.restoreAllMocks();
    mounted.forEach((wrapper) => wrapper.unmount());
    mounted = [];
});

async function mountHome() {
    const result = await mountAt(HomePage, "/");
    mounted.push(result.wrapper);
    await flushPromises();
    return result;
}

describe("HomePage", () => {
    it("shows the loading state first", async () => {
        const { wrapper } = await mountAt(HomePage, "/");
        mounted.push(wrapper);
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        expect(wrapper.find(".hero").exists()).toBe(false);
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(false);
    });

    it("shows one hero with the red duotone photo, linked to the event", async () => {
        const { wrapper } = await mountHome();
        const heroEvent = pickHero(await fetchUpcomingEvents());
        expect(wrapper.findAll(".hero")).toHaveLength(1);
        expect(wrapper.find(".hero .photo--duotone").exists()).toBe(true);
        expect(wrapper.get(".hero h1").text()).toBe(heroEvent.title);
        const links = wrapper.findAll(".hero a").map((a) => a.attributes("href"));
        expect(links).toEqual([`/events/${heroEvent.id}`, `/events/${heroEvent.id}`]);
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
    });

    it("shows the pick of the week in faded colour with a solid title", async () => {
        const { wrapper } = await mountHome();
        const pickBlock = wrapper.get(".pick");
        expect(pickBlock.find(".photo--faded").exists()).toBe(true);
        expect(pickBlock.text()).toContain("Pick of the week");
        expect(pickBlock.get(".pick-title").text()).toBe("BINI");
        expect(pickBlock.get(".pick-title").classes()).not.toContain("hollow");
        expect(pickBlock.attributes("href")).toBe("/events/2");
        // Only one faded photo on the screen; cards are monochrome.
        expect(wrapper.findAll(".photo--faded")).toHaveLength(1);
        expect(wrapper.findAll(".photo--duotone")).toHaveLength(1);
    });

    it("follows the pick chosen in the admin pages, and is not a paid placement", async () => {
        const { MOCK_PASSWORD, mockUsers } = await import("../src/mocks/users.js");
        await api.post("/auth/sign-in", { email: mockUsers[1].email, password: MOCK_PASSWORD });
        await api.patch("/admin/events/a1", { pick: true });
        const { wrapper } = await mountHome();
        const pickBlock = wrapper.get(".pick");
        expect(pickBlock.get(".pick-title").text()).toBe("WAKAS AT SIMULA");
        expect(pickBlock.find(".photo--faded").exists()).toBe(true);
        expect(pickBlock.get(".pick-title").classes()).not.toContain("hollow");
        expect(pickBlock.text()).toContain("Pick of the week");
        expect(pickBlock.text()).not.toMatch(/sponsor|promoted|advert|paid placement/i);
    });

    it("hides the pick block when no event is picked", async () => {
        const get = api.get.bind(api);
        vi.spyOn(api, "get").mockImplementation((url, ...rest) =>
            url === "/events/pick" ? Promise.resolve({ data: { event: null } }) : get(url, ...rest),
        );
        const { wrapper } = await mountHome();
        expect(wrapper.find(".pick").exists()).toBe(false);
        expect(wrapper.find(".photo--faded").exists()).toBe(false);
        expect(wrapper.find(".hero").exists()).toBe(true);
    });

    it("still shows the page when only the pick request fails", async () => {
        const get = api.get.bind(api);
        vi.spyOn(api, "get").mockImplementation((url, ...rest) =>
            url === "/events/pick" ? Promise.reject(new Error("down")) : get(url, ...rest),
        );
        const { wrapper } = await mountHome();
        expect(wrapper.find(".hero").exists()).toBe(true);
        expect(wrapper.find(".pick").exists()).toBe(false);
        expect(wrapper.find(".state-error").exists()).toBe(false);
    });

    it("never shows the hero or the pick again in the lists", async () => {
        const { wrapper } = await mountHome();
        const heroHref = wrapper.get(".hero-book").attributes("href");
        const listHrefs = wrapper
            .findAll(".event-card, .event-row")
            .map((link) => link.attributes("href"));
        expect(listHrefs.length).toBeGreaterThan(0);
        expect(listHrefs).not.toContain(heroHref);
        expect(listHrefs).not.toContain("/events/2");
    });

    it("shows a retryable error, and Try again loads the page", async () => {
        const get = api.get.bind(api);
        let calls = 0;
        vi.spyOn(api, "get").mockImplementation((url, ...rest) => {
            calls += 1;
            return calls <= 2 ? Promise.reject(new Error("down")) : get(url, ...rest);
        });
        const { wrapper } = await mountHome();
        const error = wrapper.get(".state-error");
        expect(error.text()).toContain("Try again");
        expect(wrapper.find(".hero").exists()).toBe(false);

        await error.get("button").trigger("click");
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        await flushPromises();
        expect(calls).toBe(4); // events + pick, twice
        expect(wrapper.find(".state-error").exists()).toBe(false);
        expect(wrapper.find(".hero").exists()).toBe(true);
    });

    it("shows the empty state when there are no events", async () => {
        const get = api.get.bind(api);
        vi.spyOn(api, "get").mockImplementation((url, ...rest) =>
            url === "/events" ? Promise.resolve({ data: [] }) : get(url, ...rest),
        );
        const { wrapper } = await mountHome();
        expect(wrapper.get("h1").text()).toContain("Nothing on yet");
        expect(wrapper.get("a").attributes("href")).toBe("/events?when=any");
        expect(wrapper.find(".hero").exists()).toBe(false);
    });

    it("category chips link to the events list", async () => {
        const { wrapper } = await mountHome();
        const hrefs = wrapper.findAll(".home-chip").map((a) => a.attributes("href"));
        expect(hrefs).toEqual([
            "/events?when=any",
            "/events?category=P-Pop&when=any",
            "/events?category=OPM&when=any",
            "/events?category=Bands&when=any",
            "/events?category=Comedy&when=any",
            "/events?category=Festivals&when=any",
            "/events?category=Free&when=any",
        ]);
    });

    it('"All events" links open every date; "See all" links open this week', async () => {
        const { wrapper } = await mountHome();
        const later = wrapper.findAll(".home-all").filter((a) => a.text().startsWith("All"));
        const seeAll = wrapper.findAll(".home-all").filter((a) => a.text().startsWith("See all"));
        expect(later.length).toBeGreaterThan(0);
        later.forEach((a) => expect(a.attributes("href")).toBe("/events?when=any"));
        seeAll.forEach((a) => expect(a.attributes("href")).toBe("/events"));
    });

    it("opens the event page when a card is clicked", async () => {
        const { wrapper, router } = await mountHome();
        const card = wrapper.get(".event-card");
        const id = card.attributes("href").split("/").pop();
        await card.trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("EventDetail");
        expect(router.currentRoute.value.params.id).toBe(id);
    });

    it("shows at most 2 Tonight cards and 4 This week cards, in one grid each", async () => {
        const { wrapper } = await mountHome();
        const tonight = wrapper.findAll(".home-tonight .event-card");
        const week = wrapper.findAll(".home-week .event-card");
        expect(tonight.length).toBeGreaterThan(0);
        expect(tonight.length).toBeLessThanOrEqual(2);
        expect(week.length).toBeGreaterThan(0);
        // The fourth is for the four-column row; CSS hides it below 1440px.
        expect(week.length).toBeLessThanOrEqual(4);
        for (const card of tonight) expect(card.classes()).toContain("event-card--horizontal");
        for (const card of week) expect(card.classes()).not.toContain("event-card--horizontal");
    });

    it("shows a chip on each card image, with the date above the name", async () => {
        const { wrapper } = await mountHome();
        const cards = wrapper.findAll(".event-card");
        for (const card of cards) {
            expect(card.findAll(".photo .chip")).toHaveLength(1);
            expect(card.find(".photo-credit").exists()).toBe(false);
            const lines = [...card.get(".event-card-body").element.children];
            expect(lines[0].tagName).toBe("TIME");
            expect(lines[1].tagName).toBe("H3");
        }
        const first = wrapper.get(".home-tonight .event-card");
        expect(first.get("time").text()).toMatch(/^TODAY · \d\d:\d\d PHT$/);
    });
});
