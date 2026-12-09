import { describe, expect, it } from "vitest";
import {
    errorKind,
    failureText,
    mapEventErrors,
    serverMessage,
} from "../src/mods/admin-events/lib/serverErrors.js";

const failed = (status, data) => ({ response: { status, data } });
const draft = {
    date: "Sat, Sep 12, 2099",
    showTime: "20:30",
    tiers: [{ id: "t-a" }, { id: "t-b" }, { id: "t-c" }],
};
const invalid = (errors) => failed(422, { message: "Check the highlighted fields.", errors });

describe("errorKind", () => {
    it("names each answer the editor treats differently", () => {
        expect(errorKind(failed(401))).toBe("session");
        expect(errorKind(failed(403))).toBe("forbidden");
        expect(errorKind(failed(404))).toBe("missing");
        expect(errorKind(failed(409))).toBe("conflict");
        expect(errorKind(failed(422))).toBe("invalid");
        expect(errorKind(failed(500))).toBe("unknown");
        expect(errorKind(new Error("Network Error"))).toBe("unknown");
        expect(errorKind(undefined)).toBe("unknown");
    });
});

describe("mapEventErrors", () => {
    it("puts field keys on the Details fields, startsAt and gatesAt on the time boxes", () => {
        const { details, tiers, other } = mapEventErrors(
            invalid({
                title: "Use 120 characters or fewer.",
                city: "Enter the city.",
                category: "Choose one of: P-Pop, OPM, Bands, Comedy, Festivals.",
                startsAt: "Pick a time in the future.",
                gatesAt: "Gates must open before the event starts.",
            }),
            draft,
        );
        expect(details).toEqual({
            title: "Use 120 characters or fewer.",
            city: "Enter the city.",
            category: "Choose one of: P-Pop, OPM, Bands, Comedy, Festivals.",
            showTime: "Pick a time in the future.",
            gatesTime: "Gates must open before the event starts.",
        });
        expect(tiers).toEqual({});
        expect(other).toEqual([]);
    });

    it("startsAt goes to the date box when the date is not a date", () => {
        const { details } = mapEventErrors(invalid({ startsAt: "Enter a valid date and time." }), {
            ...draft,
            date: "soon",
        });
        expect(details).toEqual({ date: "Enter a valid date and time." });
    });

    it("maps tiers.N.field to the tier at that position", () => {
        const { tiers, other } = mapEventErrors(
            invalid({
                "tiers.0.quantity": "Quantity must be 100,000 or fewer.",
                "tiers.2.salesEndAt": "Sales must end before the event starts.",
                "tiers.2.price": "Price must be above 0.",
            }),
            draft,
        );
        expect(tiers).toEqual({
            "t-a": { quantity: "Quantity must be 100,000 or fewer." },
            "t-c": {
                salesEndAt: "Sales must end before the event starts.",
                price: "Price must be above 0.",
            },
        });
        expect(other).toEqual([]);
    });

    it("lists what has no field on screen, with a short name when there is one", () => {
        const { details, tiers, other } = mapEventErrors(
            invalid({
                tiers: "Use 5 tiers or fewer.",
                "acts.3": "Use 60 characters or fewer.",
                "faq.0.q": "Enter the question.",
                pick: "Only a published, listed event that has not started can be the pick.",
                "tiers.9.name": "Enter a tier name.",
                "tiers.0.description": "Use 300 characters or fewer.",
                somethingNew: "Look at this.",
            }),
            draft,
        );
        expect(details).toEqual({});
        expect(tiers).toEqual({});
        expect(other).toEqual([
            "Tickets: Use 5 tiers or fewer.",
            "Lineup: Use 60 characters or fewer.",
            "FAQ: Enter the question.",
            "Pick of the week: Only a published, listed event that has not started can be the pick.",
            "Tickets: Enter a tier name.",
            "Tickets: Use 300 characters or fewer.",
            "Look at this.",
        ]);
    });

    it("ignores anything that is not a 422 with errors", () => {
        const empty = { details: {}, tiers: {}, other: [] };
        expect(
            mapEventErrors(failed(409, { message: "No.", errors: { title: "x" } }), draft),
        ).toEqual(empty);
        expect(mapEventErrors(failed(422, { message: "No." }), draft)).toEqual(empty);
        expect(mapEventErrors(new Error("Network Error"), draft)).toEqual(empty);
        expect(mapEventErrors(invalid({ title: 5 }), draft)).toEqual(empty);
    });
});

describe("failureText", () => {
    const connection = "We could not save. Check your connection and try again.";

    it("uses the server's sentence for a 409, a 403 and a 404", () => {
        expect(
            failureText(
                failed(409, { message: "A cancelled event cannot be changed." }),
                connection,
            ),
        ).toBe("A cancelled event cannot be changed.");
        expect(failureText(failed(403, { message: "Administrators only." }), connection)).toBe(
            "Administrators only.",
        );
        expect(failureText(failed(404, { message: "Event not found." }), connection)).toBe(
            "Event not found.",
        );
    });

    it("says check the highlighted fields for a 422", () => {
        expect(failureText(invalid({ title: "x" }), connection)).toBe(
            "Check the highlighted fields.",
        );
        expect(failureText(failed(422, {}), connection)).toBe("Check the highlighted fields.");
    });

    it("falls back to the connection text when there is no answer, a 5xx or no sentence", () => {
        expect(failureText(new Error("Network Error"), connection)).toBe(connection);
        expect(failureText(failed(500, { message: "Boom." }), connection)).toBe(connection);
        expect(failureText(failed(409, {}), connection)).toBe(connection);
        expect(serverMessage(failed(409, { message: 5 }))).toBe("");
    });
});
