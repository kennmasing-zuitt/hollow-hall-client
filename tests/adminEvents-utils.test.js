import { describe, expect, it } from "vitest";
import {
    formatGross,
    formatDateText,
    formatDateTimeText,
    fromDateTimeInput,
    fromPht,
    isReady,
    newTier,
    normalizeTime,
    parseDateText,
    parseDateTimeText,
    validateTime,
    VISIBILITY_OPTIONS,
    parseAdminQuery,
    readyCheck,
    refundLabel,
    soldLabel,
    statusLabel,
    toAdminQuery,
    toDateInput,
    toDateTimeInput,
    toPayload,
    toDraft,
    toTimeInput,
    validateDetails,
    validateTier,
    validateTiers,
    EVENT_CATEGORIES,
    EVENT_LIMITS,
    startsAtOf,
    tierCountError,
} from "../src/mods/admin-events/lib/adminEvents.js";

const details = {
    title: "SB19 · Wakas at Simula",
    date: "2026-04-18",
    gatesTime: "16:00",
    showTime: "18:00",
    venue: "SMDC Festival Grounds",
    city: "Parañaque",
    ageLimit: "7 and up",
};

// The fixtures are dated spring 2026: the clock is pinned before them.
const NOW = Date.parse("2026-03-01T00:00:00+08:00");

const tier = (extra = {}) => ({
    id: "t1",
    name: "General admission",
    type: "ga",
    price: 2500,
    quantity: 100,
    sold: 0,
    salesStartAt: "2026-03-01T10:00:00+08:00",
    salesEndAt: "2026-04-17T12:00:00+08:00",
    benefits: [],
    waitlist: false,
    ...extra,
});

const readyEvent = (extra = {}) => ({
    title: "SB19",
    acts: [],
    startsAt: "2026-04-18T18:00:00+08:00",
    gatesAt: "2026-04-18T16:00:00+08:00",
    venue: "SMDC",
    city: "Parañaque",
    ageLimit: "All ages",
    photoId: "sb19-crimzone",
    tiers: [tier()],
    ...extra,
});

describe("labels and numbers", () => {
    it("soldLabel uses thousands separators", () => {
        expect(soldLabel(18420, 25000)).toBe("18,420 / 25,000");
        expect(soldLabel(0, 180)).toBe("0 / 180");
    });

    it("formatGross shortens pesos", () => {
        expect(formatGross(52_440_000)).toBe("₱52.4M");
        expect(formatGross(96_672_000)).toBe("₱96.7M");
        expect(formatGross(10_000_000)).toBe("₱10M");
        expect(formatGross(253_600)).toBe("₱254K");
        expect(formatGross(999_900)).toBe("₱1M");
        expect(formatGross(900)).toBe("₱900");
        expect(formatGross(0)).toBe("₱0");
    });

    it("statusLabel names each status", () => {
        expect(statusLabel("on_sale")).toBe("On sale");
        expect(statusLabel("draft")).toBe("Draft");
        expect(statusLabel("past")).toBe("Past");
        expect(statusLabel("cancelled")).toBe("Cancelled");
    });
});

