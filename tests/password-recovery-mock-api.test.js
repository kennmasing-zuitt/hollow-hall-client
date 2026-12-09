import { beforeEach, describe, expect, it } from "vitest";
import { api, clearCsrf } from "../src/api.js";
import { resetMockServer } from "../src/mocks/adapter.js";
import { RESET_TOKENS } from "../src/mocks/passwordReset.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { useAuthStore } from "../src/mods/auth/auth.store.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

// Mock mode answers like hollow-hall-server v1.3.0 (auth module), so the pages behave the same
// with VITE_USE_MOCKS unset and with VITE_USE_MOCKS=false.
beforeEach(resetEnvironment);

const email = mockUsers[0].email;
const NEW_PASSWORD = "brand-new-pass1";
const post = (path, body) => api.post(path, body).catch((e) => e.response);

describe("mock forgot-password", () => {
    it("answers 200 with the server's message for a known and an unknown email", async () => {
        const known = await post("/auth/forgot-password", { email: ` ${email.toUpperCase()} ` });
        const unknown = await post("/auth/forgot-password", { email: "nobody@example.com" });
        expect(known.status).toBe(200);
        expect(known.data).toEqual({ message: "We've sent a reset link." });
        expect(unknown.status).toBe(200);
        expect(unknown.data).toEqual(known.data);
    });

    it("422 for an invalid or 255-character email", async () => {
        for (const bad of ["nope", `${"a".repeat(243)}@example.com`]) {
            const response = await post("/auth/forgot-password", { email: bad });
            expect(response.status).toBe(422);
            expect(typeof response.data.errors.email).toBe("string");
        }
    });

    it("the 4th request for one email is 429 with the server's message; another email is fine", async () => {
        for (let i = 0; i < 3; i += 1) {
            expect((await post("/auth/forgot-password", { email })).status).toBe(200);
        }
        const blocked = await post("/auth/forgot-password", { email });
        expect(blocked.status).toBe(429);
        expect(blocked.data).toEqual({ message: "Too many requests. Try again later." });
        expect((await post("/auth/forgot-password", { email: "other@example.com" })).status).toBe(
            200,
        );
    });

    it("needs the CSRF token like the server", async () => {
        const { mockAdapter } = await import("../src/mocks/adapter.js");
        const response = await mockAdapter({
            method: "post",
            url: "/auth/forgot-password",
            data: JSON.stringify({ email }),
            headers: { get: () => undefined },
        }).catch((e) => e.response);
        expect(response.status).toBe(403);
    });
});

describe("mock reset-password", () => {
    it("tokens that are not 43 base64url characters are 400", async () => {
        for (const token of [
            "",
            "short",
            `${RESET_TOKENS.openA}!`,
            "a b".padEnd(43, "x"),
            null,
            42,
        ]) {
            const response = await post("/auth/reset-password", { token, password: NEW_PASSWORD });
            expect(response.status).toBe(400);
            expect(response.data.message).toBe("This reset link is not valid.");
        }
    });

    it("used, expired and unknown links are 410", async () => {
        for (const token of [RESET_TOKENS.used, RESET_TOKENS.expired, "Z".repeat(43)]) {
            const response = await post("/auth/reset-password", { token, password: NEW_PASSWORD });
            expect(response.status).toBe(410);
        }
    });

    it("the password is checked before the link: 7 and 73 bytes are 422, even on a used link", async () => {
        for (const token of [RESET_TOKENS.openA, RESET_TOKENS.used]) {
            for (const password of ["1234567", "ñ".repeat(36) + "a"]) {
                const response = await post("/auth/reset-password", { token, password });
                expect(response.status).toBe(422);
                expect(typeof response.data.errors.password).toBe("string");
            }
        }
        // The link stayed open.
        expect(
            (
                await post("/auth/reset-password", {
                    token: RESET_TOKENS.openA,
                    password: NEW_PASSWORD,
                })
            ).status,
        ).toBe(200);
    });

    it("72 bytes (36 × ñ) is accepted", async () => {
        const response = await post("/auth/reset-password", {
            token: RESET_TOKENS.openA,
            password: "ñ".repeat(36),
        });
        expect(response.status).toBe(200);
    });

    it("200 saves the password, signs nobody in and cancels the other open link", async () => {
        const first = await post("/auth/reset-password", {
            token: RESET_TOKENS.openA,
            password: NEW_PASSWORD,
        });
        expect(first.status).toBe(200);
        expect(first.data.message).toBe(
            "Your password has been reset. Sign in with your new password.",
        );
        expect((await api.get("/auth/me").catch((e) => e.response)).status).toBe(401);

        const again = await post("/auth/reset-password", {
            token: RESET_TOKENS.openA,
            password: NEW_PASSWORD,
        });
        const other = await post("/auth/reset-password", {
            token: RESET_TOKENS.openB,
            password: NEW_PASSWORD,
        });
        expect([again.status, other.status]).toEqual([410, 410]);

        const old = await post("/auth/sign-in", { email, password: MOCK_PASSWORD });
        expect(old.status).toBe(401);
        const fresh = await post("/auth/sign-in", { email, password: NEW_PASSWORD });
        expect(fresh.status).toBe(200);
    });

    it("200 ends the session of the user and the store drops the user", async () => {
        await createTestApp();
        const auth = useAuthStore();
        await auth.signIn({ email, password: MOCK_PASSWORD });
        expect(auth.isSignedIn).toBe(true);
        await auth.resetPassword({ token: RESET_TOKENS.openA, password: NEW_PASSWORD });
        expect(auth.isSignedIn).toBe(false);
        expect((await api.get("/auth/me").catch((e) => e.response)).status).toBe(401);
    });

    it("resetMockServer() gives the links, the password and the rate limit back", async () => {
        await post("/auth/reset-password", { token: RESET_TOKENS.openA, password: NEW_PASSWORD });
        for (let i = 0; i < 4; i += 1) await post("/auth/forgot-password", { email });
        resetMockServer();
        clearCsrf();
        expect((await post("/auth/forgot-password", { email })).status).toBe(200);
        expect(
            (
                await post("/auth/reset-password", {
                    token: RESET_TOKENS.openB,
                    password: NEW_PASSWORD,
                })
            ).status,
        ).toBe(200);
        expect((await post("/auth/sign-in", { email, password: NEW_PASSWORD })).status).toBe(200);
        resetMockServer();
        clearCsrf();
        expect((await post("/auth/sign-in", { email, password: MOCK_PASSWORD })).status).toBe(200);
    });
});
