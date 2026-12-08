import { describe, expect, it } from "vitest";
import {
    COMPANY_MAX,
    enquiryRef,
    NOTES_MAX,
    validateEnquiry,
} from "../src/mods/enquiries/lib/enquiry.js";

const good = {
    partySize: 6,
    occasion: "company",
    company: "",
    mobile: "0917 555 0142",
    notes: "",
};

describe("validateEnquiry", () => {
    it("accepts a complete enquiry", () => {
        expect(validateEnquiry(good, { maxParty: 8 })).toEqual({});
    });

    it("keeps the party size from 1 to the box size", () => {
        expect(validateEnquiry({ ...good, partySize: 0 }, { maxParty: 8 }).partySize).toBeTruthy();
        expect(validateEnquiry({ ...good, partySize: 9 }, { maxParty: 8 }).partySize).toBeTruthy();
        expect(
            validateEnquiry({ ...good, partySize: 1.5 }, { maxParty: 8 }).partySize,
        ).toBeTruthy();
        expect(validateEnquiry({ ...good, partySize: 8 }, { maxParty: 8 })).toEqual({});
    });

    it("needs a known occasion", () => {
        for (const value of ["friends", "company", "other"]) {
            expect(validateEnquiry({ ...good, occasion: value })).toEqual({});
        }
        expect(validateEnquiry({ ...good, occasion: "fax" }).occasion).toBeTruthy();
        expect(validateEnquiry({ ...good, occasion: "" }).occasion).toBeTruthy();
    });

    it("needs a mobile number", () => {
        expect(validateEnquiry({ ...good, mobile: "" }).mobile).toContain("mobile number");
        expect(validateEnquiry({ ...good, mobile: "   " }).mobile).toBeTruthy();
    });

    it("limits the company name", () => {
        expect(validateEnquiry({ ...good, company: "a".repeat(COMPANY_MAX) })).toEqual({});
        expect(
            validateEnquiry({ ...good, company: "a".repeat(COMPANY_MAX + 1) }).company,
        ).toBeTruthy();
        expect(COMPANY_MAX).toBe(80);
    });

    it("checks the Philippine format when a number is given", () => {
        expect(validateEnquiry({ ...good, mobile: "12345" }).mobile).toBeTruthy();
        expect(validateEnquiry({ ...good, mobile: "+63 917 555 0142" })).toEqual({});
    });

    it("limits the notes", () => {
        expect(validateEnquiry({ ...good, notes: "a".repeat(NOTES_MAX) })).toEqual({});
        expect(validateEnquiry({ ...good, notes: "a".repeat(NOTES_MAX + 1) }).notes).toBeTruthy();
    });
});

describe("enquiryRef", () => {
    it("is ENQ-YYMMDD-NNNN", () => {
        expect(enquiryRef("2026-04-18T20:00:00+08:00", 93)).toBe("ENQ-260418-0093");
    });

    it("uses the event date in Manila time", () => {
        // 17:00 UTC on Apr 17 is already Apr 18 in Manila.
        expect(enquiryRef("2026-04-17T17:00:00Z", 1)).toBe("ENQ-260418-0001");
    });
});