describe("PHT conversion", () => {
    it("reads the Manila wall clock, whatever offset the ISO text has", () => {
        expect(toDateInput("2026-04-18T18:00:00+08:00")).toBe("2026-04-18");
        expect(toTimeInput("2026-04-18T18:00:00+08:00")).toBe("18:00");
        // 20:00 UTC on the 17th is 04:00 on the 18th in Manila.
        expect(toDateInput("2026-04-17T20:00:00Z")).toBe("2026-04-18");
        expect(toTimeInput("2026-04-17T20:00:00Z")).toBe("04:00");
        expect(toDateTimeInput("2026-04-18T18:00:00+08:00")).toBe("2026-04-18T18:00");
    });

    it("round trips to a +08:00 ISO string", () => {
        const iso = fromPht("2026-04-18", "18:00");
        expect(iso).toBe("2026-04-18T18:00:00+08:00");
        expect(toDateInput(iso)).toBe("2026-04-18");
        expect(toTimeInput(iso)).toBe("18:00");
        const local = fromDateTimeInput("2026-03-01T10:00");
        expect(local).toBe("2026-03-01T10:00:00+08:00");
        expect(toDateTimeInput(local)).toBe("2026-03-01T10:00");
    });

    it("gives empty values for missing or bad input", () => {
        expect(fromPht("", "18:00")).toBe("");
        expect(fromPht("2026-04-18", "")).toBe("");
        expect(fromDateTimeInput("")).toBeNull();
        expect(toDateInput("")).toBe("");
        expect(toTimeInput(undefined)).toBe("");
        expect(toDateTimeInput("nope")).toBe("");
    });

    it("the draft converts to the payload and back without changing", () => {
        const event = readyEvent();
        const payload = toPayload(toDraft(event));
        expect(payload.startsAt).toBe(event.startsAt);
        expect(payload.gatesAt).toBe(event.gatesAt);
        expect(payload.tiers).toEqual(event.tiers);
    });
});

describe("validateDetails", () => {
    it("passes complete details", () => {
        expect(validateDetails(details, { now: NOW })).toEqual({});
    });

    it("flags every empty required field", () => {
        const errors = validateDetails({
            title: " ",
            date: "",
            gatesTime: "",
            showTime: "",
            venue: "",
            city: "",
            ageLimit: "",
        });
        expect(Object.keys(errors).sort()).toEqual(
            ["ageLimit", "city", "date", "gatesTime", "showTime", "title", "venue"].sort(),
        );
    });

    it("gates cannot open after the show starts", () => {
        const errors = validateDetails({ ...details, gatesTime: "19:00" });
        expect(errors.gatesTime).toMatch(/before the show/);
    });
});

describe("validateTier", () => {
    it("passes a complete tier", () => {
        expect(validateTier(tier())).toEqual({});
    });

    it("price must be above 0", () => {
        expect(validateTier(tier({ price: 0 })).price).toBeTruthy();
        expect(validateTier(tier({ price: -5 })).price).toBeTruthy();
        expect(validateTier(tier({ price: null })).price).toBeTruthy();
    });

    it("quantity is a whole number, 1 or more, and not below tickets sold", () => {
        expect(validateTier(tier({ quantity: 0 })).quantity).toBeTruthy();
        expect(validateTier(tier({ quantity: 2.5 })).quantity).toBeTruthy();
        expect(validateTier(tier({ quantity: 50, sold: 80 })).quantity).toMatch(/80/);
        expect(validateTier(tier({ quantity: 80, sold: 80 }))).toEqual({});
    });

    it("sales must end after they start", () => {
        const errors = validateTier(
            tier({
                salesStartAt: "2026-04-01T10:00:00+08:00",
                salesEndAt: "2026-04-01T10:00:00+08:00",
            }),
        );
        expect(errors.salesEndAt).toBeTruthy();
        expect(validateTier(tier({ salesStartAt: null })).salesStartAt).toBeTruthy();
    });

    it("needs a name and a known type", () => {
        expect(validateTier(tier({ name: "" })).name).toBeTruthy();
        expect(validateTier(tier({ type: "x" })).type).toBeTruthy();
    });

    it("newTier is blank, has its own id and fails validation", () => {
        const a = newTier();
        const b = newTier();
        expect(a.id).not.toBe(b.id);
        expect(a.benefits).toEqual([]);
        expect(Object.keys(validateTier(a))).toContain("name");
    });
});

