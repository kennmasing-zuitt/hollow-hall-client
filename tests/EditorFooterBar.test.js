import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import EditorFooterBar from "../src/mods/admin-events/components/EditorFooterBar.vue";

const mounted = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

function show(props = {}) {
    const wrapper = mount(EditorFooterBar, {
        props: {
            savedAt: "2026-12-02T14:32:00+08:00",
            primaryLabel: "Save and continue",
            ...props,
        },
    });
    mounted.push(wrapper);
    return wrapper;
}

describe("EditorFooterBar", () => {
    it("says Autosaved with the PHT time of the last save", () => {
        expect(show().get(".editor-status").text()).toBe("Autosaved 14:32 PHT");
    });

    it("says Unsaved changes, Saving and Not saved yet in their states", () => {
        expect(show({ dirty: true }).get(".editor-status").text()).toBe("Unsaved changes");
        expect(show({ saving: true }).get(".editor-status").text()).toBe("Saving");
        expect(show({ savedAt: "" }).get(".editor-status").text()).toBe("Not saved yet");
    });

    it("has Save draft and one red primary button", async () => {
        const wrapper = show({ primaryLabel: "Publish changes" });
        const buttons = wrapper.findAll("button");
        expect(buttons.map((b) => b.text())).toEqual(["Save draft", "Publish changes"]);
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
        await buttons[0].trigger("click");
        await buttons[1].trigger("click");
        expect(wrapper.emitted("save-draft")).toHaveLength(1);
        expect(wrapper.emitted("primary")).toHaveLength(1);
    });

    it("turns the primary button off when told to", () => {
        const wrapper = show({ primaryDisabled: true });
        expect(wrapper.get(".editor-primary").attributes("disabled")).toBeDefined();
    });
});
