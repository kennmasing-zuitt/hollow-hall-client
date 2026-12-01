import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import FilterSheet from "../src/components/events/FilterSheet.vue";

const filters = { when: "", date: "", venue: "" };
const venues = ["Lounge, Makati", "The Basement, Manila"];
let wrapper;

afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
});

async function openSheet(props = {}) {
    wrapper = mount(FilterSheet, {
        props: { open: false, filters, venues, count: 7, ...props },
        attachTo: document.body,
    });
    await wrapper.setProps({ open: true });
    await nextTick();
    return wrapper;
}

describe("FilterSheet", () => {
    it("renders nothing while closed", () => {
        wrapper = mount(FilterSheet, { props: { open: false, filters, venues } });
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

    it("applies the draft filters, and shows the count on the button", async () => {
        await openSheet();
        expect(wrapper.get(".sheet-apply").text()).toBe("Show 7 events");
        await wrapper
            .findAll(".filter-chip")
            .find((b) => b.text() === "This week")
            .trigger("click");
        await wrapper.get("select").setValue("Lounge, Makati");
        expect(wrapper.emitted("draft").at(-1)[0]).toEqual({
            when: "week",
            date: "",
            venue: "Lounge, Makati",
        });
        await wrapper.get(".sheet-apply").trigger("click");
        expect(wrapper.emitted("apply")[0][0]).toEqual({
            when: "week",
            date: "",
            venue: "Lounge, Makati",
        });
    });

    it("starts from the applied filters and Clear resets the draft", async () => {
        await openSheet({ filters: { when: "today", date: "", venue: "Lounge, Makati" } });
        expect(wrapper.get("select").element.value).toBe("Lounge, Makati");
        await wrapper.get(".sheet-clear").trigger("click");
        expect(wrapper.emitted("draft").at(-1)[0]).toEqual({ when: "", date: "", venue: "" });
    });

    it("says Show events while the count is unknown and uses the singular for one", async () => {
        await openSheet({ count: null });
        expect(wrapper.get(".sheet-apply").text()).toBe("Show events");
        await wrapper.setProps({ count: 1 });
        expect(wrapper.get(".sheet-apply").text()).toBe("Show 1 event");
    });
});
