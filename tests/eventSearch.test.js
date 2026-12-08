import { describe, expect, it } from "vitest";
import {
    inWhen,
    matchesQuery,
    paginate,
    searchEvents,
    searchProblems,
} from "../src/mods/events/lib/eventSearch.js";

// 10:00 on 1 Dec 2026, Manila time.
const NOW = new Date("2026-12-01T10:00:00+08:00");

const event = (id, startsAt, extra = {}) => ({
    id,
    title: `Event ${id}`,
    acts: [],
    venue: "Main Hall",
    startsAt,
    status: "scheduled",
    pick: false,
    ...extra,
});

describe("matchesQuery", () => {
    const ben = event("1", "2026-12-05T20:00:00+08:00", {
        title: "Ben&Ben",
        acts: ["Moira Dela Torre", "Parañaque Boys"],
    });

    it("finds an event by part of its title, ignoring case", () => {
        expect(matchesQuery(ben, "ben")).toBe(true);
        expect(matchesQuery(ben, "BEN&")).toBe(true);
    });

    it("finds an event by an act name, ignoring case and accents", () => {
        expect(matchesQuery(ben, "moira")).toBe(true);
        expect(matchesQuery(ben, "paranaque")).toBe(true);
        expect(matchesQuery(ben, "Parañaque")).toBe(true);
    });

    it("matches everything when the search is empty or spaces", () => {
        expect(matchesQuery(ben, "")).toBe(true);
        expect(matchesQuery(ben, "   ")).toBe(true);
    });

    it("does not match unrelated text", () => {
        expect(matchesQuery(ben, "zzz")).toBe(false);
    });
});

describe("inWhen (Manila days)", () => {
    const at = (iso) => event("x", iso);

    it("today means the same Manila day, even late in the evening", () => {
        expect(inWhen(at("2026-12-01T23:30:00+08:00"), "today", "", NOW)).toBe(true);
        expect(inWhen(at("2026-12-02T00:30:00+08:00"), "today", "", NOW)).toBe(false);
    });

    it("week runs from today to 7 days out", () => {
        expect(inWhen(at("2026-12-08T20:00:00+08:00"), "week", "", NOW)).toBe(true);
        expect(inWhen(at("2026-12-09T20:00:00+08:00"), "week", "", NOW)).toBe(false);
    });

    it("month runs from today to 30 days out", () => {
        expect(inWhen(at("2026-12-31T20:00:00+08:00"), "month", "", NOW)).toBe(true);
        expect(inWhen(at("2027-01-01T20:00:00+08:00"), "month", "", NOW)).toBe(false);
    });

    it("date matches one Manila day only", () => {
        expect(inWhen(at("2026-12-05T00:30:00+08:00"), "date", "2026-12-05", NOW)).toBe(true);
        expect(inWhen(at("2026-12-04T23:30:00+08:00"), "date", "2026-12-05", NOW)).toBe(false);
    });

    it("date without a chosen day does not filter; no filter keeps everything", () => {
        expect(inWhen(at("2026-12-05T20:00:00+08:00"), "date", "", NOW)).toBe(true);
        expect(inWhen(at("2026-12-05T20:00:00+08:00"), "", "", NOW)).toBe(true);
    });
});

describe("searchEvents", () => {
    const events = [
        event("late", "2026-12-20T20:00:00+08:00", { venue: "Lounge" }),
        event("soon", "2026-12-02T20:00:00+08:00"),
        event("cancelled", "2026-12-03T20:00:00+08:00", { status: "cancelled" }),
        event("pick", "2026-12-10T20:00:00+08:00", { pick: true }),
        event("past", "2026-11-30T20:00:00+08:00"),
        event("act", "2026-12-04T20:00:00+08:00", { title: "Night", acts: ["Lola Amour"] }),
    ];
    const ids = (list) => list.map((e) => e.id);

    it("leaves out events that already started and does not change the input", () => {
        const copy = [...events];
        expect(ids(searchEvents(events, {}, NOW))).not.toContain("past");
        expect(events).toEqual(copy);
    });

    it("puts the pick first even when it is not the soonest, and cancelled events last", () => {
        expect(ids(searchEvents(events, {}, NOW))).toEqual([
            "pick",
            "soon",
            "act",
            "late",
            "cancelled",
        ]);
    });

    it("drops the pick when it does not match the filters", () => {
        expect(ids(searchEvents(events, { venue: "Lounge" }, NOW))).toEqual(["late"]);
        expect(ids(searchEvents(events, { when: "today" }, NOW))).toEqual([]);
    });

    it("finds an event by act name, and returns [] when nothing matches", () => {
        expect(ids(searchEvents(events, { q: "lola" }, NOW))).toEqual(["act"]);
        expect(searchEvents(events, { q: "nothing like this" }, NOW)).toEqual([]);
    });

    it("combines search, when and venue", () => {
        expect(
            ids(searchEvents(events, { q: "event", when: "week", venue: "Main Hall" }, NOW)),
        ).toEqual(["soon", "cancelled"]);
    });
});

