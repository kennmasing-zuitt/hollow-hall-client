import { flushPromises } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import EventsPage from "../src/pages/public/EventsPage.vue";
import { searchEvents as searchMock } from "../src/mods/events/lib/eventSearch.js";
import { mountAt, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

let mounted = [];
// Unmount after each test: a mounted faded photo keeps its one-per-screen claim.
afterEach(() => {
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

const flat = (text) => text.replace(/\s+/g, " ").trim();
const hrefs = (wrapper) =>
    wrapper.findAll(".featured, .events-grid .event-card").map((link) => link.attributes("href"));
// The seeded pick is BINI (public event "2"), chosen in the admin mock (EBS-19).
const withPick = (event) => ({ ...event, pick: event.id === "2" });
const find = (params = { when: "week" }) =>
    searchMock(mockEvents.map(withPick), params, new Date());
const live = (list) => list.filter((event) => event.status !== "cancelled");
const chip = (wrapper, text) => wrapper.findAll(".filter-chip").find((b) => b.text() === text);

describe("EventsPage head (EBS-30)", () => {
    it("has the 12 px label, a solid title and no search box", async () => {
        const { wrapper } = await mountEvents();
        const label = wrapper.get(".events-head > .label");
        expect(label.text()).toBe("What's on /");
        expect(label.classes()).not.toContain("label-lg");
        expect(wrapper.get("h1").classes()).toContain("page-title");
        expect(wrapper.get("h1").classes()).not.toContain("hollow");
        expect(wrapper.find("input[type=search]").exists()).toBe(false);
        expect(wrapper.find("form").exists()).toBe(false);
    });

    it("counts the live events of the week in the title, cancelled ones left out", async () => {
        const { wrapper } = await mountEvents();
        const week = find();
        expect(week.length).toBeGreaterThan(live(week).length);
        expect(wrapper.get("h1").text()).toBe(`${live(week).length} EVENTS IN METRO MANILA`);
        expect(wrapper.get("h1").attributes("aria-live")).toBe("polite");
    });

    it("puts SORT at the right end of the title row and sorting sets ?sort=", async () => {
        const { wrapper, router } = await mountEvents("/events?when=any");
        const row = wrapper.get(".events-title-row");
        const sort = row.get("#events-sort");
        expect(flat(row.get(".events-sort .chip-select-text").text())).toBe("Sort: Soonest ▾");
        expect(sort.findAll("option").map((option) => flat(option.text()))).toEqual([
            "Soonest",
            "Latest",
            "Price low to high",
        ]);
        await sort.setValue("latest");
        await flushPromises();
        expect(router.currentRoute.value.query.sort).toBe("latest");
        const expected = live(find({ when: "any", sort: "latest" }));
        const shown = wrapper.findAll(".featured, .events-grid .event-card");
        expect(shown.map((link) => link.attributes("href"))).toEqual(
            expected.map((event) => `/events/${event.id}`),
        );
    });

    it("has the filter row in order: WHEN chips, PRICE, CATEGORY, AREA, then CLEAR last", async () => {
        const { wrapper } = await mountEvents();
        const bar = wrapper.get(".filter-bar");
        expect(bar.findAll(".filter-chip").map((b) => b.text())).toEqual([
            "Today",
            "This week",
            "This month",
            "Pick a date",
        ]);
        expect(bar.findAll(".chip-select-text").map((c) => flat(c.text()))).toEqual([
            "Price ▾",
            "Category ▾",
            "Area: Metro Manila ▾",
        ]);
        for (const select of bar.findAll(".chip-select")) {
            expect(select.classes()).toContain("chip-filter");
        }
        expect(bar.find("#filter-venue").exists()).toBe(false);
        expect(bar.text()).not.toMatch(/venue/i);
        expect(bar.element.lastElementChild.textContent.trim()).toBe("Clear");
        expect(bar.element.lastElementChild.classList.contains("filter-clear")).toBe(true);
    });

    it("has THIS WEEK pressed by default, asks the mock for when=week, and pressing it shows every date", async () => {
        const get = vi.spyOn(api, "get");
        const { wrapper, router } = await mountEvents();
        const week = chip(wrapper, "This week");
        expect(week.attributes("aria-pressed")).toBe("true");
        expect(week.classes()).toContain("chip-filter-active");
        expect(wrapper.findAll(".filter-chip[aria-pressed=true]")).toHaveLength(1);
        expect(get.mock.calls.find(([url]) => url === "/events/search")[1]).toEqual({
            params: { when: "week" },
        });
        expect(router.currentRoute.value.query).toEqual({});
        await week.trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.when).toBe("any");
        expect(chip(wrapper, "This week").attributes("aria-pressed")).toBe("false");
    });

    it("CLEAR goes to ?when=any and drops the other filters and the search text", async () => {
        const { wrapper, router } = await mountEvents(
            "/events?q=ben&price=under-1000&category=OPM",
        );
        await wrapper.get(".filter-clear").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ when: "any" });
        expect(wrapper.get("#filter-price").element.value).toBe("");
    });

    it("closes the head with a full-width 1 px rule about 33 px under the filter row", () => {
        const source = readFileSync(
            join(import.meta.dirname, "../src/pages/public/EventsPage.vue"),
            "utf8",
        );
        const head = /\.events-head \{([^}]*)\}/.exec(source)[1];
        expect(head).toMatch(/margin: 0 calc\(-1 \* var\(--ah-edge\)\)/);
        expect(head).toMatch(/padding: 0 var\(--ah-edge\) 33px/);
        expect(head).toMatch(/border-bottom: 1px solid var\(--ah-rule\)/);
    });
});

