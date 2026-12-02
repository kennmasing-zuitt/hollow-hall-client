import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import EventPhoto from "../src/components/media/EventPhoto.vue";

const credit = { author: "Monkinvideos", license: "CC BY-SA 4.0", edited: true };
const base = { src: "/x.jpg", alt: "A band on stage" };
const mounted = [];

function photo(props = {}, options = {}) {
    const wrapper = mount(EventPhoto, { props: { ...base, place: "card", ...props }, ...options });
    mounted.push(wrapper);
    return wrapper;
}

afterEach(() => {
    mounted.splice(0).forEach((w) => w.unmount());
    vi.restoreAllMocks();
});

describe("EventPhoto looks", () => {
    it.each([
        ["hero", "duotone"],
        ["poster", "duotone"],
        ["card", "mono"],
        ["listing", "mono"],
        ["thumb", "mono"],
        ["pick", "faded"],
    ])("place %s gets the %s look", (place, look) => {
        expect(photo({ place }).find("figure").classes()).toContain(`photo--${look}`);
    });

    it("only the duotone has the two colour layers; only mono has grain", () => {
        expect(photo({ place: "hero" }).findAll(".photo-layer")).toHaveLength(2);
        expect(photo({ place: "card" }).find(".photo-layer--grain").exists()).toBe(true);
        expect(photo({ place: "pick" }).findAll(".photo-layer")).toHaveLength(0);
    });
});

describe("EventPhoto alt text", () => {
    it("passes alt to the img", () => {
        expect(photo().find("img").attributes("alt")).toBe("A band on stage");
    });

    it("keeps an empty alt attribute for decorative images", () => {
        const img = photo({ alt: "", credit }).find("img");
        expect(img.attributes("alt")).toBe("");
        expect(img.element.hasAttribute("alt")).toBe(true);
        expect(photo({ alt: "", credit }).find("figcaption").text()).not.toContain("A band");
    });
});

describe("EventPhoto credit", () => {
    it("shows the credit line", () => {
        const caption = photo({ place: "pick", credit }).find("figcaption");
        expect(caption.text()).toBe("PHOTO: MONKINVIDEOS · CC BY-SA 4.0 · EDITED");
        expect(caption.classes()).toContain("photo-credit--bottom");
    });

    it("puts the hero credit top right", () => {
        expect(photo({ place: "hero", credit }).find("figcaption").classes()).toContain(
            "photo-credit--top",
        );
    });

    it("shows no caption without a credit", () => {
        expect(photo({ credit: null }).find("figcaption").exists()).toBe(false);
    });

    it("renders slot content", () => {
        const w = photo({ place: "pick" }, { slots: { default: "<b>Pick</b>" } });
        expect(w.find(".photo-content b").text()).toBe("Pick");
    });
});

describe("EventPhoto faded guard", () => {
    it("allows one faded photo; the second falls back to mono and warns", () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const first = photo({ place: "pick" });
        const second = photo({ place: "pick" });
        expect(first.find("figure").classes()).toContain("photo--faded");
        expect(second.find("figure").classes()).toContain("photo--mono");
        expect(second.find("figure").classes()).not.toContain("photo--faded");
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("releases the look when the first faded photo unmounts", () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const first = photo({ place: "pick" });
        first.unmount();
        const next = photo({ place: "pick" });
        expect(next.find("figure").classes()).toContain("photo--faded");
    });
});

describe("EventPhoto states", () => {
    it("is loading until the image loads", async () => {
        const w = photo();
        expect(w.find("figure").classes()).toContain("is-loading");
        await w.find("img").trigger("load");
        expect(w.find("figure").classes()).not.toContain("is-loading");
    });

    it("shows the error state and keeps the credit", async () => {
        const w = photo({ place: "hero", credit });
        await w.find("img").trigger("error");
        expect(w.find("figure").classes()).toContain("is-error");
        expect(w.find("figure").classes()).not.toContain("is-loading");
        expect(w.find("figcaption").exists()).toBe(true);
    });

    it("treats a missing src as an error", () => {
        const w = photo({ src: "", credit });
        expect(w.find("img").exists()).toBe(false);
        expect(w.find("figure").classes()).toContain("is-error");
        expect(w.find("figcaption").exists()).toBe(true);
    });
});

describe("EventPhoto hover", () => {
    it("does not change on hover", async () => {
        const w = photo({ place: "card" });
        const fig = w.find("figure");
        const before = [
            fig.attributes("class"),
            fig.attributes("style"),
            w.find("img").attributes("style"),
        ];
        await fig.trigger("mouseenter");
        await fig.trigger("mouseover");
        expect([
            fig.attributes("class"),
            fig.attributes("style"),
            w.find("img").attributes("style"),
        ]).toEqual(before);
    });

    it("has no :hover rule in the component styles", async () => {
        const { readFileSync } = await import("node:fs");
        const source = readFileSync("src/components/media/EventPhoto.vue", "utf8");
        const css = source.slice(source.indexOf("<style")).replace(/\/\*[\s\S]*?\*\//g, "");
        expect(css).not.toMatch(/:hover/);
        expect(css).not.toMatch(/transition/);
    });
});

describe("EventPhoto credit options", () => {
    it("keeps EDITED and the right-hand credit by default", () => {
        const credit_ = photo({ credit }).get(".photo-credit");
        expect(credit_.text()).toBe("PHOTO: MONKINVIDEOS · CC BY-SA 4.0 · EDITED");
        expect(credit_.classes()).not.toContain("photo-credit--left");
    });

    it("hideEdited drops EDITED; creditAlign left and creditInset add their classes", () => {
        const el = photo({
            credit,
            hideEdited: true,
            creditAlign: "left",
            creditInset: true,
            creditPosition: "top",
        }).get(".photo-credit");
        expect(el.text()).toBe("PHOTO: MONKINVIDEOS · CC BY-SA 4.0");
        expect(el.classes()).toEqual(
            expect.arrayContaining([
                "photo-credit--left",
                "photo-credit--inset",
                "photo-credit--top",
            ]),
        );
    });
});
