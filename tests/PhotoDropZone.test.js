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

    it("uses the server's words for both refusals", async () => {
        const wrapper = mount(PhotoDropZone);
        await choose(wrapper, file("a.gif", "image/gif"));
        expect(wrapper.get("[role=alert]").text()).toBe("Use a JPG or PNG photo.");
        await choose(wrapper, file("big.jpg", "image/jpeg", 5 * 1024 * 1024 + 1));
        expect(wrapper.get("[role=alert]").text()).toBe("That photo is over 5 MB.");
        await choose(wrapper, file("edge.jpg", "image/jpeg", 5 * 1024 * 1024));
        expect(wrapper.emitted("select")).toHaveLength(1);
    });

    it("shows the progress line and turns BROWSE off while uploading", () => {
        const idle = mount(PhotoDropZone);
        expect(idle.find("[role=status]").exists()).toBe(false);
        expect(idle.get("button").attributes("disabled")).toBeUndefined();

        const busy = mount(PhotoDropZone, { props: { uploading: true, progress: 0.4 } });
        expect(busy.get("[role=status]").text()).toBe("Uploading photo 40%");
        expect(busy.get("[role=status]").classes()).toContain("account-status");
        expect(busy.get("button").attributes("disabled")).toBeDefined();
    });

    it("keeps the percentage between 0 and 100", () => {
        expect(
            mount(PhotoDropZone, { props: { uploading: true, progress: 1.7 } }).text(),
        ).toContain("Uploading photo 100%");
        expect(mount(PhotoDropZone, { props: { uploading: true, progress: -1 } }).text()).toContain(
            "Uploading photo 0%",
        );
    });

    it("takes no new file while uploading", async () => {
        const wrapper = mount(PhotoDropZone, { props: { uploading: true } });
        await choose(wrapper, file("me.png", "image/png"));
        expect(wrapper.emitted("select")).toBeUndefined();
    });
});