describe("EventsPage results", () => {
    it("shows the featured pick first, then the other live events as cards", async () => {
        const { wrapper } = await mountEvents();
        const expected = live(find());
        expect(expected[0].pick).toBe(true);
        expect(hrefs(wrapper)).toEqual(expected.map((event) => `/events/${event.id}`));
        const featured = wrapper.get(".featured");
        expect(featured.get(".featured-title").text()).toBe(expected[0].title);
        expect(featured.get(".featured-title").element.tagName).toBe("H2");
        expect(featured.get(".photo").classes()).toContain("photo--faded");
    });

    it("shows the other cards in soft monochrome, and only one faded photo", async () => {
        const { wrapper } = await mountEvents();
        const cards = wrapper.findAll(".events-grid .event-card");
        expect(cards).toHaveLength(live(find()).length - 1);
        for (const card of cards) expect(card.find(".photo--mono").exists()).toBe(true);
        expect(wrapper.findAll(".photo--faded")).toHaveLength(1);
        expect(wrapper.findAll(".photo--duotone")).toHaveLength(0);
    });

    it("shows one chip per card, and no card panel", async () => {
        const { wrapper } = await mountEvents("/events?when=any");
        const cards = wrapper.findAll(".events-grid .event-card");
        expect(cards.length).toBeGreaterThan(0);
        for (const card of cards) expect(card.findAll(".photo .chip")).toHaveLength(1);
        const all = wrapper.findAll(".events-grid .chip").map((c) => c.text());
        expect(all.some((t) => t.startsWith("FEW LEFT · ₱"))).toBe(true);
        expect(all.some((t) => t.startsWith("FROM ₱"))).toBe(true);
        expect(all).not.toContain("CANCELLED");
        expect(wrapper.find(".events-grid.row").exists()).toBe(false);
    });

    it("has no pagination row and loads every page (more than 12 events with every date)", async () => {
        const { wrapper } = await mountEvents("/events?when=any");
        const total = live(find({ when: "any" })).length;
        expect(total).toBeGreaterThan(12);
        expect(hrefs(wrapper)).toHaveLength(total);
        expect(wrapper.find(".pagination-nav").exists()).toBe(false);
        expect(wrapper.find(".pagination").exists()).toBe(false);
        expect(wrapper.text()).not.toMatch(/\b(prev|next)\b/i);
    });

    it("shows the cancelled event in its own block, not in the grid", async () => {
        const { wrapper } = await mountEvents();
        const block = wrapper.get(".cancelled-block");
        expect(flat(block.get("h2").text())).toBe("Also this week · Cancelled /");
        const card = block.get(".event-card");
        expect(card.classes()).toContain("event-card--dimmed");
        expect(card.get(".chip").text()).toBe("CANCELLED");
        expect(card.get(".event-card-name").classes()).toContain("is-cancelled");
        expect(card.get(".event-card-note").text()).toBe("REFUNDS SENT AUTOMATICALLY");
        expect(wrapper.get(".events-grid").text()).not.toContain("Manila Music Fest");
    });

    it("leaves the cancelled block out when nothing is cancelled", async () => {
        const { wrapper } = await mountEvents("/events?category=Comedy");
        expect(wrapper.find(".cancelled-block").exists()).toBe(false);
    });
});

