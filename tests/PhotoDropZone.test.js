import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import PhotoDropZone from "../src/mods/account/components/PhotoDropZone.vue";

const file = (name, type, size = 10) => {
    const f = new File(["x"], name, { type });
    Object.defineProperty(f, "size", { value: size });
    return f;
};

async function choose(wrapper, f) {
    const input = wrapper.get("input[type=file]");
    Object.defineProperty(input.element, "files", { value: [f], configurable: true });
    await input.trigger("change");
}

describe("PhotoDropZone", () => {
    it("shows both copy lines and a hidden JPG/PNG file input", () => {
        const wrapper = mount(PhotoDropZone);
        expect(wrapper.text()).toContain("Drop a photo here or");
        expect(wrapper.get("button").text()).toBe("BROWSE");
        expect(wrapper.text()).toContain("JPG OR PNG · UP TO 5 MB · OPTIONAL");
        expect(wrapper.get("input[type=file]").attributes("accept")).toBe("image/jpeg,image/png");
    });

    it("emits select for a valid PNG chosen with BROWSE", async () => {
        const wrapper = mount(PhotoDropZone);
        const png = file("me.png", "image/png");
        await choose(wrapper, png);
        expect(wrapper.emitted("select")).toEqual([[png]]);
        expect(wrapper.find("[role=alert]").exists()).toBe(false);
    });

    it("emits select for a dropped JPG", async () => {
        const wrapper = mount(PhotoDropZone);
        const jpg = file("me.jpg", "image/jpeg");
        await wrapper.get(".photo-drop").trigger("drop", { dataTransfer: { files: [jpg] } });
        expect(wrapper.emitted("select")).toEqual([[jpg]]);
    });

    it("rejects a text file with a message and no event", async () => {
        const wrapper = mount(PhotoDropZone);
        await choose(wrapper, file("a.txt", "text/plain"));
        expect(wrapper.emitted("select")).toBeUndefined();
        expect(wrapper.get("[role=alert]").text()).toContain("JPG or PNG");
    });

    it("rejects a 6 MB photo with a message and no event", async () => {
        const wrapper = mount(PhotoDropZone);
        await choose(wrapper, file("big.png", "image/png", 6 * 1024 * 1024));
        expect(wrapper.emitted("select")).toBeUndefined();
        expect(wrapper.get("[role=alert]").text()).toContain("5 MB");
    });
});