describe("searchEvents: when=any, price, category and sort (EBS-30)", () => {
    const priced = (price) => ({ tiers: [{ id: "ga", price, soldOut: false }] });
    const events = [
        event("a", "2026-12-03T20:00:00+08:00", { ...priced(2500), category: "OPM" }),
        event("b", "2026-12-20T20:00:00+08:00", { ...priced(null), category: "Bands" }),
        event("c", "2026-12-10T20:00:00+08:00", { ...priced(650), category: "OPM" }),
        event("d", "2026-12-05T20:00:00+08:00", { ...priced(4000), category: "P-Pop" }),
        event("p", "2026-12-25T20:00:00+08:00", { ...priced(3500), pick: true }),
        event("x", "2026-12-04T20:00:00+08:00", { tiers: [{ id: "sky", price: null }] }),
    ];
    const ids = (list) => list.map((e) => e.id);

    it("treats when=any as every date", () => {
        expect(ids(searchEvents(events, { when: "any" }, NOW))).toHaveLength(6);
        expect(ids(searchEvents(events, { when: "week" }, NOW))).toEqual(["a", "x", "d"]);
        expect(inWhen(events[1], "any", "", NOW)).toBe(true);
    });

    it("filters by price band from the lowest tier price", () => {
        const band = (price) => ids(searchEvents(events, { price }, NOW));
        // The server accepts the "free" band but no event is free.
        expect(band("free")).toEqual([]);
        expect(band("under-1000")).toEqual(["c"]);
        expect(band("1000-3000")).toEqual(["a"]);
        expect(band("3000-plus")).toEqual(["p", "d"]);
    });

    it("filters by category", () => {
        expect(ids(searchEvents(events, { category: "OPM" }, NOW))).toEqual(["a", "c"]);
        expect(ids(searchEvents(events, { category: "Jazz" }, NOW))).toEqual([]);
    });

    it("sorts soonest (default), latest and by lowest price, the pick first and cancelled last", () => {
        expect(ids(searchEvents(events, {}, NOW))).toEqual(["p", "a", "x", "d", "c", "b"]);
        expect(ids(searchEvents(events, { sort: "latest" }, NOW))).toEqual([
            "p",
            "b",
            "c",
            "d",
            "x",
            "a",
        ]);
        expect(ids(searchEvents(events, { sort: "price" }, NOW))).toEqual([
            "p",
            "c",
            "a",
            "d",
            "x",
            "b",
        ]);
        const withCancelled = [
            ...events,
            event("z", "2026-12-02T20:00:00+08:00", { status: "cancelled" }),
        ];
        expect(ids(searchEvents(withCancelled, { sort: "latest" }, NOW)).at(-1)).toBe("z");
    });
});

describe("paginate", () => {
    const list = Array.from({ length: 30 }, (_, i) => i + 1);

    it("gives 12 per page and the totals", () => {
        const page = paginate(list, 1);
        expect(page.items).toHaveLength(12);
        expect(page).toMatchObject({ page: 1, pageSize: 12, total: 30, totalPages: 3 });
        expect(paginate(list, 3).items).toEqual([25, 26, 27, 28, 29, 30]);
    });

    it("keeps the page inside the range", () => {
        expect(paginate(list, 99).page).toBe(3);
        expect(paginate(list, 0).page).toBe(1);
        expect(paginate(list, "abc").page).toBe(1);
    });

    it("has one empty page for an empty list", () => {
        expect(paginate([], 1)).toMatchObject({ items: [], page: 1, total: 0, totalPages: 1 });
    });
});

describe("searchProblems (what the server answers with a 422)", () => {
    it("accepts an empty query and every documented value", () => {
        expect(searchProblems({})).toEqual({});
        expect(
            searchProblems({
                q: "sb19",
                when: "date",
                date: "2026-12-05",
                venue: "Main Hall",
                price: "3000-plus",
                category: "OPM",
                area: "anything",
                sort: "price",
                page: "2",
            }),
        ).toEqual({});
        expect(searchProblems({ when: "", price: "", sort: "", date: "", page: "" })).toEqual({});
        expect(searchProblems({ price: "free" })).toEqual({});
    });

    it("names each bad field with the server's message", () => {
        expect(searchProblems({ when: "soon" })).toEqual({ when: "Choose a valid time filter." });
        expect(searchProblems({ price: "cheap" })).toEqual({ price: "Choose a valid price." });
        expect(searchProblems({ sort: "random" })).toEqual({ sort: "Choose a valid sort." });
        expect(searchProblems({ date: "2026-02-30" })).toEqual({
            date: "Enter a real date as YYYY-MM-DD.",
        });
        expect(searchProblems({ page: "0" })).toEqual({ page: "Page must be 1 or more." });
        expect(searchProblems({ page: "1.5" })).toEqual({ page: "Page must be a whole number." });
        expect(searchProblems({ page: "x" })).toEqual({ page: "Page must be a whole number." });
        expect(searchProblems({ page: "100001" })).toEqual({ page: "Page is too large." });
        expect(searchProblems({ q: "a".repeat(101) })).toEqual({
            q: "Use 100 characters or fewer.",
        });
        expect(searchProblems({ venue: "a".repeat(121), category: "b".repeat(61) })).toEqual({
            venue: "Use 120 characters or fewer.",
            category: "Use 60 characters or fewer.",
        });
    });
});
