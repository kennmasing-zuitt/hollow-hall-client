import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync(join(import.meta.dirname, "../src/styles/amplified-hollow.css"), "utf8");

const rule = (selector) => {
    const start = css.indexOf(`\n${selector} {`);
    expect(start, selector).toBeGreaterThan(-1);
    return css.slice(start, css.indexOf("}", start));
};

// Cheap guards on the shared styles. jsdom cannot check real pixels.
describe("shared styles", () => {
    it("page-title is solid white with no stroke", () => {
        const r = rule(".page-title");
        expect(r).toMatch(/color: var\(--ah-white\)/);
        expect(r).toMatch(/font-size: 3rem/);
        expect(r).toMatch(/-webkit-text-stroke: 0/);
    });

    it("btn-outline is 56px with a bone border and a haze hover, never red", () => {
        const r = rule(".btn-outline");
        expect(r).toMatch(/height: 56px/);
        expect(r).toMatch(/--bs-btn-border-color: var\(--ah-bone\)/);
        expect(r).toMatch(/--bs-btn-hover-bg: var\(--ah-haze\)/);
        expect(r).not.toMatch(/signal|primary/);
    });

    it("text-link arrow slides 8px on hover", () => {
        expect(css).toMatch(
            /\.text-link:hover \.text-link__arrow \{\s*transform: translateX\(8px\)/,
        );
    });

    it("chip-pick is a bone tag with ink text", () => {
        const r = rule(".chip-pick");
        expect(r).toMatch(/background: var\(--ah-bone\)/);
        expect(r).toMatch(/color: var\(--ah-ink\)/);
    });

    it("check box is a 20px square with a 1px rule border", () => {
        const r = rule(".check__box");
        expect(r).toMatch(/width: 20px/);
        expect(r).toMatch(/height: 20px/);
        expect(r).toMatch(/border: 1px solid var\(--ah-rule\)/);
    });
});
