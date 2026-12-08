import { mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import GettingHereBand from "../src/mods/events/components/GettingHereBand.vue";

const props = {
    name: "SMDC Festival Grounds",
    detail: "Aseana City, Parañaque City · Shuttle from SM Mall of Asia",
};
const source = readFileSync(
    join(import.meta.dirname, "../src/mods/events/components/GettingHereBand.vue"),
    "utf8",
);

describe("GettingHereBand", () => {
    it("shows the label, the venue name and the detail", () => {
        const wrapper = mount(GettingHereBand, { props });
        expect(wrapper.get("h2.label").text()).toBe("Getting here /");
        expect(wrapper.get(".getting-here-name").text()).toBe(props.name);
        expect(wrapper.get(".getting-here-detail").text()).toBe(props.detail);
        expect(wrapper.get(".getting-here-detail").classes()).toContain("mono");
    });

    it("leaves out the detail when there is none", () => {
        const wrapper = mount(GettingHereBand, { props: { name: props.name } });
        expect(wrapper.find(".getting-here-detail").exists()).toBe(false);
    });

    it("has Show map and Add to calendar links, both in one container", () => {
        const wrapper = mount(GettingHereBand, { props });
        const links = wrapper.findAll(".getting-here-links a");
        expect(links.map((a) => a.text())).toEqual(["Show map", "Add to calendar"]);
        for (const link of links) expect(link.find(".text-link__arrow").exists()).toBe(true);
    });

    it("the links are mock: a click does not navigate", async () => {
        const wrapper = mount(GettingHereBand, { props });
        for (const link of wrapper.findAll(".getting-here-links a")) {
            expect(link.attributes("href")).toBe("#");
            const click = new MouseEvent("click", { bubbles: true, cancelable: true });
            link.element.dispatchEvent(click);
            expect(click.defaultPrevented).toBe(true);
        }
        expect(source).toContain("TODO(EBS-33)");
    });

    it("real links are left alone", () => {
        const wrapper = mount(GettingHereBand, {
            props: { ...props, mapHref: "#map" },
        });
        const link = wrapper.findAll(".getting-here-links a")[0];
        const click = new MouseEvent("click", { bubbles: true, cancelable: true });
        link.element.dispatchEvent(click);
        expect(click.defaultPrevented).toBe(false);
    });

    it("CSS: stage colour, full bleed, 1px rule below, links on one row at phone width", () => {
        expect(source).toMatch(/background: var\(--ah-stage\)/);
        expect(source).toMatch(/margin: 0 calc\(-1 \* var\(--ah-edge\)\)/);
        expect(source).toMatch(/border-bottom: 1px solid var\(--ah-rule\)/);
        const phone = source.split("@media (max-width: 767.98px)")[1];
        expect(phone).toMatch(/flex-direction: column/);
        expect(phone).toMatch(/\.getting-here-links \{[^}]*flex-wrap: wrap/);
    });
});