describe("EventsPage filters", () => {
    it("shows the loading state before the results arrive", async () => {
        const { wrapper } = await mountAt(EventsPage, "/events");
        mounted.push(wrapper);
        expect(wrapper.find("[role=status]").exists()).toBe(true);
        expect(wrapper.get("h1").text()).toBe("Searching…");
        expect(wrapper.find(".event-card").exists()).toBe(false);
        await flushPromises();
        expect(wrapper.find("[role=status]").exists()).toBe(false);
    });

    it("finds an event by an act name from ?q= (the header band owns the search box)", async () => {
        const { wrapper } = await mountEvents("/events?q=lola%20amour&when=any");
        expect(wrapper.findAll(".event-card-name").map((n) => n.text())).toEqual([
            "Hollow Sessions 04",
        ]);
    });

    it("an old ?venue= link still filters, though the venue select is gone", async () => {
        const venue = "The Basement, Makati";
        const { wrapper } = await mountEvents(`/events?venue=${encodeURIComponent(venue)}`);
        const expected = live(find({ when: "week", venue }));
        expect(expected.length).toBeGreaterThan(0);
        expect(hrefs(wrapper)).toEqual(expected.map((event) => `/events/${event.id}`));
        expect(wrapper.find("select option[value='The Basement, Makati']").exists()).toBe(false);
    });

    it("PRICE and CATEGORY chips set the URL and filter the list", async () => {
        const { wrapper, router } = await mountEvents("/events?when=any");
        await wrapper.get("#filter-price").setValue("under-1000");
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ when: "any", price: "under-1000" });
        const cheap = live(find({ when: "any", price: "under-1000" }));
        expect(cheap.length).toBeGreaterThan(0);
        expect(hrefs(wrapper)).toEqual(cheap.map((event) => `/events/${event.id}`));
        expect(flat(wrapper.get("#filter-price").element.parentElement.textContent)).toContain(
            "Price: Under ₱1,000 ▾",
        );

        await wrapper.get("#filter-price").setValue("");
        await flushPromises();
        await wrapper.get("#filter-category").setValue("Comedy");
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ when: "any", category: "Comedy" });
        const comedy = live(find({ when: "any", category: "Comedy" }));
        expect(hrefs(wrapper)).toEqual(comedy.map((event) => `/events/${event.id}`));
    });

    it("the category chip lists the categories from the API", async () => {
        const { wrapper } = await mountEvents();
        const options = wrapper.get("#filter-category").findAll("option");
        expect(options[0].text()).toBe("Any category");
        const names = options.slice(1).map((option) => option.text());
        expect(names).toContain("Comedy");
        expect(names).toContain("OPM");
    });

    it("When chips set ?when= and pressing the chosen one shows every date", async () => {
        const { wrapper, router } = await mountEvents();
        await chip(wrapper, "Today").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.when).toBe("today");
        expect(chip(wrapper, "Today").attributes("aria-pressed")).toBe("true");
        expect(chip(wrapper, "This week").attributes("aria-pressed")).toBe("false");
        await chip(wrapper, "Today").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.when).toBe("any");
    });

    it("Pick a date shows a date input and sets ?date=", async () => {
        const { wrapper, router } = await mountEvents();
        await chip(wrapper, "Pick a date").trigger("click");
        await flushPromises();
        await wrapper.get("input[type=date]").setValue("2026-12-05");
        await flushPromises();
        expect(router.currentRoute.value.query).toMatchObject({
            when: "date",
            date: "2026-12-05",
        });
    });
});

