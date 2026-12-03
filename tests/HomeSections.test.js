import { flushPromises } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import HomePage from "../src/pages/HomePage.vue";
import { mountAt, resetEnvironment } from "./helpers.js";

const source = (file) => readFileSync(join(import.meta.dirname, "../src", file), "utf8");
const heroSource = source("components/home/HomeHero.vue");
const homeSource = source("pages/HomePage.vue");
const pickSource = source("components/home/PickOfWeek.vue");

beforeEach(resetEnvironment);

let mounted = [];
afterEach(() => {
    mounted.forEach((wrapper) => wrapper.unmount());
    mounted = [];
});

async function mountHome() {
    const result = await mountAt(HomePage, "/");
    mounted.push(result.wrapper);
    await flushPromises();
    return result.wrapper;
}

const flat = (text) => text.replace(/\s+/g, " ").trim();

describe("Home hero (EBS-29)", () => {
    it("sets the title hollow on two lines, split near the middle", async () => {
        const wrapper = await mountHome();
        const title = wrapper.get(".hero h1");
        expect(title.classes()).toContain("hollow");
        expect(title.findAll(".hero-line").map((line) => line.text())).toEqual([
            "WAKAS AT",
            "SIMULA",
        ]);
        expect(title.text()).toBe("WAKAS AT SIMULA");
    });

    it("labels the photo with the tagline, inside the image box", async () => {
        const wrapper = await mountHome();
        const label = wrapper.get(".hero-media .hero-label");
        expect(label.text()).toBe("Featured · The trilogy finale /");
    });

    it("has stat labels Date, Gates, From, Venue and no Doors", async () => {
        const wrapper = await mountHome();
        const labels = wrapper.findAll(".hero-stats .stat-block .label").map((el) => el.text());
        expect(labels).toEqual(["Date", "Gates", "From", "Venue"]);
        expect(wrapper.get(".hero").text()).not.toMatch(/doors/i);
    });

    it("sets the venue in sentence-case sans, without the city", async () => {
        const wrapper = await mountHome();
        const venue = wrapper.findAll(".hero-stats .stat-value").at(-1);
        expect(venue.classes()).toContain("stat-value--quiet");
        expect(venue.text()).toBe("SMDC Festival Grounds");
        expect(source("components/StatBlock.vue")).toMatch(
            /\.stat-value--quiet \{[^}]*Instrument|\.stat-value--quiet \{[^}]*--ah-font-sans/,
        );
    });

    it("orders the strip: stats, in-flow book button, then the category chips", async () => {
        const wrapper = await mountHome();
        const html = wrapper.html();
        const at = (selector) => html.indexOf(selector);
        expect(at("hero-stats")).toBeGreaterThan(-1);
        expect(at("hero-book")).toBeGreaterThan(at("hero-stats"));
        expect(at("home-chips")).toBeGreaterThan(at("hero-book"));
    });

    it("never pins the book button to the bottom of the screen", () => {
        expect(heroSource).not.toMatch(/position:\s*fixed/);
        expect(homeSource).not.toMatch(/position:\s*fixed/);
    });

    it("draws a hairline under the strip and a 1312x520 / 342x400 photo", () => {
        expect(heroSource).toMatch(/\.hero-strip \{[^}]*border-bottom: 1px solid var\(--ah-rule\)/);
        expect(heroSource).toContain('ratio="1312 / 520"');
        expect(heroSource).toMatch(/aspect-ratio: 342 \/ 400/);
    });
});

describe("Home chips, Tonight and This week on a phone (EBS-29)", () => {
    it("scrolls the chips in one row", () => {
        expect(homeSource).toMatch(/\.home-chips \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto/);
    });

    it("turns Tonight and This week into scroll-snap rows of 280px cards", () => {
        expect(homeSource).toMatch(/scroll-snap-type: x mandatory/);
        expect(homeSource).toMatch(/\.home-week > \* \{[^}]*width: 280px/);
        expect(homeSource).toMatch(/\.home-tonight,\s*\.home-week \{[^}]*display: flex/);
    });

    it("shows three This week cards, each with one chip on the image", async () => {
        const wrapper = await mountHome();
        const cards = wrapper.findAll(".home-week .event-card");
        expect(cards).toHaveLength(3);
        for (const card of cards) expect(card.findAll(".photo .chip")).toHaveLength(1);
    });
});

