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
import { formatPrice, formatSubBarDate, formatTime } from "../src/utils/format.js";
import { mountAt, resetEnvironment } from "./helpers.js";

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

    it("shows acts, description, venue and facts as text, with gates and show in PHT", async () => {
        const { wrapper } = await mountEvent();
        const text = wrapper.text();
        for (const act of event1.acts) expect(text).toContain(act);
        expect(text).toContain(event1.description);
        expect(text).toContain(event1.venue);
        expect(text).toContain(event1.venueAddress);
        expect(text).toContain(event1.ageLimit);
        // Literal PHT times: the mock dates are +08:00, so these hold in any time zone.
        expect(formatTime(event1.doorsAt)).toBe("15:00 PHT");
        expect(formatTime(event1.startsAt)).toBe("18:00 PHT");
        const facts = wrapper.get(".booking-facts").text();
        expect(facts).toContain("15:00 PHT");
        expect(facts).toContain("18:00 PHT");
        for (const fact of event1.goodToKnow) expect(text).toContain(fact.value);
    });

    it("lists every tier with its name, price and availability", async () => {
        const { wrapper } = await mountEvent();
        const rows = wrapper.findAll(".tier");
        expect(rows).toHaveLength(event1.tiers.length);
        expect(wrapper.text()).toContain(formatPrice(2500));
        expect(wrapper.text()).toContain("240 left");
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

describe("EventDetailPage choosing tickets", () => {
    it("starts on the first tier on sale with 1 ticket and the right total", async () => {
        const { wrapper } = await mountEvent();
        expect(wrapper.get("input[type=radio]:checked").element.value).toBe("vip");
        expect(wrapper.get("[data-test=panel-total]").text()).toBe(formatPrice(6500));
    });

    it("picking another tier and a quantity updates the total in the panel and the bar", async () => {
        const { wrapper } = await mountEvent();
        await wrapper.get("input[value=ga]").setValue(true);
        const plus = wrapper.get("[aria-label='More tickets']");
        await plus.trigger("click");
        await plus.trigger("click");
        expect(wrapper.get("output").text()).toBe("3");
        const total = formatPrice(2500 * 3);
        expect(wrapper.get("[data-test=panel-total]").text()).toBe(total);
        expect(wrapper.get(".bookbar").text()).toContain(total);
        expect(wrapper.get(".bookbar").text()).toContain("Total");
    });

    it("does not let the quantity pass the tickets left", async () => {
        const { wrapper } = await mountEvent();
        await wrapper.get("input[value=vip]").setValue(true); // VIP, 12 left: max 6
        for (let i = 0; i < 8; i++)
            await wrapper.get("[aria-label='More tickets']").trigger("click");
        expect(wrapper.get("output").text()).toBe("6");
        expect(wrapper.get("[aria-label='More tickets']").attributes("disabled")).toBeDefined();
    });

    it("sold-out and on-request tiers cannot be chosen", async () => {
        const { wrapper } = await mountEvent();
        const gold = wrapper.findAll(".tier")[2].get("input");
        expect(gold.attributes("disabled")).toBeDefined();
        expect(wrapper.find(".tier--request input").exists()).toBe(false);
    });

    it("has a pinned bar for phones with the total and a Book button", async () => {
        const { wrapper } = await mountEvent();
        const bar = wrapper.get(".bookbar");
        expect(bar.classes()).toContain("d-md-none");
        expect(bar.text()).toContain(formatPrice(6500));
        // Only one red button is shown at a time: the panel's own button hides below md.
        expect(wrapper.get(".booking-book").classes()).toContain("d-none");
        expect(wrapper.get(".booking-book").classes()).toContain("d-md-flex");
    });
});

describe("EventDetailPage ticket tiers", () => {
    it("lists event 1 tiers in the order the administrator set", async () => {
        const { wrapper } = await mountEvent("1");
        const names = wrapper.findAll(".tier .tier-name").map((n) => n.text());
        expect(names).toEqual([
            "VIP standing",
            "General admission",
            "Gold",
            "VIP lounge",
            "Skybox",
        ]);
    });

    it("event 2 VIP is not on sale yet: shows the date and cannot be picked", async () => {
        const { wrapper } = await mountEvent("2");
        const rows = wrapper.findAll(".tier");
        const ga = rows.find((r) => r.text().includes("General admission"));
        const vip = rows.find((r) => r.text().includes("VIP"));
        expect(ga.text()).toContain("Sales end");
        expect(vip.text()).toContain("Sales open");
        expect(vip.get("input").attributes("disabled")).toBeDefined();
        expect(wrapper.get("input[type=radio]:checked").element.value).toBe("ga");
    });
});

describe("EventDetailPage Book", () => {
    async function pickTwo(wrapper) {
        await wrapper.get("[aria-label='More tickets']").trigger("click");
    }

    it("a signed-in user goes to checkout with the tier and quantity", async () => {
        const { wrapper, router, pinia } = await mountEvent("1", { guard: true });
        await useAuthStore(pinia).signIn({ email: mockUsers[0].email, password: MOCK_PASSWORD });
        await pickTwo(wrapper);
        await wrapper.get(".booking-book").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe("/events/1/checkout?tier=vip&qty=2");
    });

    it("the bar's Book button does the same", async () => {
        const { wrapper, router, pinia } = await mountEvent("1", { guard: true });
        await useAuthStore(pinia).signIn({ email: mockUsers[0].email, password: MOCK_PASSWORD });
        await pickTwo(wrapper);
        await wrapper.get(".bookbar button").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe("/events/1/checkout?tier=vip&qty=2");
    });

    it("a guest goes to Sign in first, with the checkout link to come back to", async () => {
        const { wrapper, router } = await mountEvent("1", { guard: true });
        await pickTwo(wrapper);
        await wrapper.get(".booking-book").trigger("click");
        await flushPromises();
        const route = router.currentRoute.value;
        expect(route.name).toBe("SignIn");
        expect(route.query.redirect).toBe("/events/1/checkout?tier=vip&qty=2");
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
