import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import PickOfWeekToggle from "../src/mods/admin-events/components/PickOfWeekToggle.vue";
import { canBePicked, PICK_COPY } from "../src/mods/admin-events/lib/adminEvents.js";

const mounted = [];
afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount());
});
function show(props = {}) {
    const wrapper = mount(PickOfWeekToggle, {
        props: { status: "on_sale", eventId: "a1", photo: { src: "/cover.jpg" }, ...props },
    });
    mounted.push(wrapper);
    return wrapper;
}
const sw = (wrapper) => wrapper.get("[data-test=pick-switch]");
const PAID = /sponsor|promoted|advert|paid placement/i;

describe("PickOfWeekToggle", () => {
    it("only a published event can be picked", () => {
        expect(canBePicked("on_sale")).toBe(true);
        for (const status of ["draft", "past", "cancelled"])
            expect(canBePicked(status)).toBe(false);
    });

    it("is a switch with the label and the team-choice copy", () => {
        const wrapper = show();
        expect(sw(wrapper).attributes("role")).toBe("switch");
        expect(wrapper.get(".form-check").classes()).toContain("form-switch");
        expect(wrapper.get(`label[for='${sw(wrapper).attributes("id")}']`).text()).toBe(
            "Highlight this event",
        );
        expect(wrapper.text()).toContain("Picked by the team, not paid.");
        expect(wrapper.text()).toContain(PICK_COPY.help());
        expect(wrapper.text()).toContain(PICK_COPY.helpShort());
        expect(wrapper.text()).not.toMatch(PAID);
    });

    it("is on for a published event and emits the new value", async () => {
        const wrapper = show();
        expect(sw(wrapper).attributes("disabled")).toBeUndefined();
        await sw(wrapper).setValue(true);
        expect(wrapper.emitted("update:modelValue")).toEqual([[true]]);
    });

    it("shows a faded preview of the cover photo", () => {
        const wrapper = show();
        expect(wrapper.get("[data-test=pick-preview] .photo--faded").exists()).toBe(true);
        expect(wrapper.text()).toContain("Preview · muted colour");
    });

    it.each([
        ["draft", "Publish the event first."],
        ["past", "Past and cancelled events cannot have the highlight."],
        ["cancelled", "Past and cancelled events cannot have the highlight."],
    ])("is disabled for a %s event, with the reason", (status, reason) => {
        const wrapper = show({ status });
        expect(sw(wrapper).attributes("disabled")).toBeDefined();
        expect(wrapper.get("[data-test=pick-reason]").text()).toBe(reason);
        expect(wrapper.find("[data-test=pick-preview]").exists()).toBe(false);
    });

    it("says in the help line which event this replaces", () => {
        const wrapper = show({ currentPick: { id: "a2", title: "BINI" } });
        expect(wrapper.get(".pick-help-long").text()).toBe(
            'Shows in muted colour as "Pick of the week" on Home and first in listings. One event at a time; this replaces BINI. Picked by the team, not paid.',
        );
        expect(wrapper.get(".pick-help-short").text()).toBe(
            "Faded colour on Home and first in listings. One at a time; replaces BINI. Team pick, not paid.",
        );
        expect(show({ currentPick: null }).get(".pick-help-long").text()).not.toContain("replaces");
    });

    it("has the label with a slash and a hairline group", () => {
        const wrapper = show();
        expect(wrapper.get(".form-section-label").text()).toBe("Pick of the week /");
        expect(wrapper.get("section").classes()).toContain("form-section");
    });

    it("warns before saving when another event has the highlight", () => {
        const wrapper = show({
            modelValue: true,
            currentPick: { id: "a2", title: "BINI" },
        });
        const warning = wrapper.get("[data-test=pick-warning]");
        expect(warning.text()).toBe("When you save, BINI loses the highlight.");
        expect(warning.attributes("role")).toBe("status");
    });

    it("has no warning while the switch is off", () => {
        const wrapper = show({ modelValue: false, currentPick: { id: "a2", title: "BINI" } });
        expect(wrapper.find("[data-test=pick-warning]").exists()).toBe(false);
    });

    it("has no warning when nobody has the highlight", () => {
        const wrapper = show({ modelValue: true, currentPick: null });
        expect(wrapper.find("[data-test=pick-warning]").exists()).toBe(false);
    });

    it("says so when this event already is the pick", () => {
        const wrapper = show({ modelValue: true, currentPick: { id: "a1", title: "SB19" } });
        expect(wrapper.find("[data-test=pick-warning]").exists()).toBe(false);
        expect(wrapper.get("[data-test=pick-current]").text()).toBe(
            "This event is the Pick of the week.",
        );
    });

    it("gives a generic warning when the current pick could not be loaded", () => {
        const wrapper = show({ modelValue: true, pickKnown: false });
        expect(wrapper.get("[data-test=pick-warning]").text()).toBe(
            "When you save, the current pick loses the highlight.",
        );
    });
});
