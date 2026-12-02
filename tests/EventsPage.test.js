import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import EventsPage from "../src/pages/EventsPage.vue";
import { searchEvents as searchMock } from "../src/utils/eventSearch.js";
import { mountAt, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

let mounted = [];
// Unmount after each test: a mounted faded photo keeps its one-per-screen claim.
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    mounted.forEach((wrapper) => wrapper.unmount());
    mounted = [];
});

async function mountEvents(path = "/events") {
    const result = await mountAt(EventsPage, path);
    mounted.push(result.wrapper);
    await flushPromises();
    return result;
}

const hrefs = (wrapper) =>
    wrapper.findAll(".event-card, .pick").map((link) => link.attributes("href"));
// The seeded pick is BINI (public event "2"), chosen in the admin mock (EBS-19).
const withPick = (event) => ({ ...event, pick: event.id === "2" });
const upcoming = () => searchMock(mockEvents.map(withPick), {}, new Date());

describe("EventsPage results", () => {
    it("shows the featured pick first, then 11 more cards on page 1 (12 in total)", async () => {
        const { wrapper } = await mountEvents();
        const pick = upcoming()[0];
        expect(pick.pick).toBe(true);
        const links = hrefs(wrapper);
        expect(links).toHaveLength(12);
        expect(links[0]).toBe(`/events/${pick.id}`);
        expect(wrapper.get(".pick .pick-title").text()).toBe(pick.title);
        expect(wrapper.get(".pick").find(".photo--faded").exists()).toBe(true);
        expect(wrapper.get("h1").text()).toBe(`${upcoming().length} EVENTS IN METRO MANILA`);
    });

    it("shows the other cards in soft monochrome, and only one faded photo", async () => {
        const { wrapper } = await mountEvents();
        const cards = wrapper.findAll(".event-card");
        expect(cards).toHaveLength(11);
        for (const card of cards) expect(card.find(".photo--mono").exists()).toBe(true);
        expect(wrapper.findAll(".photo--faded")).toHaveLength(1);
        expect(wrapper.findAll(".photo--duotone")).toHaveLength(0);
    });

    it("shows one chip per card, from the real mock set, and no card panel", async () => {
        const { wrapper } = await mountEvents("/events?page=2");
        const cards = wrapper.findAll(".event-card");
        expect(cards.length).toBeGreaterThan(0);
        for (const card of cards) expect(card.findAll(".photo .chip")).toHaveLength(1);
        const all = [
            ...wrapper.findAll(".events-grid .chip"),
            ...(await mountEvents("/events")).wrapper.findAll(".events-grid .chip"),
        ].map((chip) => chip.text());
        expect(all.some((t) => t.startsWith("FEW LEFT · ₱"))).toBe(true);
        expect(all.some((t) => t.startsWith("FROM ₱"))).toBe(true);
        expect(all).toContain("CANCELLED");
        expect(wrapper.find(".events-grid.row").exists()).toBe(false);
    });

    it("puts cancelled events last with a Cancelled chip", async () => {
        const { wrapper, router } = await mountEvents("/events?page=2");
        expect(router.currentRoute.value.query.page).toBe("2");
        const all = upcoming();
        const cancelled = all.filter((e) => e.status === "cancelled");
        expect(cancelled.length).toBeGreaterThan(0);
        expect(all.slice(-cancelled.length).map((e) => e.id)).toEqual(cancelled.map((e) => e.id));
        const last = wrapper.findAll(".event-card").at(-1);
        expect(last.get(".chip").text()).toBe("CANCELLED");
    });

    it("has pagination with 12 per page and links that keep the filters", async () => {
        const { wrapper } = await mountEvents("/events?venue=The%20Basement%2C%20Manila");
        // Few results: no pagination. Without a filter there are two pages.
        expect(wrapper.find(".pagination-nav").exists()).toBe(false);
        wrapper.unmount();
        mounted = [];
        const second = await mountEvents("/events?when=month");
        const nav = second.wrapper.get(".pagination-nav");
        expect(nav.get("[aria-current=page]").text()).toBe("1");
        const next = nav.findAll("a").find((a) => a.text().includes("Next"));
        expect(next.attributes("href")).toBe("/events?when=month&page=2");
    });
});

