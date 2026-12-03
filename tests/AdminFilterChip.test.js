import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import AdminFilterChip from "../src/components/admin/AdminFilterChip.vue";

const OPTIONS = [
    { key: "", label: "All" },
    { key: "a", label: "Alpha" },
    { key: "b", label: "Beta" },
];

const mounted = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

function show(props = {}) {
    const wrapper = mount(AdminFilterChip, {
        props: { label: "Status: All", options: OPTIONS, menuLabel: "Status", ...props },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    return wrapper;
}
const button = (wrapper) => wrapper.get("button");
const listbox = (wrapper) => wrapper.find("[role=listbox]");

describe("AdminFilterChip", () => {
    it("shows the label and an arrow, closed at first, with no native select", () => {
        const wrapper = show();
        expect(button(wrapper).text()).toBe("Status: All▾");
        expect(button(wrapper).attributes("aria-haspopup")).toBe("listbox");
        expect(button(wrapper).attributes("aria-expanded")).toBe("false");
        expect(listbox(wrapper).exists()).toBe(false);
        expect(wrapper.find("select").exists()).toBe(false);
    });

    it("is bone only when active", async () => {
        const wrapper = show();
        expect(button(wrapper).classes()).not.toContain("is-active");
        await wrapper.setProps({ active: true });
        expect(button(wrapper).classes()).toContain("is-active");
    });

    it("opens a listbox of options and marks the current one", async () => {
        const wrapper = show({ modelValue: "a" });
        await button(wrapper).trigger("click");
        expect(button(wrapper).attributes("aria-expanded")).toBe("true");
        expect(listbox(wrapper).attributes("aria-label")).toBe("Status");
        const options = wrapper.findAll("[role=option]");
        expect(options.map((o) => o.text())).toEqual(["All", "Alpha", "Beta"]);
        expect(options.map((o) => o.attributes("aria-selected"))).toEqual([
            "false",
            "true",
            "false",
        ]);
        expect(document.activeElement).toBe(listbox(wrapper).element);
    });

    it("picks an option by click and closes", async () => {
        const wrapper = show();
        await button(wrapper).trigger("click");
        await wrapper.findAll("[role=option]")[2].trigger("click");
        expect(wrapper.emitted("update:modelValue")).toEqual([["b"]]);
        expect(listbox(wrapper).exists()).toBe(false);
    });

    it("moves with the arrow keys and picks with Enter", async () => {
        const wrapper = show({ modelValue: "a" });
        await button(wrapper).trigger("click");
        await listbox(wrapper).trigger("keydown", { key: "ArrowDown" });
        await listbox(wrapper).trigger("keydown", { key: "ArrowDown" });
        expect(listbox(wrapper).attributes("aria-activedescendant")).toBe(
            wrapper.findAll("[role=option]")[2].attributes("id"),
        );
        await listbox(wrapper).trigger("keydown", { key: "ArrowUp" });
        await listbox(wrapper).trigger("keydown", { key: "Home" });
        await listbox(wrapper).trigger("keydown", { key: "End" });
        await listbox(wrapper).trigger("keydown", { key: "Enter" });
        expect(wrapper.emitted("update:modelValue")).toEqual([["b"]]);
    });

    it("closes with Esc and puts focus back on the chip", async () => {
        const wrapper = show();
        await button(wrapper).trigger("click");
        await listbox(wrapper).trigger("keydown", { key: "Escape" });
        expect(listbox(wrapper).exists()).toBe(false);
        expect(document.activeElement).toBe(button(wrapper).element);
        expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    });

    it("closes on a click outside", async () => {
        const wrapper = show();
        await button(wrapper).trigger("click");
        document.body.click();
        await wrapper.vm.$nextTick();
        expect(listbox(wrapper).exists()).toBe(false);
    });
});