describe("EventsPage on a phone (390)", () => {
    it("shows outlined FILTERS · 2 and SOONEST ▾ side by side, then the active chips", async () => {
        const { wrapper } = await mountEvents();
        const phone = wrapper.get(".events-phone");
        expect(phone.classes()).toContain("d-md-none");
        const buttons = phone.get(".events-phone-buttons");
        expect(buttons.get(".events-filters-open").text()).toBe("Filters · 2");
        expect(buttons.get(".events-filters-open").classes()).toContain("btn-outline");
        expect(flat(buttons.get(".chip-select-text").text())).toBe("Soonest ▾");
        expect(phone.findAll(".active-chip").map((c) => flat(c.text()))).toEqual([
            "This week ×",
            "Metro Manila ×",
        ]);
        for (const c of phone.findAll(".active-chip")) {
            expect(c.classes()).toContain("chip-filter-active");
        }
    });

    it("the × on THIS WEEK shows every date, and the × on the area leaves all areas", async () => {
        const { wrapper, router } = await mountEvents();
        await wrapper.findAll(".active-chip")[0].trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ when: "any" });
        expect(wrapper.get(".events-filters-open").text()).toBe("Filters · 1");
        expect(wrapper.findAll(".active-chip").map((c) => flat(c.text()))).toEqual([
            "Metro Manila ×",
        ]);
        await wrapper.get(".active-chip").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ when: "any", area: "any" });
        expect(wrapper.get(".events-filters-open").text()).toBe("Filters");
        expect(wrapper.find(".active-chips").exists()).toBe(false);
    });

    it("the phone sort select changes ?sort=", async () => {
        const { wrapper, router } = await mountEvents();
        await wrapper.get("#events-sort-phone").setValue("price");
        await flushPromises();
        expect(router.currentRoute.value.query.sort).toBe("price");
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
        const first = await mountEvents();
        await first.wrapper.get("#filter-category").setValue("Comedy");
        await flushPromises();
        const viaUi = hrefs(first.wrapper);
        const url = first.router.currentRoute.value.fullPath;
        first.wrapper.unmount();
        mounted = [];

        const refreshed = await mountEvents(url);
        expect(hrefs(refreshed.wrapper)).toEqual(viaUi);
        expect(refreshed.wrapper.get("#filter-category").element.value).toBe("Comedy");
    });

    it("falls back to defaults for junk values", async () => {
        const { wrapper } = await mountEvents("/events?when=nonsense&page=-3&sort=random");
        expect(chip(wrapper, "This week").attributes("aria-pressed")).toBe("true");
        expect(hrefs(wrapper)).toHaveLength(live(find()).length);
    });

    it("follows back/forward changes of the URL", async () => {
        const { wrapper, router } = await mountEvents("/events?q=lola&when=any");
        await router.push("/events?q=ben&when=any");
        await flushPromises();
        expect(wrapper.findAll(".event-card-name, .featured-title").map((n) => n.text())).toContain(
            "Ben&Ben",
        );
    });
});

describe("EventsPage empty and error states", () => {
    it("shows the empty state, and Clear filters goes to every date", async () => {
        const { wrapper, router } = await mountEvents("/events?q=zzzz-no-such-act");
        expect(wrapper.get(".state-empty").text()).toContain("No events match");
        expect(wrapper.get("h1").text()).toBe("0 EVENTS IN METRO MANILA");
        await wrapper.get(".state-empty .btn-primary").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ when: "any" });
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
        expect(wrapper.findAll(".event-card, .featured").length).toBeGreaterThan(0);
        const calls = spy.mock.calls.filter(([url]) => url === "/events/search");
        expect(calls).toHaveLength(2);
        expect(calls[1][1]).toEqual({ params: { q: "ben", when: "month" } });
    });
});
