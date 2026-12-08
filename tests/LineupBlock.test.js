import { mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import LineupBlock from "../src/mods/events/components/LineupBlock.vue";

const members = ["Pablo", "Josh", "Stell", "Ken", "Justin"];
const props = { headliner: "SB19", members, note: "Special guests to be announced" };
const css = readFileSync(
    join(import.meta.dirname, "../src/mods/events/components/LineupBlock.vue"),
    "utf8",
);

describe("LineupBlock", () => {
    it("shows the label, then the headliner as an h3 in the solid display type", () => {
        const wrapper = mount(LineupBlock, { props });
        expect(wrapper.get("h2.label").text()).toBe("Lineup /");
        const headliner = wrapper.get("h3");
        expect(headliner.text()).toBe("SB19");
        expect(headliner.classes()).toContain("display");
        expect(headliner.classes()).not.toContain("hollow");
    });

    it("lists the names in order", () => {
        const wrapper = mount(LineupBlock, { props });
        expect(wrapper.findAll("li").map((li) => li.text())).toEqual(members);
    });

    it("draws a square after every name but the last (N-1 separators, in CSS)", () => {
        expect(css).toMatch(/\.lineup-name:not\(:last-child\)::after/);
        expect(css).toMatch(/width: 6px;\s*height: 6px;/);
        // Figma draws the squares in signal red (#FF3355), not the darker primary.
        expect(css).toMatch(/::after \{[^}]*background: var\(--ah-signal\);/);
        expect(css).not.toContain("--ah-primary");
        // No separator text sits in the markup, so a screen reader hears only the names.
        const wrapper = mount(LineupBlock, { props });
        expect(wrapper.get("ul").text()).toBe(members.join(""));
    });

    it("shows the note, and leaves it out when empty", () => {
        expect(mount(LineupBlock, { props }).get(".lineup-note").text()).toBe(
            "Special guests to be announced",
        );
        const wrapper = mount(LineupBlock, { props: { ...props, note: "" } });
        expect(wrapper.find(".lineup-note").exists()).toBe(false);
    });

    it("renders nothing without data", () => {
        const wrapper = mount(LineupBlock, { props: { headliner: "", members: [] } });
        expect(wrapper.find("section").exists()).toBe(false);
        expect(wrapper.text()).toBe("");
    });

    it("works with a headliner only, or names only", () => {
        const solo = mount(LineupBlock, { props: { headliner: "BINI" } });
        expect(solo.get("h3").text()).toBe("BINI");
        expect(solo.find("ul").exists()).toBe(false);
        const names = mount(LineupBlock, { props: { members: ["A", "B"] } });
        expect(names.find("h3").exists()).toBe(false);
        expect(names.findAll("li")).toHaveLength(2);
    });

    it("CSS holds the Figma sizes: 96 / 48 desktop, 48 / 24 at phone width", () => {
        const [desktop, phone] = css.split("@media (max-width: 767.98px)");
        expect(desktop).toMatch(/font-size: 6rem/);
        expect(desktop).toMatch(/\.lineup-names \{[^}]*font-size: 3rem/);
        expect(desktop).toContain("var(--ah-font-display)");
        expect(phone).toMatch(/\.lineup-headliner \{[^}]*font-size: 3rem/);
        expect(phone).toMatch(/\.lineup-names \{[^}]*font-size: 1\.5rem/);
        expect(phone).toContain("var(--ah-font-sans)");
    });
});
