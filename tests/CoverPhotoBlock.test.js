import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import CoverPhotoBlock from "../src/mods/admin-events/components/CoverPhotoBlock.vue";

const mounted = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

function show(modelValue = {}) {
    const wrapper = mount(CoverPhotoBlock, {
        props: {
            modelValue: {
                photoId: "sb19-crimzone",
                photoCredit: "Aprienne JC · CC BY 2.0",
                ...modelValue,
            },
        },
    });
    mounted.push(wrapper);
    return wrapper;
}

describe("CoverPhotoBlock", () => {
    it("shows the upload with Replace and the three looks with their captions", () => {
        const wrapper = show();
        expect(wrapper.get("[data-test=cover-preview] img").exists()).toBe(true);
        expect(wrapper.get("[data-test=cover-replace]").text()).toBe("Your upload · Replace");
        expect(wrapper.text()).toContain("The site makes three looks from your one photo.");
        expect(wrapper.findAll(".cover-caption").map((c) => c.text())).toEqual([
            "Poster · Red",
            "Cards · Mono",
            "Pick · Muted",
        ]);
        const looks = wrapper.findAll(".cover-look figure").map((f) => f.classes());
        expect(looks[0]).toContain("photo--duotone");
        expect(looks[1]).toContain("photo--mono");
        expect(looks[2]).toContain("photo--faded");
    });

    it("has no stock photo picker", () => {
        const wrapper = show();
        expect(wrapper.findAll("input[type=radio]")).toHaveLength(0);
        // The only input besides the credit is the hidden file input.
        expect(wrapper.findAll("input").map((i) => i.attributes("type"))).toEqual(["file", "text"]);
        expect(wrapper.get("input[type=file]").classes()).toContain("visually-hidden");
    });

    it("the credit field shows the saved credit and edits the draft", async () => {
        const wrapper = show();
        const input = wrapper.get("#event-photo-credit");
        expect(wrapper.get("label[for=event-photo-credit]").text()).toBe(
            "Photo credit (shown on the poster):",
        );
        expect(input.element.value).toBe("Aprienne JC · CC BY 2.0");
        await input.setValue("Someone · CC BY 4.0");
        expect(wrapper.emitted("update:modelValue").at(-1)[0]).toEqual({
            photoId: "sb19-crimzone",
            photoCredit: "Someone · CC BY 4.0",
        });
    });

    it("an event without a cover says Upload a photo and shows no looks", () => {
        const wrapper = show({ photoId: "", photoCredit: "" });
        expect(wrapper.get("[data-test=cover-replace]").text()).toBe("Upload a photo");
        expect(wrapper.findAll(".cover-look")).toHaveLength(0);
    });

    it("choosing a file gives an empty cover the mock photo and keeps a chosen one", async () => {
        const empty = show({ photoId: "", photoCredit: "" });
        const file = empty.get("[data-test=cover-file]");
        Object.defineProperty(file.element, "files", {
            value: [new File(["x"], "cover.jpg", { type: "image/jpeg" })],
        });
        await file.trigger("change");
        expect(empty.emitted("update:modelValue").at(-1)[0].photoId).toBeTruthy();

        const chosen = show();
        const other = chosen.get("[data-test=cover-file]");
        Object.defineProperty(other.element, "files", {
            value: [new File(["x"], "cover.jpg", { type: "image/jpeg" })],
        });
        await other.trigger("change");
        expect(chosen.emitted("update:modelValue")).toBeUndefined();
    });
});
