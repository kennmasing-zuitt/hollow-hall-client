import { describe, expect, it } from "vitest";
import {
    activeFilterCount,
    parseListingQuery,
    toListingQuery,
    toSearchParams,
} from "../src/mods/events/lib/listingQuery.js";

// What an empty URL means: THIS WEEK, Metro Manila, soonest first.
const empty = {
    q: "",
    when: "week",
    date: "",
    venue: "",
    price: "",
    category: "",
    area: "metro-manila",
    sort: "soonest",
    page: 1,
};

describe("parseListingQuery", () => {
    it("gives defaults for an empty query: THIS WEEK is on", () => {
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
                price: "3000-plus",
                category: "OPM",
                area: "any",
                sort: "price",
                page: "3",
            }),
        ).toEqual({
            q: "ben",
            when: "date",
            date: "2026-12-05",
            venue: "Main Hall",
            price: "3000-plus",
            category: "OPM",
            area: "any",
            sort: "price",
            page: 3,
        });
    });

    it("reads when=any as every date", () => {
        expect(parseListingQuery({ when: "any" }).when).toBe("any");
    });

    it("drops junk values", () => {
        expect(
            parseListingQuery({
                when: "yesterday",
                date: "2026-02-31",
                page: "-4",
                q: ["a", "b"],
                price: "cheap",
                area: "mars",
                sort: "random",
            }),
        ).toEqual({ ...empty, q: "a" });
        expect(parseListingQuery({ page: "2.5" }).page).toBe(1);
        expect(parseListingQuery({ page: "abc" }).page).toBe(1);
    });

    it("ignores a date unless When is Pick a date", () => {
        expect(parseListingQuery({ when: "month", date: "2026-12-05" })).toEqual({
            ...empty,
            when: "month",
        });
    });

    it("keeps Pick a date open when no date is chosen yet", () => {
        expect(parseListingQuery({ when: "date" })).toEqual({ ...empty, when: "date" });
    });
});

describe("toListingQuery", () => {
    it("leaves out defaults, empty values and page 1", () => {
        expect(toListingQuery(empty)).toEqual({});
        expect(toListingQuery({ ...empty, q: "ben", page: 1 })).toEqual({ q: "ben" });
    });

    it("writes every date as when=any, and the other choices by name", () => {
        expect(toListingQuery({ ...empty, when: "any" })).toEqual({ when: "any" });
        expect(
            toListingQuery({
                ...empty,
                price: "3000-plus",
                category: "OPM",
                sort: "latest",
                area: "any",
            }),
        ).toEqual({ price: "3000-plus", category: "OPM", sort: "latest", area: "any" });
    });

    it("drops price=free from an old link: there is no Free option, no event is free", () => {
        expect(parseListingQuery({ price: "free" }).price).toBe("");
        expect(toListingQuery({ ...empty, price: "free" })).toEqual({});
    });

    it("writes the page as text from page 2", () => {
        expect(toListingQuery({ ...empty, page: 2 })).toEqual({ page: "2" });
    });

    it("round trips: parse(toQuery(x)) equals x", () => {
        const states = [
            empty,
            { ...empty, q: "hollow" },
            { ...empty, when: "any" },
            { ...empty, when: "month", venue: "The Basement, Manila", page: 2 },
            { ...empty, when: "date", date: "2026-12-05", q: "ben", page: 4 },
            { ...empty, when: "date" },
            { ...empty, price: "3000-plus", category: "P-Pop", sort: "price", area: "any" },
        ];
        for (const state of states) {
            expect(parseListingQuery(toListingQuery(state))).toEqual(state);
        }
    });
});

describe("toSearchParams", () => {
    it("always spells out when, even for the default week", () => {
        expect(toSearchParams({})).toEqual({ when: "week" });
        expect(toSearchParams({ when: "any", price: "3000-plus" })).toEqual({
            when: "any",
            price: "3000-plus",
        });
    });
});

describe("activeFilterCount", () => {
    it("counts THIS WEEK and the area (both on by default), price, category and venue", () => {
        expect(activeFilterCount(empty)).toBe(2);
        expect(activeFilterCount({ ...empty, q: "x", page: 3, sort: "latest" })).toBe(2);
        expect(activeFilterCount({ ...empty, when: "any", area: "any" })).toBe(0);
        expect(activeFilterCount({ ...empty, when: "today", venue: "A" })).toBe(3);
        expect(activeFilterCount({ ...empty, price: "3000-plus", category: "OPM" })).toBe(4);
    });
});
