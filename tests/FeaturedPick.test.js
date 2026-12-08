import { mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import FeaturedPick from "../src/mods/events/components/FeaturedPick.vue";
import { mockEvents } from "../src/mocks/events.js";
import { createTestApp } from "./helpers.js";

const source = readFileSync(
    join(import.meta.dirname, "../src/mods/events/components/FeaturedPick.vue"),
    "utf8",
);
const bini = { ...mockEvents.find((event) => event.id === "2"), pick: true };
let wrapper;

afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
});

async function mountPick(event = bini) {
    const { router, pinia } = await createTestApp();
    wrapper = mount(FeaturedPick, {
        props: { event },
        global: { plugins: [pinia, router] },
    });
    return wrapper;
}

describe("FeaturedPick (EBS-30)", () => {
    it("renders the photo, then FEATURED /, date, title, venue, note and SEE EVENT in order", async () => {
        await mountPick();
        expect(wrapper.element.firstElementChild.classList.contains("featured-photo")).toBe(true);
        const text = wrapper.get(".featured-text").element;
        expect([...text.children].map((child) => child.tagName)).toEqual([
            "DIV",
            "TIME",
            "H2",
            "DIV",
            "P",
            "SPAN",
        ]);
        expect([...text.children].map((child) => child.classList[0])).toEqual([
            "label",
            "mono",
            "display",
            "featured-venue",
            "featured-note",
            "text-link",
        ]);
        expect(wrapper.get(".featured-label").text()).toBe("Featured /");
        expect(wrapper.get(".featured-more").text()).toContain("See event");
        expect(wrapper.attributes("href")).toBe("/events/2");
    });

    it("has a solid h2 title with the display class, outside the photo", async () => {
        await mountPick();
        const title = wrapper.get("h2");
        expect(title.classes()).toContain("display");
        expect(title.classes()).not.toContain("hollow");
        expect(title.text()).toBe("BINI");
        expect(wrapper.get(".photo").element.contains(title.element)).toBe(false);
        expect(source).toMatch(/\.featured-title \{[^}]*font-size: 48px/);
        expect(source).toMatch(/font: 400 1\.5rem\/1\.2 var\(--ah-font-sans\)/);
    });

    it("reads the note exactly, in one node for both layouts", async () => {
        await mountPick();
        const notes = wrapper.findAll(".featured-note");
        expect(notes).toHaveLength(1);
        expect(notes[0].text()).toBe("Picked by the Hollow Hall team. Not a paid placement.");
    });

    it("has the bone pick chip and the dark price chip, and no red chip", async () => {
        await mountPick();
        expect(wrapper.get(".chip-pick").text()).toBe("Pick of the week");
        expect(wrapper.get(".chip-price").text()).toBe("FROM ₱3,500");
        expect(wrapper.findAll(".chip")).toHaveLength(2);
        for (const chip of wrapper.findAll(".chip")) {
            expect(
                chip.classes().some((name) => name === "chip-pick" || name === "chip-price"),
            ).toBe(true);
        }
    });

    it("still shows the price chip when few tickets are left", async () => {
        const tight = {
            ...bini,
            fewLeft: true,
            tiers: bini.tiers.map((tier) => ({ ...tier, remaining: 3 })),
        };
        await mountPick(tight);
        expect(wrapper.get(".chip-price").text()).toBe("FROM ₱3,500");
        expect(wrapper.text()).not.toContain("FEW LEFT");
    });

    it("uses the faded photo at 3 / 2 with no overlay or gradient", async () => {
        await mountPick();
        const photo = wrapper.get(".photo");
        expect(photo.classes()).toContain("photo--faded");
        expect(photo.attributes("style")).toContain("aspect-ratio: 3 / 2");
        expect(wrapper.find(".photo-layer").exists()).toBe(false);
        expect(source).not.toMatch(/gradient|overlay/i);
        expect(source).toMatch(/grid-template-columns: repeat\(12, 1fr\)/);
        expect(source).toMatch(/grid-column: 1 \/ span 8/);
        expect(source).toMatch(/grid-column: 9 \/ span 4/);
        expect(source).toMatch(/align-items: center/);
    });
});