describe("EventsPage search and filters", () => {
    it("shows the loading state before the results arrive", async () => {
        const { wrapper } = await mountAt(EventsPage, "/events");
        mounted.push(wrapper);
        expect(wrapper.find("[role=status]").exists()).toBe(true);
        expect(wrapper.get("h1").text()).toBe("Searching…");
        expect(wrapper.find(".event-card").exists()).toBe(false);
        await flushPromises();
        expect(wrapper.find("[role=status]").exists()).toBe(false);
    });

    it("typing sets ?q= after the delay and the list shows only matching cards", async () => {
        const { wrapper, router } = await mountEvents();
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        await wrapper.get("input[type=search]").setValue("ben");
        expect(router.currentRoute.value.query.q).toBeUndefined();
        await vi.advanceTimersByTimeAsync(300);
        vi.useRealTimers();
        await flushPromises();
        expect(router.currentRoute.value.query.q).toBe("ben");
        const expected = searchMock(mockEvents, { q: "ben" }, new Date());
        expect(expected.map((e) => e.title)).toContain("Ben&Ben");
        expect(expected.length).toBeLessThan(upcoming().length);
        expect(hrefs(wrapper)).toEqual(expected.map((e) => `/events/${e.id}`));
    });

    it("finds an event by an act name", async () => {
        const { wrapper } = await mountEvents("/events?q=lola%20amour");
        expect(wrapper.findAll(".event-card-name").map((n) => n.text())).toEqual([
            "Hollow Sessions 04",
        ]);
    });

    it("selecting a venue updates ?venue= and the results", async () => {
        const { wrapper, router } = await mountEvents();
        const venue = "The Basement, Manila";
        await wrapper.get("select").setValue(venue);
        await flushPromises();
        expect(router.currentRoute.value.query.venue).toBe(venue);
        const expected = searchMock(mockEvents, { venue }, new Date());
        expect(wrapper.get("h1").text()).toBe(`${expected.length} EVENTS IN METRO MANILA`);
        expect(wrapper.findAll(".event-card").map((a) => a.text())).toSatisfy((texts) =>
            texts.every((t) => t.includes(venue)),
        );
    });

    it("a filter change goes back to page 1", async () => {
        const { wrapper, router } = await mountEvents("/events?page=2");
        await wrapper.get("select").setValue("The Basement, Manila");
        await flushPromises();
        expect(router.currentRoute.value.query.page).toBeUndefined();
    });

    it("When chips set ?when= and press again to turn off", async () => {
        const { wrapper, router } = await mountEvents();
        const chip = () => wrapper.findAll(".filter-chip").find((b) => b.text() === "Today");
        await chip().trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.when).toBe("today");
        expect(chip().attributes("aria-pressed")).toBe("true");
        await chip().trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.when).toBeUndefined();
    });

    it("Pick a date shows a date input and sets ?date=", async () => {
        const { wrapper, router } = await mountEvents();
        await wrapper
            .findAll(".filter-chip")
            .find((b) => b.text() === "Pick a date")
            .trigger("click");
        await flushPromises();
        await wrapper.get("input[type=date]").setValue("2026-12-05");
        await flushPromises();
        expect(router.currentRoute.value.query).toMatchObject({
            when: "date",
            date: "2026-12-05",
        });
    });

    it("a mobile sheet button shows the number of active filters", async () => {
        const { wrapper } = await mountEvents("/events?when=week&venue=Lounge%2C%20Makati");
        expect(wrapper.get(".events-filters-open").text()).toBe("Filters · 2");
    });

    it("opens the filters sheet from the Filters button and applies it", async () => {
        const { wrapper, router } = await mountEvents();
        await wrapper.get(".events-filters-open").trigger("click");
        await flushPromises();
        expect(wrapper.find("[role=dialog]").exists()).toBe(true);
        expect(wrapper.get(".sheet-apply").text()).toMatch(/^Show \d+ events?$/);
        await wrapper.get(".sheet .filter-chip").trigger("click"); // Today
        await flushPromises();
        await wrapper.get(".sheet-apply").trigger("click");
        await flushPromises();
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(router.currentRoute.value.query.when).toBe("today");
    });
});

