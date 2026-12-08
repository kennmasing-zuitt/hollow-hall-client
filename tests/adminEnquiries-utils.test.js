import { describe, expect, it } from "vitest";
import {
    REPLY_MAX,
    STATUS_FILTERS,
    enquiryStatusLabel,
    parseEnquiriesQuery,
    toEnquiriesQuery,
    validateReply,
} from "../src/mods/admin-enquiries/lib/adminEnquiries.js";

describe("validateReply", () => {
    it("accepts a normal reply", () => {
        expect(validateReply("We can hold a box for you.")).toBe("");
        expect(validateReply("a".repeat(REPLY_MAX))).toBe("");
    });

    it("rejects an empty or blank reply", () => {
        for (const value of ["", "   ", "\n\t", null, undefined]) {
            expect(validateReply(value)).toBe("Write a reply before you send it.");
        }
    });

    it("rejects a reply that is too long", () => {
        expect(validateReply("a".repeat(REPLY_MAX + 1))).toBe(
            `Use ${REPLY_MAX} characters or fewer.`,
        );
        // Spaces around the text do not count.
        expect(validateReply(`  ${"a".repeat(REPLY_MAX)}  `)).toBe("");
    });
});

describe("enquiries query", () => {
    it("reads the status and the page", () => {
        expect(parseEnquiriesQuery({ status: "new", page: "2" })).toEqual({
            status: "new",
            page: 2,
        });
    });

    it("drops bad values", () => {
        expect(parseEnquiriesQuery({ status: "spam", page: "-3" })).toEqual({
            status: "",
            page: 1,
        });
        expect(parseEnquiriesQuery({ status: ["replied"], page: ["x"] })).toEqual({
            status: "replied",
            page: 1,
        });
        expect(parseEnquiriesQuery()).toEqual({ status: "", page: 1 });
    });

    it("writes only what differs from the default", () => {
        expect(toEnquiriesQuery({ status: "replied", page: 3 })).toEqual({
            status: "replied",
            page: "3",
        });
        expect(toEnquiriesQuery({ status: "", page: 1 })).toEqual({});
        expect(toEnquiriesQuery({ status: "nope", page: "1" })).toEqual({});
    });
});

describe("status labels", () => {
    it("names each status", () => {
        expect(enquiryStatusLabel("new")).toBe("New");
        expect(enquiryStatusLabel("replied")).toBe("Replied");
        expect(enquiryStatusLabel("other")).toBe("");
        expect(enquiryStatusLabel("")).toBe("");
    });

    it("offers All, New and Replied as filters", () => {
        expect(STATUS_FILTERS.map((item) => item.label)).toEqual(["All", "New", "Replied"]);
    });
});
