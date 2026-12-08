import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "../src");
const css = readFileSync(join(root, "styles/amplified-hollow.css"), "utf8");
const read = (file) => readFileSync(join(root, file), "utf8");

const rule = (selector) => {
    const start = css.indexOf(`\n${selector} {`);
    expect(start, selector).toBeGreaterThan(-1);
    return css.slice(start, css.indexOf("}", start));
};

// Cheap guards on the wide-screen page container (EBS-49). jsdom cannot check real pixels;
// scripts/check-wide.mjs measures them in a browser.
describe("wide-screen page container", () => {
    it("--ah-edge is the margin, growing past a centred 1920px column", () => {
        expect(css).toMatch(
            /--ah-edge: max\(var\(--ah-margin\), calc\(\(100vw - 1920px\) \/ 2\)\);/,
        );
        // 64px up to 1440 and 24px on a phone stay as they were.
        expect(css).toMatch(/--ah-margin: 64px;/);
        expect(css).toMatch(/@media \(max-width: 767\.98px\) \{\s*:root \{\s*--ah-margin: 24px;/);
    });

    it(".page, the nav bar and the footer pad their contents with --ah-edge", () => {
        expect(css).toMatch(/\n\.page \{\s*padding: 0 var\(--ah-edge\);/);
        expect(rule(".ah-nav")).toMatch(/--bs-navbar-padding-x: var\(--ah-edge\)/);
        expect(rule(".ah-footer")).toMatch(/padding: 122px var\(--ah-edge\) 64px/);
    });

    it("the admin pages keep their own padding", () => {
        expect(css).toMatch(/\.page\.page-admin \{\s*padding: 0;/);
    });

    it("no component breaks out of the page with the plain margin any more", () => {
        const files = [];
        const walk = (dir) => {
            for (const entry of readdirSync(dir, { withFileTypes: true })) {
                const path = join(dir, entry.name);
                if (entry.isDirectory()) walk(path);
                else if (/\.(vue|css)$/.test(entry.name)) files.push(path);
            }
        };
        walk(root);
        const offenders = files.filter((file) =>
            /calc\(-1 \* var\(--ah-margin\)\)|calc\(var\(--ah-margin\) \* -1\)/.test(
                readFileSync(file, "utf8"),
            ),
        );
        expect(offenders).toEqual([]);
    });

    it("the wide grids: Home This week 4 columns from 1440, Tonight 2, Events and cancelled 3", () => {
        expect(read("pages/public/HomePage.vue")).toMatch(
            /min-width: 1440px\) \{[\s\S]*?\.home-tonight \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[\s\S]*?\.home-week \{\s*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/,
        );
        expect(read("pages/public/EventsPage.vue")).toMatch(
            /min-width: 1104px\) \{\s*\.events-grid \{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/,
        );
        expect(read("mods/events/components/CancelledBlock.vue")).toMatch(
            /min-width: 1104px\) \{\s*\.cancelled-grid \{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/,
        );
    });

    it("Home This week is 4 columns at 1440 (4 cards of 304px, 32px gaps)", () => {
        const home = read("pages/public/HomePage.vue");
        expect(home).toMatch(/min-width: 1440px\) \{[\s\S]*?repeat\(4, minmax\(0, 1fr\)\)/);
        expect(home).toMatch(/max-width: 1439\.98px\) \{\s*\.home-week > :nth-child\(n \+ 4\)/);
        // 1440 wide minus 2 x 64px margins, 3 gaps of 32px, 4 columns.
        expect((1440 - 128 - 3 * 32) / 4).toBe(304);
        // The Events listing is not touched: still 3 columns.
        expect(read("pages/public/EventsPage.vue")).toMatch(/repeat\(3, minmax\(0, 1fr\)\)/);
    });

    it("the Tonight photo is 60% of its card, 3:2, and wider than a This week photo", () => {
        const card = read("mods/events/components/EventCard.vue");
        expect(card).toMatch(
            /min-width: 1440px\) \{\s*\.event-card--horizontal \.event-card-photo \{\s*width: 60%;/,
        );
        expect(card).toMatch(/:deep\(\.photo\) \{\s*aspect-ratio: 3 \/ 2 !important;/);
        // Same maths as the CSS: column = width - 2 x edge, edge = max(64, (width - 1920) / 2).
        const edge = (w) => Math.max(64, (w - 1920) / 2);
        for (const [w, tonightPhoto, weekPhoto] of [
            [1440, 384, 304],
            [1920, 528, 424],
            [2560, 566.4, 456],
        ]) {
            const column = w - 2 * edge(w);
            const tonight = 0.6 * ((column - 32) / 2);
            const week = (column - 3 * 32) / 4;
            expect(tonight).toBeCloseTo(tonightPhoto, 1);
            expect(week).toBeCloseTo(weekPhoto, 1);
            // Both photos are 3:2-ish, so wider also means taller.
            expect(tonight).toBeGreaterThan(week);
        }
    });

    it("the wide images: hero 1920x800, pick of the week 1920x760", () => {
        expect(read("mods/events/components/HomeHero.vue")).toMatch(
            /aspect-ratio: 1920 \/ 800 !important/,
        );
        expect(read("mods/events/components/PickOfWeek.vue")).toMatch(
            /aspect-ratio: 1920 \/ 760 !important/,
        );
    });

    it("the Events pick spans two of the three card columns and its text starts on the third", () => {
        expect(read("mods/events/components/FeaturedPick.vue")).toMatch(
            /min-width: 1920px\) \{[\s\S]*?repeat\(3, minmax\(0, 1fr\)\)[\s\S]*?grid-column: 1 \/ span 2;[\s\S]*?grid-column: 3;/,
        );
    });

    it("the two-part blocks are centred above 1440 and left as they are at 1440", () => {
        for (const [file, selector] of [
            ["pages/public/EventDetailPage.vue", ".event-body"],
            ["pages/account/CheckoutPage.vue", ".checkout-grid"],
            ["pages/public/VipTicketsPage.vue", ".vip-tickets-body"],
            ["pages/account/EnquiryPage.vue", ".enquiry-grid"],
            ["pages/account/BookingDetailPage.vue", ".booking-detail-body"],
        ]) {
            expect(read(file), file).toMatch(
                new RegExp(
                    `@media \\(min-width: 1441px\\) \\{\\s*\\${selector} \\{[^}]*justify-content: center;`,
                ),
            );
        }
        expect(css).toMatch(
            /@media \(min-width: 1441px\) \{\s*\.account-layout \{\s*justify-content: center;/,
        );
    });
});
