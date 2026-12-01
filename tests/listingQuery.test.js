import { describe, expect, it } from "vitest";
import { activeFilterCount, parseListingQuery, toListingQuery } from "../src/utils/listingQuery.js";

const empty = { q: "", when: "", date: "", venue: "", page: 1 };

describe("parseListingQuery", () => {
    it("gives defaults for an empty query", () => {
        expect(parseListingQuery({})).toEqual(empty);
        expect(parseListingQuery()).toEqual(empty);
    });

    it("reads every field", () => {
        expect(
            parseListingQuery({
                q: " ben ",
                when: "date",
                date: "2026-12-05",
                venue: "Main Hall",
                page: "3",
            }),
        ).toEqual({ q: "ben", when: "date", date: "2026-12-05", venue: "Main Hall", page: 3 });
    });

    it("drops junk values", () => {
        expect(
            parseListingQuery({ when: "yesterday", date: "2026-02-31", page: "-4", q: ["a", "b"] }),
        ).toEqual({ ...empty, q: "a" });
        expect(parseListingQuery({ page: "2.5" }).page).toBe(1);
        expect(parseListingQuery({ page: "abc" }).page).toBe(1);
    });

    it("ignores a date unless When is Pick a date", () => {
        expect(parseListingQuery({ when: "week", date: "2026-12-05" })).toEqual({
            ...empty,
            when: "week",
        });
    });

    it("keeps Pick a date open when no date is chosen yet", () => {
        expect(parseListingQuery({ when: "date" })).toEqual({ ...empty, when: "date" });
    });
});

describe("toListingQuery", () => {
    it("leaves out empty values and page 1", () => {
        expect(toListingQuery(empty)).toEqual({});
        expect(toListingQuery({ ...empty, q: "ben", page: 1 })).toEqual({ q: "ben" });
    });

    it("writes the page as text from page 2", () => {
        expect(toListingQuery({ ...empty, page: 2 })).toEqual({ page: "2" });
    });

    it("round trips: parse(toQuery(x)) equals x", () => {
        const states = [
            empty,
            { ...empty, q: "hollow" },
            { ...empty, when: "week", venue: "The Basement, Manila", page: 2 },
            { ...empty, when: "date", date: "2026-12-05", q: "ben", page: 4 },
            { ...empty, when: "date" },
        ];
        for (const state of states) {
            expect(parseListingQuery(toListingQuery(state))).toEqual(state);
        }
    });
});

describe("activeFilterCount", () => {
    it("counts When and Venue only", () => {
        expect(activeFilterCount(empty)).toBe(0);
        expect(activeFilterCount({ ...empty, q: "x", page: 3 })).toBe(0);
        expect(activeFilterCount({ ...empty, when: "today", venue: "A" })).toBe(2);
    });
});
