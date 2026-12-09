import { describe, expect, it } from "vitest";
import {
    DELIVERY_STATUSES,
    NOT_SENT_MESSAGE,
    REPLY_MAX,
    STATUS_FILTERS,
    UNKNOWN_REPLY_MESSAGE,
    deliveryLabel,
    enquiryStatusLabel,
    parseEnquiriesQuery,
    replyOutcome,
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

describe("reply boundaries (trimmed, as the server counts them)", () => {
    it("accepts 1 and 2000 characters and refuses 0 and 2001", () => {
        expect(validateReply("a")).toBe("");
        expect(validateReply("a".repeat(2000))).toBe("");
        expect(validateReply("")).toBe("Write a reply before you send it.");
        expect(validateReply("a".repeat(2001))).toBe("Use 2000 characters or fewer.");
        expect(validateReply(` ${"a".repeat(2000)} `)).toBe("");
        expect(validateReply(` ${"a".repeat(2001)} `)).toBe("Use 2000 characters or fewer.");
    });
});

describe("delivery labels", () => {
    it("names each delivery status", () => {
        expect(DELIVERY_STATUSES).toEqual(["queued", "sent", "failed"]);
        expect(deliveryLabel("queued")).toBe("Queued");
        expect(deliveryLabel("sent")).toBe("Sent");
        expect(deliveryLabel("failed")).toBe("Failed");
        expect(deliveryLabel("other")).toBe("");
        expect(deliveryLabel(undefined)).toBe("");
    });
});

describe("replyOutcome", () => {
    const failure = (status, data) => ({ response: { status, data } });

    it("reads a 422 as the server's text for the box", () => {
        const error = failure(422, {
            message: "Use 2000 characters or fewer.",
            errors: { message: "Use 2000 characters or fewer." },
        });
        expect(replyOutcome(error)).toEqual({
            kind: "validation",
            message: "Use 2000 characters or fewer.",
        });
        expect(replyOutcome(failure(422, { message: "Check it." })).message).toBe("Check it.");
    });

    it("reads a 409 as in flight, with the server's text", () => {
        expect(
            replyOutcome(failure(409, { message: "This reply is already being sent." })),
        ).toEqual({ kind: "in-flight", message: "This reply is already being sent." });
        expect(
            replyOutcome(failure(409, { message: "This enquiry has too many replies." })).message,
        ).toBe("This enquiry has too many replies.");
    });

    it("reads a 502 as saved but not sent", () => {
        expect(replyOutcome(failure(502, { message: NOT_SENT_MESSAGE }))).toEqual({
            kind: "not-sent",
            message: NOT_SENT_MESSAGE,
        });
    });

    it("treats no answer, a 500 and anything unreadable as unknown", () => {
        for (const error of [
            new Error("Network Error"),
            failure(500, { message: "Something went wrong." }),
            failure(504, undefined),
            failure(404, { message: "Enquiry not found." }),
            null,
            undefined,
        ]) {
            expect(replyOutcome(error)).toEqual({
                kind: "unknown",
                message: UNKNOWN_REPLY_MESSAGE,
            });
        }
    });
});