describe("Home pick of the week (EBS-29)", () => {
    it("has the bone tag, a solid title and the long arrow", async () => {
        const wrapper = await mountHome();
        const pick = wrapper.get(".pick");
        expect(pick.get(".chip-pick").text()).toBe("Pick of the week");
        expect(pick.get(".pick-title").classes()).not.toContain("hollow");
        expect(pick.find(".pick-arrow").exists()).toBe(true);
        expect(pick.get(".photo-credit").text()).toMatch(/photo/i);
    });

    it("puts the tag, the title and the arrow before the strip", async () => {
        const wrapper = await mountHome();
        const kids = [...wrapper.get(".pick").element.children];
        expect(kids[0].classList.contains("photo")).toBe(true);
        expect(kids[1].classList.contains("pick-meta")).toBe(true);
        expect(wrapper.get(".photo .pick-head").element.children[0].className).toContain(
            "chip-pick",
        );
    });

    it("lists date, venue, price and See event in the strip", async () => {
        const wrapper = await mountHome();
        const meta = wrapper.get(".pick-meta");
        expect(meta.get(".pick-date").classes()).toContain("mono");
        expect(meta.get(".pick-venue").text()).toBe("Philippine Arena, Bulacan");
        expect(meta.get(".pick-venue").classes()).not.toContain("mono");
        expect(meta.get(".pick-price").classes()).toContain("mono");
        expect(flat(meta.get(".pick-price").text())).toBe("From ₱3,500");
        expect(meta.get(".pick-more").text()).toBe("See event");
        expect(meta.get(".pick-more .text-link__arrow").exists()).toBe(true);
    });

    it("is 656px tall on desktop, 342x300 on a phone, with 80px above it", () => {
        expect(pickSource).toContain('ratio="1312 / 656"');
        expect(pickSource).toMatch(/aspect-ratio: 342 \/ 300/);
        expect(homeSource).toMatch(/\.home-section \{\s*margin-top: 80px/);
    });
});

describe("Home Later this month (EBS-29)", () => {
    it("shows exactly 3 compact rows with a venue line and tag", async () => {
        const wrapper = await mountHome();
        const rows = wrapper.findAll(".home .event-row");
        expect(rows).toHaveLength(3);
        for (const row of rows) expect(row.classes()).toContain("event-row--compact");
        // Manila Music Fest (cancelled) moved into This week for the Events list frame (EBS-30).
        expect(rows.map((row) => flat(row.get(".event-row-venue").text()))).toEqual([
            "The Basement · Standing",
            "Main Hall · Seated",
            "The Basement, Manila",
        ]);
        expect(rows.map((row) => row.get(".event-row-name").text())).toEqual([
            "Hollow Sessions 05",
            "Comedy Manila: Big Room",
            "Hollow Sessions 06",
        ]);
    });

    it("shows price, few left and no sold-out chip in the right column", async () => {
        const wrapper = await mountHome();
        const later = wrapper.findAll(".home .event-row");
        expect(later.map((row) => flat(row.get(".event-row-status").text()))).toEqual([
            "₱800Few left",
            "₱1,200",
            "₱300",
        ]);
        expect(wrapper.get("#h-later").element.parentElement.querySelector(".chip-sold-out")).toBe(
            null,
        );
    });

    it("sets the date as a short day over the clock time", async () => {
        const wrapper = await mountHome();
        for (const row of wrapper.findAll(".home .event-row")) {
            expect(row.get(".event-row-day").text()).toMatch(/^[A-Z]{3} \d{1,2}$/);
            expect(row.get(".event-row-clock").text()).toMatch(/^\d\d:\d\d$/);
        }
    });

    it("has no cancelled row with the current seed (the cancelled event is in This week)", async () => {
        const wrapper = await mountHome();
        for (const row of wrapper.findAll(".home .event-row")) {
            expect(row.classes()).not.toContain("is-cancelled");
        }
    });

    it("reads THIS MONTH / and ALL → on a phone through CSS-hidden spans", async () => {
        const wrapper = await mountHome();
        const head = wrapper.get("#h-later");
        expect(head.get(".home-wide").text()).toBe("Later this month");
        expect(head.get(".home-narrow").text()).toBe("This month");
        const all = wrapper.get("#h-later").element.parentElement.querySelector(".home-all");
        expect(flat(all.textContent)).toBe("All events →");
        expect(all.querySelector(".home-wide").textContent.trim()).toBe("events");
    });
});