describe("readyCheck", () => {
    const failing = (event) =>
        readyCheck(event, { now: NOW })
            .filter((item) => !item.ok)
            .map((item) => item.key);

    it("is ready when everything is in place", () => {
        expect(isReady(readyCheck(readyEvent(), { now: NOW }))).toBe(true);
    });

    it("needs a cover photo", () => {
        expect(failing(readyEvent({ photoId: "" }))).toEqual(["cover"]);
    });

    it("needs complete details", () => {
        expect(failing(readyEvent({ venue: "" }))).toEqual(["details"]);
    });

    it("needs at least one tier", () => {
        expect(failing(readyEvent({ tiers: [] }))).toEqual(["tiers"]);
        expect(
            readyCheck(readyEvent({ tiers: [] }), { now: NOW }).find((i) => i.key === "tiers")
                .label,
        ).toBe("At least 1 ticket tier");
    });

    it("needs every tier to be valid", () => {
        expect(failing(readyEvent({ tiers: [tier(), tier({ id: "t2", price: 0 })] }))).toEqual([
            "tiers",
        ]);
    });

    it("needs sales to end before the show", () => {
        const late = tier({ salesEndAt: "2026-04-19T12:00:00+08:00" });
        expect(failing(readyEvent({ tiers: [late] }))).toEqual(["tiers"]);
    });

    it("has the five lines of the Figma frame, with the tier count in the label", () => {
        const items = readyCheck(readyEvent({ tiers: [tier(), tier({ id: "t2" })] }), { now: NOW });
        expect(items.map((i) => i.label)).toEqual([
            "Cover photo and credit",
            "Date, gates and venue",
            "2 tiers, prices all-in",
            "Cancellation policy: paid tickets via organiser",
            "Seat map (optional, not used)",
        ]);
        expect(readyCheck(readyEvent(), { now: NOW })[2].label).toBe("1 tier, prices all-in");
    });

    it("the cancellation line is always ok and the seat map line is neutral", () => {
        const items = readyCheck(readyEvent({ tiers: [], photoId: "", venue: "" }), { now: NOW });
        expect(items.find((i) => i.key === "cancellation").ok).toBe(true);
        const seatMap = items.find((i) => i.key === "seatmap");
        expect(seatMap).toMatchObject({ ok: true, neutral: true });
        // Only the three real lines can stop Publish.
        expect(items.filter((i) => !i.ok).map((i) => i.key)).toEqual(["cover", "details", "tiers"]);
    });

    it("a Skybox tier needs no price, quantity or sales window", () => {
        const skybox = tier({
            id: "box",
            name: "Skybox",
            type: "enquire",
            price: null,
            quantity: null,
            salesStartAt: null,
            salesEndAt: null,
        });
        expect(validateTier(skybox)).toEqual({});
        expect(failing(readyEvent({ tiers: [skybox] }))).toEqual([]);
        expect(validateTier({ ...skybox, name: "" })).toEqual({ name: "Enter a tier name." });
    });
});

describe("date and time as text (EBS-45)", () => {
    it("formats and parses the date text, both ways", () => {
        expect(formatDateText("2026-04-18")).toBe("Sat, Apr 18, 2026");
        expect(parseDateText("Sat, Apr 18, 2026")).toBe("2026-04-18");
        expect(parseDateText(formatDateText("2099-09-12"))).toBe("2099-09-12");
        // Also lenient: no weekday, or an ISO date.
        expect(parseDateText("Apr 18, 2026")).toBe("2026-04-18");
        expect(parseDateText("2026-04-18")).toBe("2026-04-18");
    });

    it("rejects text that is not a real date", () => {
        for (const text of ["", "soon", "Feb 31, 2026", "Sat, Foo 18, 2026", "2026-13-01"]) {
            expect(parseDateText(text)).toBe("");
        }
        expect(formatDateText("nope")).toBe("");
    });

    it("accepts only 24-hour times", () => {
        expect(validateTime("18:00")).toBe("");
        expect(validateTime("09:05")).toBe("");
        expect(validateTime("")).toBe("");
        for (const text of ["24:00", "6pm", "18:60", "1800"]) {
            expect(validateTime(text)).toBe("Use 24-hour time, like 18:00.");
        }
        expect(normalizeTime("9:00")).toBe("09:00");
        expect(normalizeTime("6pm")).toBe("");
    });

    it("validateDetails explains a bad date or time", () => {
        const errors = validateDetails({
            ...details,
            date: "tomorrow",
            gatesTime: "6pm",
            showTime: "25:00",
        });
        expect(errors.date).toBe("Use a date like Sat, Apr 18, 2026.");
        expect(errors.gatesTime).toBe("Use 24-hour time, like 18:00.");
        expect(errors.showTime).toBe("Use 24-hour time, like 18:00.");
    });

    it("formats and parses the sales date and time", () => {
        const iso = "2026-03-03T10:00:00+08:00";
        expect(formatDateTimeText(iso)).toBe("Mar 3 · 10:00");
        expect(formatDateTimeText(iso, { suffix: " PHT", separator: ", " })).toBe(
            "Mar 3, 10:00 PHT",
        );
        expect(parseDateTimeText("Mar 3 · 10:00", iso)).toBe(iso);
        expect(parseDateTimeText("Mar 3, 10:00 PHT", iso)).toBe(iso);
        expect(parseDateTimeText("Mar 3, 2027 · 10:00")).toBe("2027-03-03T10:00:00+08:00");
        expect(parseDateTimeText("Mar 3 · 25:00", iso)).toBeNull();
        expect(parseDateTimeText("whenever", iso)).toBeNull();
    });
});

