import { describe, expect, it } from "vitest";
import {
    ACCOUNT_LINKS,
    PROFILE_FIELDS,
    formatMemberSince,
    fullNameOf,
    initialsOf,
    PHOTO_LIMITS,
    isProfileDirty,
    normalizeMobile,
    normalizeProfile,
    validateProfile,
} from "../src/mods/account/lib/profile.js";

const ana = {
    firstName: "Ana",
    lastName: "Reyes",
    mobile: "+63 917 555 0142",
    city: "Makati City",
};

describe("validateProfile", () => {
    it("accepts a complete profile and one with empty mobile and city", () => {
        expect(validateProfile(ana)).toEqual({});
        expect(validateProfile({ firstName: "A", lastName: "B", mobile: "", city: "" })).toEqual(
            {},
        );
    });

    it("trims names before counting: 50 characters plus spaces is fine, 51 is not", () => {
        expect(validateProfile({ ...ana, firstName: ` ${"a".repeat(50)} ` })).toEqual({});
        expect(validateProfile({ ...ana, firstName: ` ${"a".repeat(51)} ` }).firstName).toBe(
            "Use 50 characters or fewer.",
        );
    });

    it("needs a first and last name, ignoring spaces", () => {
        const errors = validateProfile({ ...ana, firstName: "   ", lastName: "" });
        expect(errors.firstName).toBeTruthy();
        expect(errors.lastName).toBeTruthy();
    });

    it("limits names to 50 and city to 60 characters", () => {
        expect(validateProfile({ ...ana, firstName: "a".repeat(50) })).toEqual({});
        expect(validateProfile({ ...ana, firstName: "a".repeat(51) }).firstName).toBeTruthy();
        expect(validateProfile({ ...ana, lastName: "a".repeat(51) }).lastName).toBeTruthy();
        expect(validateProfile({ ...ana, city: "a".repeat(60) })).toEqual({});
        expect(validateProfile({ ...ana, city: "a".repeat(61) }).city).toBeTruthy();
    });

    it("accepts Philippine mobile formats and refuses others", () => {
        for (const mobile of [
            "+63 917 555 0142",
            "+639175550142",
            "09175550142",
            "0917-555-0142",
        ]) {
            expect(validateProfile({ ...ana, mobile })).toEqual({});
        }
        for (const mobile of ["12345", "+1 202 555 0142", "0817 555 0142", "09175550142 ext 2"]) {
            expect(validateProfile({ ...ana, mobile }).mobile).toBeTruthy();
        }
    });
});

describe("normalizeMobile", () => {
    it("gives the server's stored form for 09 and +639 numbers, spaces and dashes ignored", () => {
        for (const input of [
            "09175550142",
            "0917 555 0142",
            "0917-555-0142",
            " +63 917 555 0142 ",
            "+639175550142",
        ]) {
            expect(normalizeMobile(input)).toBe("+639175550142");
        }
    });

    it("gives an empty string for anything else", () => {
        for (const input of [
            "",
            "12345",
            "(02) 8123 4567",
            "+1 202 555 0142",
            "0817 555 0142",
            "+63 817 555 0142",
            "0917 555 014a",
            "09175550142 ext 2",
            "091755501423",
            null,
        ]) {
            expect(normalizeMobile(input)).toBe("");
        }
    });
});

describe("PHOTO_LIMITS", () => {
    it("are the server's: 5 MB, JPG or PNG, with its words", () => {
        expect(PHOTO_LIMITS.maxBytes).toBe(5 * 1024 * 1024);
        expect(PHOTO_LIMITS.types).toEqual(["image/jpeg", "image/png"]);
        expect(PHOTO_LIMITS.tooBig).toBe("That photo is over 5 MB.");
        expect(PHOTO_LIMITS.wrongType).toBe("Use a JPG or PNG photo.");
    });
});

describe("isProfileDirty", () => {
    it("is false for the same values, also when only spaces differ", () => {
        expect(isProfileDirty(ana, { ...ana })).toBe(false);
        expect(isProfileDirty(ana, { ...ana, city: "  Makati City " })).toBe(false);
    });

    it("is true after a change and false again when the old value is typed back", () => {
        expect(isProfileDirty(ana, { ...ana, city: "Taguig" })).toBe(true);
        expect(isProfileDirty(ana, { ...ana, city: "Makati City" })).toBe(false);
    });

    it("ignores fields that are not editable", () => {
        expect(isProfileDirty({ ...ana, email: "a@x.com" }, { ...ana, email: "b@x.com" })).toBe(
            false,
        );
    });
});

describe("profile helpers", () => {
    it("normalizeProfile keeps only the editable fields, trimmed", () => {
        expect(normalizeProfile({ ...ana, city: " Pasig ", email: "x@y.z" })).toEqual({
            ...ana,
            city: "Pasig",
        });
    });

    it("initialsOf and fullNameOf", () => {
        expect(initialsOf(ana)).toBe("AR");
        expect(initialsOf({ firstName: "hollow hall", lastName: "admin" })).toBe("HA");
        expect(initialsOf({ firstName: "", lastName: "", email: "z@x.com" })).toBe("Z");
        expect(initialsOf(null)).toBe("?");
        expect(fullNameOf(ana)).toBe("Ana Reyes");
        expect(fullNameOf({ firstName: "Ana", lastName: "" })).toBe("Ana");
    });

    it("formatMemberSince uses Manila time", () => {
        expect(formatMemberSince("2026-11-04T10:00:00+08:00")).toBe("NOV 2026");
        // 17:00 UTC on 30 Nov is already 1 Dec in Manila.
        expect(formatMemberSince("2026-11-30T17:00:00Z")).toBe("DEC 2026");
        expect(formatMemberSince("2026-11-30T15:59:00Z")).toBe("NOV 2026");
        expect(formatMemberSince("nope")).toBe("");
    });
});

describe("account menu data", () => {
    it("has four links in order and no email field", () => {
        expect(ACCOUNT_LINKS.map((l) => l.label)).toEqual([
            "Profile",
            "Sign-in and security",
            "Payment methods",
            "Notifications",
        ]);
        expect(PROFILE_FIELDS.map((f) => f.key)).toEqual([
            "firstName",
            "lastName",
            "mobile",
            "city",
        ]);
        expect(normalizeProfile({ ...ana, email: "x@y.z" })).not.toHaveProperty("email");
    });
});
