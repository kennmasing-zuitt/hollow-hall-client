import { describe, expect, it } from "vitest";
import {
    mapServerErrors,
    MIN_PASSWORD_LENGTH,
    validateEmail,
    validateName,
    validatePassword,
} from "../src/mods/auth/lib/authForm.js";

describe("authForm validators", () => {
    it("validateEmail: empty and malformed give a message, good emails give none", () => {
        expect(validateEmail("")).toMatch(/Enter your email/);
        expect(validateEmail("   ")).toMatch(/Enter your email/);
        expect(validateEmail("nope")).toMatch(/valid email/);
        expect(validateEmail("a@b")).toMatch(/valid email/);
        expect(validateEmail(" ana@example.com ")).toBe("");
    });

    it("validateName: required", () => {
        expect(validateName("")).toBeTruthy();
        expect(validateName("  ")).toBeTruthy();
        expect(validateName("Ana Reyes")).toBe("");
    });

    it("validatePassword: required, and 8+ characters only for a new account", () => {
        expect(validatePassword("")).toBeTruthy();
        expect(validatePassword("short")).toBe("");
        expect(validatePassword("short", { isNew: true })).toContain(String(MIN_PASSWORD_LENGTH));
        expect(validatePassword("12345678", { isNew: true })).toBe("");
    });

    it("mapServerErrors reads field messages from a 409 or 422", () => {
        const make = (status, errors) => ({ response: { status, data: { errors } } });
        expect(mapServerErrors(make(422, { name: "Required", extra: 5 }))).toEqual({
            name: "Required",
        });
        expect(mapServerErrors(make(409, { email: "Taken" }))).toEqual({ email: "Taken" });
    });

    it("mapServerErrors returns nothing for network errors and other statuses", () => {
        expect(mapServerErrors(new Error("Network Error"))).toEqual({});
        expect(mapServerErrors({ response: { status: 500, data: {} } })).toEqual({});
        expect(
            mapServerErrors({ response: { status: 401, data: { errors: { a: "b" } } } }),
        ).toEqual({});
        expect(mapServerErrors(undefined)).toEqual({});
    });
});
