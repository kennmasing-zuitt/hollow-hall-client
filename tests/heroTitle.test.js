import { describe, expect, it } from "vitest";
import { splitTitle } from "../src/mods/events/lib/heroTitle.js";

describe("splitTitle", () => {
    it("splits two words onto two lines", () => {
        expect(splitTitle("WAKAS AT SIMULA")).toEqual(["WAKAS AT", "SIMULA"]);
        expect(splitTitle("Alpha Beta")).toEqual(["Alpha", "Beta"]);
    });
    it("splits three words at the space nearest the middle", () => {
        expect(splitTitle("Manila Music Fest")).toEqual(["Manila", "Music Fest"]);
    });
    it("keeps one word on one line", () => {
        expect(splitTitle("Ben&Ben")).toEqual(["Ben&Ben"]);
        expect(splitTitle("")).toEqual([""]);
    });
    it("ignores extra spaces", () => {
        expect(splitTitle("  WAKAS   AT  SIMULA ")).toEqual(["WAKAS AT", "SIMULA"]);
    });
});
