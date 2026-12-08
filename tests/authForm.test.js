import { describe, expect, it } from "vitest";
import {
    EMAIL_MAX,
    mapServerErrors,
    PASSWORD_BYTES,
    PASSWORD_HINT,
    utf8Bytes,
    validateEmail,
    validateFirstName,
    validateLastName,
    validateNewPassword,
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

    it("validateEmail: up to 254 characters", () => {
        const local = (n) => `${"a".repeat(n - "@x.io".length)}@x.io`;
        expect(validateEmail(local(EMAIL_MAX))).toBe("");
        expect(validateEmail(local(EMAIL_MAX + 1))).toMatch(/valid email/);
    });

    it("first and last name: trimmed, 1 to 50 characters", () => {
        for (const check of [validateFirstName, validateLastName]) {
            expect(check("")).toBeTruthy();
            expect(check("   ")).toBeTruthy();
            expect(check(" Ana ")).toBe("");
            expect(check("a".repeat(50))).toBe("");
            expect(check(` ${"a".repeat(50)} `)).toBe("");
            expect(check("a".repeat(51))).toBeTruthy();
        }
        expect(validateFirstName("")).toMatch(/first name/);
        expect(validateLastName("")).toMatch(/last name/);
    });

    it("utf8Bytes counts bytes, not characters", () => {
        expect(utf8Bytes("abc")).toBe(3);
        expect(utf8Bytes("ñ")).toBe(2);
        expect(utf8Bytes("😀")).toBe(4);
        expect(utf8Bytes(undefined)).toBe(0);
    });

    it("validateNewPassword: 8 to 72 bytes", () => {
        expect(PASSWORD_BYTES).toEqual({ min: 8, max: 72 });
        expect(PASSWORD_HINT).toBe("8–72 characters");
        expect(validateNewPassword("")).toBe("Enter your password.");
        expect(validateNewPassword("1234567")).toBe("Use 8–72 characters."); // 7 bytes
        expect(validateNewPassword("12345678")).toBe("");
        expect(validateNewPassword("😀😀")).toBe(""); // 2 characters, 8 bytes
        expect(validateNewPassword("ñ".repeat(36))).toBe(""); // 72 bytes
        expect(validateNewPassword("ñ".repeat(37))).toBe("Password is too long."); // 74 bytes
        expect(validateNewPassword("a".repeat(72))).toBe("");
        expect(validateNewPassword("a".repeat(73))).toBe("Password is too long.");
        // Nothing is trimmed: spaces count.
        expect(validateNewPassword("       a")).toBe("");
    });

    it("validatePassword: required, and the 8–72 rule only for a new account", () => {
        expect(validatePassword("")).toBeTruthy();
        expect(validatePassword("short")).toBe("");
        expect(validatePassword("x".repeat(200))).toBe("");
        expect(validatePassword("short", { isNew: true })).toBe("Use 8–72 characters.");
        expect(validatePassword("12345678", { isNew: true })).toBe("");
    });

    it("no message mentions bytes", () => {
        const messages = [
            validateNewPassword("short"),
            validateNewPassword("ñ".repeat(40)),
            ...Object.values(
                mapServerErrors(
                    {
                        response: {
                            status: 422,
                            data: { errors: { password: "Password must be 8 to 72 bytes long." } },
                        },
                    },
                    { password: "ñ".repeat(40) },
                ),
            ),
        ];
        for (const message of messages) expect(message).not.toMatch(/byte/i);
    });

    it('mapServerErrors: a 422 for a password over 72 bytes reads "Password is too long."', () => {
        const error = (password) => ({
            response: {
                status: 422,
                data: { errors: { password: "Password must be 8 to 72 bytes long." } },
            },
            password,
        });
        expect(mapServerErrors(error(), { password: "ñ".repeat(37) })).toEqual({
            password: "Password is too long.",
        });
        expect(mapServerErrors(error(), { password: "short" })).toEqual({
            password: "Use 8–72 characters.",
        });
    });

    it("mapServerErrors: names and email get the client's words, a 409 keeps the server's", () => {
        const make = (status, errors) => ({ response: { status, data: { errors } } });
        expect(
            mapServerErrors(
                make(422, { firstName: "Too small: expected string to have >=1 characters" }),
                { firstName: " " },
            ),
        ).toEqual({ firstName: "Enter your first name." });
        expect(
            mapServerErrors(make(422, { email: "Invalid email address" }), { email: "x" }),
        ).toEqual({
            email: "Enter a valid email address, like name@example.com.",
        });
        expect(
            mapServerErrors(make(409, { email: "An account with this email already exists." })),
        ).toEqual({ email: "An account with this email already exists." });
    });

    it("mapServerErrors: a 429 gives the server's message as a form error", () => {
        expect(
            mapServerErrors({
                response: { status: 429, data: { message: "Too many requests. Try again later." } },
            }),
        ).toEqual({ form: "Too many requests. Try again later." });
    });

    it("mapServerErrors reads field messages from a 409 or 422", () => {
        const make = (status, errors) => ({ response: { status, data: { errors } } });
        expect(mapServerErrors(make(422, { city: "Required", extra: 5 }))).toEqual({
            city: "Required",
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