describe("the draft keeps the new fields (EBS-45)", () => {
    const full = readyEvent({
        headliner: "SB19",
        presentedBy: "Live Nation PH × 1Z Entertainment",
        description: "A homecoming.",
        weather: "Open-air",
        goodToKnow: { idRequired: true },
        photoCredit: "Aprienne JC · CC BY 2.0",
        goLive: "2026-03-01T09:00:00+08:00",
        salesStartAt: "2026-03-03T10:00:00+08:00",
    });

    it("toDraft shows the date as text and fills the Good to know defaults", () => {
        const draft = toDraft(full);
        expect(draft).toMatchObject({
            date: "Sat, Apr 18, 2026",
            gatesTime: "16:00",
            showTime: "18:00",
            headliner: "SB19",
            weather: "Open-air",
            photoCredit: "Aprienne JC · CC BY 2.0",
            goLive: "2026-03-01T09:00:00+08:00",
        });
        expect(draft.goodToKnow).toEqual({
            idRequired: true,
            filmed: true,
            parking: true,
            pwd: true,
        });
        expect(toDraft(readyEvent()).goodToKnow).toEqual({
            idRequired: false,
            filmed: true,
            parking: true,
            pwd: true,
        });
        expect(toDraft(readyEvent()).goLive).toBe("now");
    });

    it("toPayload sends ISO times with +08:00, unchanged, plus the new fields", () => {
        const payload = toPayload(toDraft(full));
        expect(payload).toMatchObject({
            startsAt: "2026-04-18T18:00:00+08:00",
            gatesAt: "2026-04-18T16:00:00+08:00",
            headliner: "SB19",
            presentedBy: "Live Nation PH × 1Z Entertainment",
            description: "A homecoming.",
            weather: "Open-air",
            photoCredit: "Aprienne JC · CC BY 2.0",
            goLive: "2026-03-01T09:00:00+08:00",
            salesStartAt: "2026-03-03T10:00:00+08:00",
        });
        expect(payload.goodToKnow.idRequired).toBe(true);
    });

    it("typed text turns into the same ISO payload", () => {
        const draft = { ...toDraft(full), date: "Sun, Apr 19, 2026", gatesTime: "9:30" };
        const payload = toPayload(draft);
        expect(payload.startsAt).toBe("2026-04-19T18:00:00+08:00");
        expect(payload.gatesAt).toBe("2026-04-19T09:30:00+08:00");
        // Text that is not a date sends nothing, so the server keeps its own check.
        expect(toPayload({ ...draft, date: "soon" }).startsAt).toBe("");
    });

    it("a new tier has the new fields", () => {
        expect(newTier()).toMatchObject({ ageRule: "", releaseLabel: "", boxes: null });
    });
});

describe("list address", () => {
    it("reads and writes ?q, status and page, dropping junk and defaults", () => {
        expect(parseAdminQuery({ q: " sb ", status: "draft", page: "3" })).toEqual({
            q: "sb",
            status: "draft",
            page: 3,
        });
        expect(parseAdminQuery({ status: "nope", page: "-2" })).toEqual({
            q: "",
            status: "",
            page: 1,
        });
        expect(toAdminQuery({ q: "", status: "on_sale", page: 1 })).toEqual({ status: "on_sale" });
        expect(toAdminQuery({ q: "bini", page: 2 })).toEqual({ q: "bini", page: "2" });
    });
});