describe("EventsPage URL", () => {
    it("shows the same cards after a refresh as after using the UI", async () => {
        const venue = "The Basement, Manila";
        const first = await mountEvents();
        await first.wrapper.get("select").setValue(venue);
        await flushPromises();
        const viaUi = hrefs(first.wrapper);
        const url = first.router.currentRoute.value.fullPath;
        first.wrapper.unmount();
        mounted = [];

        const refreshed = await mountEvents(url);
        expect(hrefs(refreshed.wrapper)).toEqual(viaUi);
        expect(refreshed.wrapper.get("select").element.value).toBe(venue);
        expect(refreshed.wrapper.get("input[type=search]").element.value).toBe("");
    });

    it("fills the search box from ?q= and falls back to defaults for junk values", async () => {
        const { wrapper } = await mountEvents("/events?q=hollow&when=nonsense&page=-3");
        expect(wrapper.get("input[type=search]").element.value).toBe("hollow");
        const expected = searchMock(mockEvents, { q: "hollow" }, new Date());
        expect(hrefs(wrapper)).toHaveLength(expected.length);
    });

    it("moves a page number past the end to the last page", async () => {
        const { wrapper, router } = await mountEvents("/events?page=99");
        await flushPromises();
        expect(router.currentRoute.value.query.page).toBe("2");
        expect(wrapper.find(".event-card").exists()).toBe(true);
    });

    it("follows back/forward changes of the URL", async () => {
        const { wrapper, router } = await mountEvents("/events?q=lola");
        await router.push("/events?q=ben");
        await flushPromises();
        expect(wrapper.get("input[type=search]").element.value).toBe("ben");
        expect(wrapper.findAll(".event-card-name, .pick-title").map((n) => n.text())).toContain(
            "Ben&Ben",
        );
    });

    it("keeps page 2 when back/forward changes the search text and the URL", async () => {
        const { wrapper, router } = await mountEvents("/events?q=hollow");
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        await router.push("/events?page=2");
        await vi.advanceTimersByTimeAsync(450);
        vi.useRealTimers();
        await flushPromises();
        expect(wrapper.get("input[type=search]").element.value).toBe("");
        expect(router.currentRoute.value.query).toEqual({ page: "2" });
    });

    it("typing new text still goes back to page 1", async () => {
        const { wrapper, router } = await mountEvents("/events?page=2");
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        await wrapper.get("input[type=search]").setValue("ben");
        await vi.advanceTimersByTimeAsync(300);
        vi.useRealTimers();
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ q: "ben" });
    });
});

describe("EventsPage empty and error states", () => {
    it("shows the empty state, and Clear filters resets the URL and the box", async () => {
        const { wrapper, router } = await mountEvents("/events?q=zzzz-no-such-act");
        expect(wrapper.get(".state-empty").text()).toContain("No events match");
        expect(wrapper.get("h1").text()).toBe("0 EVENTS IN METRO MANILA");
        expect(wrapper.get("h1").attributes("aria-live")).toBe("polite");
        await wrapper.get(".state-empty .btn-primary").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({});
        expect(wrapper.get("input[type=search]").element.value).toBe("");
        expect(wrapper.find(".state-empty").exists()).toBe(false);
        expect(wrapper.findAll(".event-card").length).toBeGreaterThan(0);
    });

    it("shows a retryable error that keeps the filters, and Try again re-fetches", async () => {
        const get = api.get.bind(api);
        let fail = true;
        const spy = vi
            .spyOn(api, "get")
            .mockImplementation((url, ...rest) =>
                fail ? Promise.reject(new Error("down")) : get(url, ...rest),
            );
        const { wrapper, router } = await mountEvents("/events?q=ben&when=month");
        const error = wrapper.get(".state-error");
        expect(error.text()).toContain("Try again");
        expect(wrapper.find(".event-card").exists()).toBe(false);
        expect(router.currentRoute.value.query).toEqual({ q: "ben", when: "month" });

        fail = false;
        await error.get("button").trigger("click");
        await flushPromises();
        expect(wrapper.find(".state-error").exists()).toBe(false);
        expect(wrapper.findAll(".event-card, .pick").length).toBeGreaterThan(0);
        const calls = spy.mock.calls.filter(([url]) => url === "/events/search");
        expect(calls).toHaveLength(2);
        expect(calls[1][1]).toEqual({ params: { q: "ben", when: "month" } });
    });
});
