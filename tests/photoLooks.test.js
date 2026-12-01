import { describe, expect, it } from "vitest";
import EventPhoto from "../src/components/media/EventPhoto.vue";
import {
    formatCredit,
    isPlace,
    LOOK_BY_PLACE,
    lookForPlace,
} from "../src/components/media/photoLooks.js";

describe("photoLooks", () => {
    it("maps places to looks", () => {
        expect(LOOK_BY_PLACE).toEqual({
            hero: "duotone",
            poster: "duotone",
            card: "mono",
            listing: "mono",
            thumb: "mono",
            pick: "faded",
        });
        expect(lookForPlace("hero")).toBe("duotone");
        expect(lookForPlace("pick")).toBe("faded");
    });

    it("only hero and poster get the red duotone", () => {
        const duotone = Object.keys(LOOK_BY_PLACE).filter((p) => LOOK_BY_PLACE[p] === "duotone");
        expect(duotone.sort()).toEqual(["hero", "poster"]);
    });

    it("formats the credit line", () => {
        const credit = { author: "Aprienne JC", license: "CC BY 2.0", edited: true };
        expect(formatCredit(credit)).toBe("PHOTO: APRIENNE JC · CC BY 2.0 · EDITED");
        expect(formatCredit({ ...credit, edited: false })).toBe("PHOTO: APRIENNE JC · CC BY 2.0");
        expect(formatCredit(null)).toBe("");
    });

    it("rejects unknown places", () => {
        expect(isPlace("card")).toBe(true);
        expect(isPlace("banner")).toBe(false);
        expect(isPlace("toString")).toBe(false);
        expect(EventPhoto.props.place.validator("banner")).toBe(false);
    });

    it("has no look prop", () => {
        expect(EventPhoto.props.look).toBeUndefined();
    });
});
