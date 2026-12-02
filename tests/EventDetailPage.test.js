import { flushPromises, mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import EventDetailPage from "../src/pages/EventDetailPage.vue";
import { useAuthStore } from "../src/stores/auth.js";
import EventPoster from "../src/components/event/EventPoster.vue";
import { formatMonthDay, formatPrice, formatSubBarDate, formatTime } from "../src/utils/format.js";
import { createTestApp, mountAt, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

let mounted = [];
afterEach(() => {
    vi.restoreAllMocks();
    mounted.forEach((wrapper) => wrapper.unmount());
    mounted = [];
});

async function mountEvent(id = "1", options = {}) {
    const result = await mountAt(EventDetailPage, `/events/${id}`, options);
    mounted.push(result.wrapper);
    await flushPromises();
    return result;
}

const event1 = mockEvents.find((e) => e.id === "1");
const bookButtons = (wrapper) => wrapper.findAll("button.btn-primary");

describe("EventDetailPage content", () => {
    it("shows the loading state first", async () => {
        const { wrapper } = await mountAt(EventDetailPage, "/events/1");
        mounted.push(wrapper);
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(false);
    });

    it("shows a red duotone poster with the title, date and venue", async () => {
        const { wrapper } = await mountEvent();
        expect(wrapper.find(".poster .photo--duotone").exists()).toBe(true);
        expect(wrapper.get("h1").text()).toBe(event1.title);
        const bar = wrapper.get(".poster-bar").text();
        expect(bar).toContain(formatSubBarDate(event1.startsAt));
        expect(bar).toContain(event1.venue);
    });

    it("shows the lineup, description, venue and facts as text, with gates and show in PHT", async () => {
        const { wrapper } = await mountEvent();
        const text = wrapper.text();
        expect(text).toContain(event1.lineup.headliner);
        for (const name of event1.lineup.members) expect(text).toContain(name);
        expect(text).toContain(event1.description);
        expect(text).toContain(event1.venue);
        expect(text).toContain(event1.venueDetail);
        expect(text).toContain(event1.ageLimit);
        // Literal PHT times: the mock dates are +08:00, so these hold in any time zone.
        expect(formatTime(event1.doorsAt)).toBe("15:00 PHT");
        expect(formatTime(event1.startsAt)).toBe("18:00 PHT");
        const facts = wrapper.get(".booking-facts").text();
        expect(facts).toContain("15:00 PHT");
        expect(facts).toContain("18:00 PHT");
        expect(text).toContain("15:00 PHT · Show 18:00");
        for (const fact of event1.goodToKnow) expect(text).toContain(fact.value);
    });

    it("lists every tier with its name, price and availability", async () => {
        const { wrapper } = await mountEvent();
        const rows = wrapper.findAll(".tier");
        expect(rows).toHaveLength(event1.tiers.length);
        expect(wrapper.text()).toContain(formatPrice(2500));
        expect(wrapper.text()).toContain("38 LEFT");
        expect(wrapper.text()).toContain("On request");
    });

    it("uses h2 headings for the section labels and lists the lowest price", async () => {
        const { wrapper } = await mountEvent();
        const headings = wrapper.findAll("h2.label").map((h) => h.text());
        expect(headings).toEqual(
            expect.arrayContaining(["Lineup /", "About /", "Good to know /", "Getting here /"]),
        );
        expect(wrapper.text()).toMatch(/From\s*₱2,500/);
    });

    it("shows the FAQ questions", async () => {
        const { wrapper } = await mountEvent();
        expect(wrapper.findAll(".faq-item")).toHaveLength(event1.faq.length);
    });

    it("hides sections that have no data instead of breaking", async () => {
        const { wrapper } = await mountEvent("3");
        expect(wrapper.get("h1").text()).toBe("Ben&Ben");
        expect(wrapper.find(".faq").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("About /");
        expect(wrapper.find(".booking").exists()).toBe(true);
    });
});

const rowOf = (wrapper, name) =>
    wrapper.findAll(".tier").find((r) => r.get(".tier-name").text() === name);
const morePlus = (wrapper, name) => rowOf(wrapper, name).get("[aria-label^='More']");
const outputs = (wrapper) => wrapper.findAll(".tier output").map((o) => o.text());

describe("EventDetailPage choosing tickets", () => {
    it("starts on VIP 0, GA 1 with the right total", async () => {
        const { wrapper } = await mountEvent();
        expect(outputs(wrapper)).toEqual(["0", "1"]);
        expect(wrapper.get("[data-test=panel-total]").text()).toBe(formatPrice(2500));
        expect(wrapper.get(".booking-total .label").text()).toBe("Total · 1 ticket");
    });

    it("tiers combine: VIP 1 and GA 2 make 3 tickets and the summed price", async () => {
        const { wrapper } = await mountEvent();
        await morePlus(wrapper, "VIP standing").trigger("click");
        await morePlus(wrapper, "General admission").trigger("click");
        expect(outputs(wrapper)).toEqual(["1", "2"]);
        const total = formatPrice(12500 + 2500 * 2);
        expect(wrapper.get("[data-test=panel-total]").text()).toBe(total);
        expect(wrapper.get(".booking-total .label").text()).toBe("Total · 3 tickets");
        expect(wrapper.text()).not.toContain("Quantity");
    });

    it("never lets all tiers together pass 6 tickets", async () => {
        const { wrapper } = await mountEvent();
        for (let i = 0; i < 8; i++) {
            const plus = morePlus(wrapper, "VIP standing");
            if (plus.attributes("disabled") === undefined) await plus.trigger("click");
        }
        expect(outputs(wrapper)).toEqual(["5", "1"]);
        expect(morePlus(wrapper, "VIP standing").attributes("disabled")).toBeDefined();
        expect(morePlus(wrapper, "General admission").attributes("disabled")).toBeDefined();
    });

    it("sold-out and on-request tiers have no stepper", async () => {
        const { wrapper } = await mountEvent();
        expect(rowOf(wrapper, "Gold").find("button").exists()).toBe(false);
        expect(rowOf(wrapper, "Skybox").find("button").exists()).toBe(false);
        expect(wrapper.find("input[type=radio]").exists()).toBe(false);
        expect(wrapper.find(".tier.is-selected").exists()).toBe(false);
    });

    it("Book is disabled while no tickets are chosen", async () => {
        const { wrapper } = await mountEvent();
        await rowOf(wrapper, "General admission").get("[aria-label^='Fewer']").trigger("click");
        expect(wrapper.get(".booking-total .label").text()).toBe("Total · 0 tickets");
        expect(wrapper.get(".booking-book").attributes("disabled")).toBeDefined();
    });

    it("has a pinned bar for phones with From and the lowest price", async () => {
        const { wrapper } = await mountEvent();
        const bar = wrapper.get(".bookbar");
        expect(bar.classes()).toContain("d-md-none");
        expect(bar.text()).toContain("From");
        expect(bar.text()).toContain(formatPrice(2500));
        // The panel's own button shows at every width.
        expect(wrapper.get(".booking-book").classes().join(" ")).not.toMatch(/d-none|d-md/);
    });
});

describe("EventDetailPage ticket tiers", () => {
    it("lists event 1's four tiers in the order the administrator set", async () => {
        const { wrapper } = await mountEvent("1");
        const names = wrapper.findAll(".tier .tier-name").map((n) => n.text());
        expect(names).toEqual(["VIP standing", "General admission", "Gold", "Skybox"]);
        expect(wrapper.text().toLowerCase()).not.toContain("lounge");
    });

    it("shows the four meta lines", async () => {
        const { wrapper } = await mountEvent("1");
        const ga = event1.tiers.find((t) => t.id === "ga");
        expect(wrapper.findAll(".tier .tier-meta").map((n) => n.text())).toEqual([
            "TIER 1 · 38 LEFT",
            `TIER 2 · SALES END ${formatMonthDay(ga.salesEndAt)}`,
            "ENDED MAR 02",
            "TOP TIER · LIMITED",
        ]);
    });

    it("event 2 VIP is not on sale yet: shows the date and has a disabled stepper", async () => {
        const { wrapper } = await mountEvent("2");
        const rows = wrapper.findAll(".tier");
        const ga = rows.find((r) => r.text().includes("General admission"));
        const vip = rows.find((r) => r.text().includes("VIP"));
        expect(ga.text()).toContain("SALES END");
        expect(vip.text()).toContain("SALES OPEN");
        expect(vip.get("[aria-label^='More']").attributes("disabled")).toBeDefined();
        expect(outputs(wrapper)).toEqual(["1", "0"]);
    });

    it("Skybox shows On request and an ENQUIRE link to the enquiry page", async () => {
        const { wrapper, router } = await mountEvent("1");
        const sky = wrapper.get(".tier--request");
        expect(sky.text()).toContain("On request");
        const link = sky.get("a");
        expect(link.text()).toBe("Enquire →");
        expect(link.attributes("href")).toBe("/events/1/enquire/skybox");
        expect(
            router.resolve({ name: "Enquire", params: { id: "1", tierId: "skybox" } }).href,
        ).toBe(link.attributes("href"));
        await link.trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("Enquire");
    });
});

describe("EventDetailPage Book", () => {
    async function addVip(wrapper) {
        await morePlus(wrapper, "VIP standing").trigger("click");
    }

    it("a signed-in user goes to checkout with the first tier and quantity", async () => {
        const { wrapper, router, pinia } = await mountEvent("1", { guard: true });
        await useAuthStore(pinia).signIn({ email: mockUsers[0].email, password: MOCK_PASSWORD });
        await wrapper.get(".booking-book").trigger("click");
        await flushPromises();
        const route = router.currentRoute.value;
        expect(route.name).toBe("Checkout");
        expect(route.query).toMatchObject({ tier: "ga", qty: "1", lines: "ga:1" });
    });

    it("with several tiers, tier and qty are the first line and lines lists all", async () => {
        const { wrapper, router, pinia } = await mountEvent("1", { guard: true });
        await useAuthStore(pinia).signIn({ email: mockUsers[0].email, password: MOCK_PASSWORD });
        await addVip(wrapper);
        await morePlus(wrapper, "General admission").trigger("click");
        await wrapper.get(".booking-book").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query).toMatchObject({
            tier: "vip",
            qty: "1",
            lines: "vip:1,ga:2",
        });
    });

    it("the bar's Book button does the same", async () => {
        const { wrapper, router, pinia } = await mountEvent("1", { guard: true });
        await useAuthStore(pinia).signIn({ email: mockUsers[0].email, password: MOCK_PASSWORD });
        await wrapper.get(".bookbar button").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("Checkout");
        expect(router.currentRoute.value.query.tier).toBe("ga");
    });

    it("a guest goes to Sign in first, with the checkout link to come back to", async () => {
        const { wrapper, router } = await mountEvent("1", { guard: true });
        await wrapper.get(".booking-book").trigger("click");
        await flushPromises();
        const route = router.currentRoute.value;
        expect(route.name).toBe("SignIn");
        const back = new URL(route.query.redirect, "http://x");
        expect(back.pathname).toBe("/events/1/checkout");
        expect(back.search).toContain("tier=ga");
    });
});

describe("EventDetailPage other states", () => {
    it("shows a not-found message with no retry for an unknown event", async () => {
        const { wrapper } = await mountEvent("nope");
        expect(wrapper.text()).toContain("We could not find that event.");
        expect(wrapper.text()).not.toContain("Try again");
        expect(wrapper.find(".bookbar").exists()).toBe(false);
    });

    it("shows a retry after a network error, and loads on retry", async () => {
        const spy = vi.spyOn(api, "get").mockRejectedValueOnce(new Error("offline"));
        const { wrapper } = await mountEvent();
        expect(wrapper.get("[role=alert]").text()).toContain("Could not load this event");
        spy.mockRestore();
        await wrapper.get("[role=alert] button").trigger("click");
        await flushPromises();
        expect(wrapper.get("h1").text()).toBe("WAKAS AT SIMULA");
    });

    it("a cancelled event shows a notice and no Book button", async () => {
        const { wrapper } = await mountEvent("9");
        expect(wrapper.text()).toContain("This event was cancelled");
        expect(bookButtons(wrapper)).toHaveLength(0);
        expect(wrapper.find(".bookbar").exists()).toBe(false);
        expect(wrapper.find(".booking").exists()).toBe(false);
    });

    it("a sold-out event shows sold-out tiers and a disabled Book", async () => {
        const { wrapper } = await mountEvent("10");
        expect(wrapper.findAll(".chip-sold-out")).toHaveLength(2);
        expect(wrapper.get(".booking-book").attributes("disabled")).toBeDefined();
        expect(wrapper.get(".bookbar button").attributes("disabled")).toBeDefined();
    });

    it("loads the next event when the id changes", async () => {
        const { wrapper, router } = await mountEvent("1");
        await router.push("/events/2");
        await flushPromises();
        expect(wrapper.get("h1").text()).toBe("BINI");
    });
});

const flat = (text) => text.replace(/\s+/g, " ").trim();
const source = (file) => readFileSync(join(import.meta.dirname, "../src", file), "utf8");

describe("EventDetailPage hero (EBS-31)", () => {
    it("sub-bar shows the dotted date, gates in PHT and the full venue", async () => {
        const { wrapper } = await mountEvent();
        const bar = flat(wrapper.get(".poster-bar").text()).toLowerCase();
        expect(bar).toContain(formatSubBarDate(event1.startsAt).toLowerCase());
        expect(bar).toContain("gates 15:00 pht");
        expect(bar).toContain(event1.venue.toLowerCase());
        expect(flat(wrapper.get(".poster-info").text())).not.toMatch(/·$/);
    });

    it("shows the organiser on the right when the event has one, and nothing when not", async () => {
        const { wrapper } = await mountEvent("1");
        expect(wrapper.get(".poster-organiser").text().toUpperCase()).toBe(
            "LIVE NATION PH × 1Z ENTERTAINMENT",
        );
        const other = await mountEvent("3");
        expect(other.wrapper.find(".poster-organiser").exists()).toBe(false);
    });

    it("leaves out the gates and its dot when there is no doors time", () => {
        const wrapper = mount(EventPoster, {
            props: { event: { ...event1, doorsAt: undefined, organiser: undefined } },
        });
        const text = flat(wrapper.get(".poster-bar").text());
        expect(text.toLowerCase()).not.toContain("gates");
        expect(text).not.toMatch(/^·|·\s*·|·$/);
        expect(text).toContain(event1.venue);
    });

    it("sets the title hollow on two lines, the h1 text stays whole", async () => {
        const { wrapper } = await mountEvent();
        const title = wrapper.get("h1");
        expect(title.classes()).toContain("hollow");
        expect(title.findAll(".poster-line").map((line) => line.text())).toEqual([
            "WAKAS AT",
            "SIMULA",
        ]);
        expect(title.text()).toBe("WAKAS AT SIMULA");
    });

    it("a one-word title is one line", async () => {
        const { wrapper } = await mountEvent("3");
        expect(wrapper.findAll("h1 .poster-line")).toHaveLength(1);
    });

    it("credit sits bottom-right in the image with the full text", async () => {
        const { wrapper } = await mountEvent();
        const credit = wrapper.get(".poster .photo-credit");
        expect(credit.classes()).toContain("photo-credit--bottom");
        expect(credit.text().toUpperCase()).toBe("PHOTO: APRIENNE JC · CC BY 2.0 · EDITED");
    });

    it("CHOOSE TICKETS scrolls to the ticket panel", async () => {
        const scrollIntoView = vi.fn();
        Element.prototype.scrollIntoView = scrollIntoView;
        // The test app is not attached to the document, so put a stand-in panel there.
        const panel = document.body.appendChild(document.createElement("div"));
        panel.id = "tickets";
        const { wrapper } = await mountEvent("1");
        const link = wrapper.get(".poster-choose");
        expect(link.attributes("href")).toBe("#tickets");
        expect(wrapper.find("#tickets").exists()).toBe(true);
        await link.trigger("click");
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView.mock.contexts[0]).toBe(panel);
        panel.remove();
        delete Element.prototype.scrollIntoView;
    });

    it("a cancelled event has no CHOOSE TICKETS link but still says cancelled", async () => {
        const { wrapper } = await mountEvent("9");
        expect(wrapper.find(".poster-choose").exists()).toBe(false);
        expect(wrapper.get(".poster-bar").text()).toContain("Cancelled");
    });

    it("CSS holds the Figma sizes: 616 / 96 / 600 columns and a 66px sub-bar", () => {
        const page = source("pages/EventDetailPage.vue");
        expect(page).toMatch(/grid-template-columns: 616px 600px/);
        expect(page).toMatch(/column-gap: 96px/);
        expect(source("components/event/EventPoster.vue")).toMatch(/height: 66px/);
    });
});

describe("EventDetailPage ticket panel (EBS-32)", () => {
    it("shows the kicker, the dotted date and the four fact rows", async () => {
        const { wrapper } = await mountEvent();
        const panel = wrapper.get(".booking");
        expect(panel.get(".booking-kicker").text()).toBe(`Admit one / ${event1.title}`);
        expect(panel.get(".booking-date").text()).toBe(formatSubBarDate(event1.startsAt));
        const rows = panel
            .findAll(".facts-row")
            .map((r) => `${r.get("dt").text()} ${r.get("dd").text()}`);
        expect(rows).toEqual([
            "Gates 15:00 PHT",
            "Show 18:00 PHT",
            "Venue SMDC FESTIVAL GROUNDS",
            "Age 7 and up",
        ]);
    });

    it("puts the total, then BOOK TICKETS, then the footnote, with no hidden classes", async () => {
        const { wrapper } = await mountEvent();
        const total = wrapper.get(".booking-total").element;
        const button = wrapper.get(".booking-book").element;
        const note = wrapper.get(".booking-note").element;
        const follows = (a, b) =>
            Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        expect(follows(total, button)).toBe(true);
        expect(follows(button, note)).toBe(true);
        expect(wrapper.get(".booking-book").text()).toBe("Book tickets");
        expect(wrapper.get(".booking-book").classes().join(" ")).not.toContain("d-none");
    });

    it("footnote is the exact text in Instrument Sans, not mono, on one line", async () => {
        const { wrapper } = await mountEvent();
        const note = wrapper.get(".booking-note");
        expect(note.text()).toBe("All-in price. You won't be charged yet. Sign in to book.");
        expect(note.classes()).not.toContain("mono");
        const css = source("components/event/BookingPanel.vue");
        const rule = css.match(/\.booking-note \{[^}]*\}/)[0];
        expect(rule).toContain("var(--ah-font-sans)");
        expect(rule).toContain("white-space: nowrap");
    });

    it("CSS holds the Figma sizes: padding 40 / 24, 59px rows, edge-to-edge divider, 56px date", () => {
        const css = source("components/event/BookingPanel.vue");
        expect(css).toMatch(/\.booking \{\s*padding: 40px;/);
        expect(css).toMatch(/\.booking \{\s*padding: 24px;/);
        expect(css).toMatch(/min-height: 59px/);
        expect(css).toMatch(/margin: 40px -40px/);
        expect(css).toMatch(/font: 800 3\.5rem\/1 var\(--ah-font-display\)/);
        expect(css).toMatch(/height: 56px/);
    });

    it("CSS holds the pinned bar sizes: 270px button, 56px high, hairline top", () => {
        const css = source("components/event/MobileBookBar.vue");
        expect(css).toMatch(/flex: 0 0 270px/);
        expect(css).toMatch(/height: 56px/);
        expect(css).toMatch(/border-top: 1px solid var\(--ah-rule\)/);
    });
});

describe("EventDetailPage pinned bar follows the panel button (EBS-32)", () => {
    let observers;
    beforeEach(() => {
        observers = [];
        vi.stubGlobal(
            "IntersectionObserver",
            class {
                constructor(callback) {
                    this.callback = callback;
                    this.targets = [];
                    observers.push(this);
                }
                observe(target) {
                    this.targets.push(target);
                }
                disconnect() {}
            },
        );
    });
    afterEach(() => vi.unstubAllGlobals());

    const show = (observer, isIntersecting) => observer.callback([{ isIntersecting }]);
    // v-show sets display: none. isVisible() needs an attached page, which these tests do not use.
    const hidden = (bar) => (bar.attributes("style") ?? "").includes("display: none");

    it("watches the panel's Book button", async () => {
        const { wrapper } = await mountEvent();
        expect(observers).toHaveLength(1);
        expect(observers[0].targets[0]).toBe(wrapper.get(".booking-book").element);
    });

    it("hides the bar while the panel button is in view, shows it when it is not", async () => {
        const { wrapper } = await mountEvent();
        const bar = wrapper.get(".bookbar");
        show(observers[0], true);
        await flushPromises();
        expect(hidden(bar)).toBe(true);
        show(observers[0], false);
        await flushPromises();
        expect(hidden(bar)).toBe(false);
        expect(bar.text()).toContain("From");
        expect(bar.text()).toContain(formatPrice(2500));
    });

    it("shows the bar when IntersectionObserver is missing", async () => {
        vi.unstubAllGlobals();
        const { wrapper } = await mountEvent();
        expect(hidden(wrapper.get(".bookbar"))).toBe(false);
    });
});

describe("EventDetailPage lower sections (EBS-33)", () => {
    const goodRows = (wrapper) =>
        wrapper
            .get(".event-main .facts")
            .findAll(".facts-row")
            .map((row) => `${row.get("dt").text()} | ${row.get("dd").text()}`);

    it("Lineup shows SB19 as the headliner, then the five names in order", async () => {
        const { wrapper } = await mountEvent();
        const lineup = wrapper.get(".lineup");
        expect(lineup.get("h3").text()).toBe("SB19");
        expect(lineup.findAll("li").map((li) => li.text())).toEqual([
            "Pablo",
            "Josh",
            "Stell",
            "Ken",
            "Justin",
        ]);
        expect(lineup.get(".lineup-note").text()).toBe("Special guests to be announced");
        expect(wrapper.text()).not.toContain("Gloc-9");
    });

    it("an event without a lineup falls back to its acts", async () => {
        const { wrapper } = await mountEvent("2");
        const event2 = mockEvents.find((e) => e.id === "2");
        expect(event2.lineup).toBeUndefined();
        expect(wrapper.get(".lineup h3").text()).toBe(event2.acts[0]);
        expect(wrapper.findAll(".lineup li").map((li) => li.text())).toEqual(event2.acts.slice(1));
    });

    it("Good to know has the six Figma rows in order and no From row", async () => {
        const { wrapper } = await mountEvent();
        expect(goodRows(wrapper)).toEqual([
            "Age | 7 and up",
            "Gates | 15:00 PHT · Show 18:00",
            "Weather | Open-air · No umbrellas",
            "Photos | No pro cameras",
            "Policy | Paid: ask organiser",
            "Access | PWD lane at Gate 2",
        ]);
        expect(wrapper.get(".event-main .facts").text()).not.toContain("From");
    });

    it("the Good to know values are short enough to stay on one line at 390", () => {
        for (const event of mockEvents) {
            for (const fact of event.goodToKnow ?? []) {
                expect(fact.value.length, `${event.id} ${fact.label}`).toBeLessThanOrEqual(24);
            }
        }
        const css = source("components/event/EventFacts.vue");
        expect(css.match(/\.facts-value \{[^}]*\}/)[0]).toContain("white-space: nowrap");
    });

    it("Compare VIP and GA sits under About and opens the VIP page", async () => {
        const { wrapper, router } = await mountEvent();
        const about = wrapper.findAll("section").find((s) => s.text().includes("About /"));
        const link = about.get("a.event-compare");
        expect(link.text()).toBe("Compare VIP and GA");
        expect(link.attributes("href")).toBe("/events/1/vip");
        await link.trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("VipEvent");
    });

    it("there is no VIP experiences link, and no ghost link after the panel", async () => {
        const { wrapper } = await mountEvent();
        expect(wrapper.text()).not.toContain("VIP experiences");
        expect(wrapper.find(".event-vip").exists()).toBe(false);
        expect(source("pages/EventDetailPage.vue")).not.toContain("event-vip");
        const side = wrapper.get(".event-side").element;
        expect(side.children).toHaveLength(1);
        expect(side.children[0].tagName).not.toBe("A");
    });

    it("an event without a VIP tier has no compare link", async () => {
        const { wrapper } = await mountEvent("3");
        expect(wrapper.text()).not.toContain("Compare VIP");
        expect(wrapper.find(".event-compare").exists()).toBe(false);
    });

    it("a cancelled event has no compare link", async () => {
        const { wrapper } = await mountEvent("9");
        expect(wrapper.find(".event-compare").exists()).toBe(false);
    });

    it("FAQ: first question open with the exact answer, the others closed", async () => {
        const { wrapper } = await mountEvent();
        const rows = wrapper.findAll(".faq-item");
        expect(rows.map((row) => row.element.open)).toEqual([true, false, false]);
        expect(rows[0].get(".faq-a").text()).toBe(
            "Yes. Bring a poncho; umbrellas are not allowed inside.",
        );
    });

    it("FAQ sits below the grid, outside the left column, and Getting here follows it", async () => {
        const { wrapper } = await mountEvent();
        const main = wrapper.get(".event-main").element;
        const faq = wrapper.get(".event-faq").element;
        const band = wrapper.get(".getting-here").element;
        expect(main.contains(faq)).toBe(false);
        expect(wrapper.get(".event-body").element.contains(faq)).toBe(false);
        expect(main.contains(band)).toBe(false);
        expect(faq.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("Getting here band shows the venue, the detail and two mock links", async () => {
        const { wrapper } = await mountEvent();
        const band = wrapper.get(".getting-here");
        expect(band.get(".getting-here-name").text()).toBe("SMDC Festival Grounds");
        expect(band.get(".getting-here-detail").text()).toBe(
            "Aseana City, Parañaque City · Shuttle from SM Mall of Asia",
        );
        expect(band.findAll(".getting-here-links a").map((a) => a.text())).toEqual([
            "Show map",
            "Add to calendar",
        ]);
    });

    it("an event with no venue detail shows its address in the band", async () => {
        const { wrapper } = await mountEvent("2");
        const event2 = mockEvents.find((e) => e.id === "2");
        expect(wrapper.get(".getting-here-name").text()).toBe(event2.venue);
        expect(wrapper.get(".getting-here-detail").text()).toBe(event2.venueAddress);
    });

    it("CSS: the lower sections sit on the footer with no space under the page", () => {
        const css = source("pages/EventDetailPage.vue");
        expect(css).toMatch(/\.event-page \{\s*padding: 0;/);
        expect(css).toMatch(/\.event-here \{[^}]*margin-bottom: -1px/);
    });
});

describe("EventDetailPage link to a section (EBS-41)", () => {
    async function openWithHash(hash) {
        const { pinia, router } = await createTestApp();
        router.push(`/events/1${hash}`);
        await router.isReady();
        const scroll = vi.fn();
        const original = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = function () {
            scroll(this.id);
        };
        const wrapper = mount(EventDetailPage, {
            global: { plugins: [pinia, router] },
            attachTo: document.body,
        });
        mounted.push(wrapper);
        // The section is not there yet: the page is still loading.
        expect(document.getElementById("getting-here")).toBeNull();
        expect(scroll).not.toHaveBeenCalled();
        await flushPromises();
        Element.prototype.scrollIntoView = original;
        return scroll;
    }

    it("scrolls to #getting-here once the event has loaded", async () => {
        const scroll = await openWithHash("#getting-here");
        expect(document.getElementById("getting-here")).not.toBeNull();
        expect(scroll).toHaveBeenCalledTimes(1);
        expect(scroll).toHaveBeenCalledWith("getting-here");
    });

    it("does not scroll when there is no hash", async () => {
        expect(await openWithHash("")).not.toHaveBeenCalled();
    });

    it("does not scroll for a hash that is not on the page", async () => {
        const scroll = await openWithHash("#nowhere");
        expect(scroll).not.toHaveBeenCalled();
    });
});
