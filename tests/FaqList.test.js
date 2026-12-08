import { mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import FaqList from "../src/mods/events/components/FaqList.vue";

const items = [
    { q: "Is the venue outdoors?", a: "Partly." },
    { q: "Is there a shuttle?", a: "Yes." },
];

describe("FaqList", () => {
    it("uses one details/summary per question, closed at first", () => {
        const wrapper = mount(FaqList, { props: { items } });
        const rows = wrapper.findAll("details");
        expect(rows).toHaveLength(2);
        for (const row of rows) {
            expect(row.element.open).toBe(false);
            expect(row.find("summary").exists()).toBe(true);
        }
        expect(wrapper.findAll("summary")[0].text()).toContain("Is the venue outdoors?");
    });

    it("a click opens and closes an answer", async () => {
        const wrapper = mount(FaqList, { props: { items }, attachTo: document.body });
        const first = wrapper.findAll("details")[0];
        await first.get("summary").trigger("click");
        expect(first.element.open).toBe(true);
        expect(wrapper.findAll("details")[1].element.open).toBe(false);
        await first.get("summary").trigger("click");
        expect(first.element.open).toBe(false);
        wrapper.unmount();
    });

    it("a summary can take keyboard focus (the browser toggles it on Enter and Space)", () => {
        const wrapper = mount(FaqList, { props: { items }, attachTo: document.body });
        const summary = wrapper.get("summary").element;
        summary.focus();
        expect(document.activeElement).toBe(summary);
        wrapper.unmount();
    });

    it("openFirst opens only the first answer; the default keeps all closed", () => {
        const wrapper = mount(FaqList, { props: { items, openFirst: true } });
        expect(wrapper.findAll("details").map((row) => row.element.open)).toEqual([true, false]);
        const closed = mount(FaqList, { props: { items } });
        expect(closed.findAll("details").map((row) => row.element.open)).toEqual([false, false]);
    });
});

describe("FaqList look (EBS-33)", () => {
    const css = readFileSync(
        join(import.meta.dirname, "../src/mods/events/components/FaqList.vue"),
        "utf8",
    );

    it("the plus is signal red and stays on an open item", () => {
        expect(css).toMatch(
            /\.faq-icon::after \{\s*content: "";\s*position: absolute;\s*background: var\(--ah-signal\)/,
        );
        expect(css).not.toContain("currentColor");
        expect(css).not.toMatch(/\[open\][^{]*faq-icon/);
    });

    it("questions are Figma-sized and answers sit in ash", () => {
        expect(css).toMatch(/\.faq-q \{[^}]*font-size: 1\.1rem/);
        expect(css).toMatch(/\.faq-a \{[^}]*color: var\(--ah-ash\)/);
    });
});