describe("visibility and waitlist (EBS-21)", () => {
    it("offers Public and Unlisted (link only)", () => {
        expect(VISIBILITY_OPTIONS.map((o) => [o.value, o.label])).toEqual([
            ["public", "Public"],
            ["unlisted", "Unlisted (link only)"],
        ]);
    });

    it("a new tier has the waitlist off", () => {
        expect(newTier().waitlist).toBe(false);
    });

    it("toDraft defaults to public and keeps the waitlist", () => {
        expect(toDraft(readyEvent()).visibility).toBe("public");
        const draft = toDraft(
            readyEvent({ visibility: "unlisted", tiers: [tier({ waitlist: true })] }),
        );
        expect(draft.visibility).toBe("unlisted");
        expect(draft.tiers[0].waitlist).toBe(true);
        expect(toDraft(readyEvent({ visibility: "junk" })).visibility).toBe("public");
    });

    it("toPayload sends the visibility and the waitlist", () => {
        const payload = toPayload(
            toDraft(readyEvent({ visibility: "unlisted", tiers: [tier({ waitlist: true })] })),
        );
        expect(payload.visibility).toBe("unlisted");
        expect(payload.tiers[0].waitlist).toBe(true);
    });
});

describe("the server's limits (EBS-97)", () => {
    const over = (n) => "x".repeat(n);
    const check = (extra) => validateDetails({ ...details, ...extra }, { now: NOW });

    it("states the numbers of the server once", () => {
        expect(EVENT_LIMITS).toMatchObject({ tiers: 5, tierName: 60, quantity: 100000, acts: 12 });
        expect(EVENT_CATEGORIES).toEqual(["P-Pop", "OPM", "Bands", "Comedy", "Festivals"]);
    });

    it("refuses text over each limit and takes the limit itself", () => {
        for (const [key, max] of [
            ["title", 120],
            ["headliner", 80],
            ["presentedBy", 120],
            ["description", 200],
            ["venue", 120],
            ["city", 60],
        ]) {
            expect(check({ [key]: over(max) })[key], `${key} at ${max}`).toBeUndefined();
            expect(check({ [key]: over(max + 1) })[key], `${key} at ${max + 1}`).toBeTruthy();
        }
    });

    it("needs the city, and only a listed category", () => {
        expect(check({ city: " " }).city).toBe("Enter the city.");
        expect(check({ category: "" }).category).toBeUndefined();
        expect(check({ category: "Bands" }).category).toBeUndefined();
        expect(check({ category: "Opera" }).category).toBeTruthy();
    });

    it("takes 12 acts of 60 characters, not 13 or 61", () => {
        const twelve = Array.from({ length: 12 }, (_, i) => `Act ${i}`);
        expect(check({ acts: twelve }).acts).toBeUndefined();
        expect(check({ acts: [...twelve, "Act 12"] }).acts).toBeTruthy();
        expect(check({ acts: [over(60)] }).acts).toBeUndefined();
        expect(check({ acts: [over(61)] }).acts).toBeTruthy();
    });

    it("gates must open strictly before the show", () => {
        expect(check({ gatesTime: "18:00" }).gatesTime).toMatch(/before the show/);
        expect(check({ gatesTime: "17:59" }).gatesTime).toBeUndefined();
    });

    it("only a changed start must be in the future, like the server", () => {
        const saved = { startsAt: "2026-04-18T18:00:00+08:00" };
        const later = Date.parse("2026-05-01T00:00:00+08:00");
        expect(validateDetails(details, { now: later }).showTime).toBe(
            "Pick a time in the future.",
        );
        expect(validateDetails(details, { saved, now: later }).showTime).toBeUndefined();
        expect(
            validateDetails({ ...details, showTime: "19:00" }, { saved, now: later }).showTime,
        ).toBe("Pick a time in the future.");
    });

    it("a tier takes quantity 100,000 but not 100,001, and 60 characters of name but not 61", () => {
        expect(validateTier(tier({ quantity: 100000 })).quantity).toBeUndefined();
        expect(validateTier(tier({ quantity: 100001 })).quantity).toBe(
            "Quantity must be 100,000 or fewer.",
        );
        expect(validateTier(tier({ name: over(60) })).name).toBeUndefined();
        expect(validateTier(tier({ name: over(61) })).name).toBeTruthy();
    });

    it("a quantity below the tickets sold is refused", () => {
        expect(validateTier(tier({ quantity: 9, sold: 10 })).quantity).toMatch(/10 tickets/);
    });

    it("a price has at most 2 decimals", () => {
        expect(validateTier(tier({ price: 2500.5 })).price).toBeUndefined();
        expect(validateTier(tier({ price: 19.99 })).price).toBeUndefined();
        expect(validateTier(tier({ price: 2500.555 })).price).toBe(
            "Price can have at most 2 decimals.",
        );
    });

    it("sales may end at the start of the show, not after it", () => {
        const startsAt = "2026-04-18T18:00:00+08:00";
        expect(validateTier(tier({ salesEndAt: startsAt }), startsAt).salesEndAt).toBeUndefined();
        expect(
            validateTier(tier({ salesEndAt: "2026-04-18T18:01:00+08:00" }), startsAt).salesEndAt,
        ).toBe("Sales must end before the event starts.");
    });

    it("validateTiers names the tiers with a problem by id", () => {
        const found = validateTiers([tier(), tier({ id: "t2", price: 0 })]);
        expect(Object.keys(found)).toEqual(["t2"]);
        expect(found.t2.price).toBeTruthy();
    });

    it("six tiers are too many; five are fine", () => {
        const list = (n) => Array.from({ length: n }, (_, i) => tier({ id: `t${i}` }));
        expect(tierCountError(list(5))).toBe("");
        expect(tierCountError(list(6))).toBe("Use 5 tiers or fewer.");
        const ready = (n) => readyCheck(readyEvent({ tiers: list(n) }), { now: NOW });
        expect(ready(5).find((i) => i.key === "tiers").ok).toBe(true);
        expect(ready(6).find((i) => i.key === "tiers").ok).toBe(false);
    });

    it("a draft needs a future start to publish; a published event keeps its own", () => {
        const late = Date.parse("2026-05-01T00:00:00+08:00");
        const detailsOk = (opts) =>
            readyCheck(readyEvent(), opts).find((i) => i.key === "details").ok;
        expect(detailsOk({ now: late })).toBe(false);
        expect(detailsOk({ now: late, saved: { ...readyEvent(), status: "draft" } })).toBe(false);
        expect(detailsOk({ now: late, saved: { ...readyEvent(), status: "on_sale" } })).toBe(true);
    });

    it("the payload sends the flat venue, city and category, never a venue object", () => {
        const payload = toPayload(
            toDraft({ ...readyEvent(), venue: "SMDC", city: "Taguig", category: "OPM" }),
        );
        expect(payload).toMatchObject({ venue: "SMDC", city: "Taguig", category: "OPM" });
        expect(typeof payload.venue).toBe("string");
        expect(payload).not.toHaveProperty("venueName");
        expect(startsAtOf(toDraft(readyEvent()))).toBe("2026-04-18T18:00:00+08:00");
    });
});

describe("refundLabel (EBS-97)", () => {
    it("says Refunded only when the server says so and refunds were started", () => {
        expect(refundLabel({ refunded: true, refundedCount: 40 })).toBe("Refunded");
    });

    it("says Refunds started while the refunds are not all confirmed", () => {
        expect(refundLabel({ refunded: false, refundedCount: 12 })).toBe("Refunds started");
    });

    it("shows a dash when there were no bookings", () => {
        expect(refundLabel({ refunded: true, refundedCount: 0 })).toBe("—");
        expect(refundLabel({ refunded: false })).toBe("—");
    });
});
