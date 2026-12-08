import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import FilterSheet from "../src/mods/events/components/FilterSheet.vue";

const filters = {
    when: "week",
    date: "",
    price: "",
    category: "",
    area: "metro-manila",
};
const categories = ["Bands", "OPM"];
let wrapper;

afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
});

async function openSheet(props = {}) {
    wrapper = mount(FilterSheet, {
        props: { open: false, filters, categories, count: 7, ...props },
        attachTo: document.body,
    });
    await wrapper.setProps({ open: true });
    await nextTick();
    return wrapper;
}

describe("FilterSheet", () => {
    it("renders nothing while closed", () => {
        wrapper = mount(FilterSheet, { props: { open: false, filters, categories } });
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
    });

    it("opens as a modal dialog and moves focus inside", async () => {
        await openSheet();
        const dialog = wrapper.get("[role=dialog]");
        expect(dialog.attributes("aria-modal")).toBe("true");
        expect(dialog.attributes("aria-labelledby")).toBe("filter-sheet-title");
        expect(document.activeElement.textContent).toContain("Close");
    });

    it("closes with Esc and with Close, without applying", async () => {
        await openSheet();
        await wrapper.get(".sheet-scrim").trigger("keydown", { key: "Escape" });
        await wrapper.get(".sheet-close").trigger("click");
        expect(wrapper.emitted("close")).toHaveLength(2);
        expect(wrapper.emitted("apply")).toBeUndefined();
    });

    it("gives focus back to the button that opened it", async () => {
        const opener = document.createElement("button");
        document.body.append(opener);
        opener.focus();
        await openSheet();
        await wrapper.setProps({ open: false });
        await nextTick();
        expect(document.activeElement).toBe(opener);
        opener.remove();
    });

    it("has price, category and area chips, no venue select and no page-bar CLEAR", async () => {
        await openSheet();
        const ids = wrapper.findAll("select").map((select) => select.attributes("id"));
        expect(ids).toEqual(["sheet-price", "sheet-category", "sheet-area"]);
        expect(wrapper.text()).not.toMatch(/venue/i);
        expect(wrapper.find(".filter-clear").exists()).toBe(false);
    });

    it("applies the draft filters, and shows the count on the button", async () => {
        await openSheet();
        expect(wrapper.get(".sheet-apply").text()).toBe("Show 7 events");
        await wrapper
            .findAll(".filter-chip")
            .find((b) => b.text() === "This month")
            .trigger("click");
        await wrapper.get("#sheet-price").setValue("under-1000");
        await wrapper.get("#sheet-category").setValue("OPM");
        const expected = {
            when: "month",
            date: "",
            price: "under-1000",
            category: "OPM",
            area: "metro-manila",
        };
        expect(wrapper.emitted("draft").at(-1)[0]).toEqual(expected);
        await wrapper.get(".sheet-apply").trigger("click");
        expect(wrapper.emitted("apply")[0][0]).toEqual(expected);
    });

    it("starts from the applied filters and Clear resets the draft to every date", async () => {
        await openSheet({ filters: { ...filters, when: "today", price: "under-1000" } });
        expect(wrapper.get("#sheet-price").element.value).toBe("under-1000");
        await wrapper.get(".sheet-clear").trigger("click");
        expect(wrapper.emitted("draft").at(-1)[0]).toEqual({
            when: "any",
            date: "",
            price: "",
            category: "",
            area: "metro-manila",
        });
    });

    it("says Show events while the count is unknown and uses the singular for one", async () => {
        await openSheet({ count: null });
        expect(wrapper.get(".sheet-apply").text()).toBe("Show events");
        await wrapper.setProps({ count: 1 });
        expect(wrapper.get(".sheet-apply").text()).toBe("Show 1 event");
    });
});
