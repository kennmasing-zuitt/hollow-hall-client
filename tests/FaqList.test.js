import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import FaqList from "../src/components/event/FaqList.vue";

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
});
