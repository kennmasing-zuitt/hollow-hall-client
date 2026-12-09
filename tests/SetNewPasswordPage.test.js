import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SetNewPasswordPage from "../src/pages/public/SetNewPasswordPage.vue";
import { RESET_TOKENS } from "../src/mocks/passwordReset.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { useAuthStore } from "../src/mods/auth/auth.store.js";
import { takeResetToken } from "../src/mods/auth/lib/resetToken.js";
import { createTestApp, mountAt, resetEnvironment, storedKeys } from "./helpers.js";

beforeEach(resetEnvironment);
afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
});

const NEW_PASSWORD = "brand-new-pass1";

// The emailed link: the token is in the fragment of the address bar.
async function openLink(token) {
    const path = token === null ? "/reset-password" : `/reset-password#token=${token}`;
    window.history.replaceState(null, "", path);
    return mountAt(SetNewPasswordPage, path);
}

async function submit(wrapper, password) {
    await wrapper.get("#reset-password").setValue(password);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
}

describe("takeResetToken", () => {
    const fakeHistory = () => ({ state: { keep: 1 }, replaceState: vi.fn() });

    it("returns the token and removes the fragment, keeping the path, the query and the state", () => {
        const history = fakeHistory();
        const location = {
            pathname: "/reset-password",
            search: "?a=1",
            hash: "#token=abc_DEF-123",
        };
        expect(takeResetToken(location, history)).toBe("abc_DEF-123");
        expect(history.replaceState).toHaveBeenCalledWith({ keep: 1 }, "", "/reset-password?a=1");
    });

    it("any other fragment is removed too, and gives no token", () => {
        const history = fakeHistory();
        const location = { pathname: "/reset-password", search: "", hash: "#other=1" };
        expect(takeResetToken(location, history)).toBe("");
        expect(history.replaceState).toHaveBeenCalledTimes(1);
    });

    it("no fragment: no token and the address is left alone", () => {
        const history = fakeHistory();
        expect(takeResetToken({ pathname: "/reset-password", search: "", hash: "" }, history)).toBe(
            "",
        );
        expect(history.replaceState).not.toHaveBeenCalled();
    });
});

describe("SetNewPasswordPage", () => {
    it("shows the form: title, one labelled field with the hint, one red button, a way back", async () => {
        const { wrapper } = await openLink(RESET_TOKENS.openA);
        expect(wrapper.get("h1").text()).toBe("Set new password");
        expect(wrapper.get("label[for=reset-password]").text()).toBe("New password");
        expect(wrapper.get("#reset-password").attributes("type")).toBe("password");
        expect(wrapper.get("#reset-password").attributes("autocomplete")).toBe("new-password");
        expect(wrapper.get(".field-hint").text()).toBe("8–72 characters");
        expect(wrapper.get("#reset-password").attributes("aria-describedby")).toBe(
            "reset-password-hint",
        );
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
        expect(wrapper.get(".btn-primary").text()).toBe("Set new password");
        expect(wrapper.get("a.recovery-back").attributes("href")).toBe("/sign-in");
        expect(wrapper.text()).not.toMatch(/bytes|choose a password of/i);
    });

    it("removes the fragment from the address before it sends anything", async () => {
        const { router } = await openLink(RESET_TOKENS.openA);
        await flushPromises();
        expect(window.location.hash).toBe("");
        expect(router.currentRoute.value.hash).toBe("");
        expect(router.currentRoute.value.fullPath).toBe("/reset-password");
    });

    it("a link with no token is the malformed state at once, with no form", async () => {
        const { wrapper } = await openLink(null);
        expect(wrapper.get("h1").text()).toBe("Invalid reset link");
        expect(wrapper.text()).toContain("This reset link is malformed. Request a new link.");
        expect(wrapper.find("form").exists()).toBe(false);
        const request = wrapper.get("a.btn-primary");
        expect(request.text()).toBe("Request a new link");
        expect(request.attributes("href")).toBe("/forgot-password");
        expect(wrapper.get("a.recovery-back").text()).toBe("Back to sign in");
    });

    it("a short password and a too long one are stopped in the page, no request", async () => {
        const { wrapper } = await openLink(RESET_TOKENS.openA);
        await submit(wrapper, "short");
        expect(wrapper.get(".field-error").text()).toBe("Use 8–72 characters.");
        expect(wrapper.get("#reset-password").attributes("aria-invalid")).toBe("true");
        await submit(wrapper, "ñ".repeat(37)); // 74 bytes, 37 characters
        expect(wrapper.get(".field-error").text()).toBe("Password is too long.");
        await submit(wrapper, "");
        expect(wrapper.get(".field-error").text()).toBe("Enter your password.");
        expect(wrapper.get("h1").text()).toBe("Set new password");
    });

    it("36 × ñ is 72 bytes and is accepted", async () => {
        const { wrapper } = await openLink(RESET_TOKENS.openA);
        await submit(wrapper, "ñ".repeat(36));
        expect(wrapper.get("h1").text()).toBe("Password reset");
    });

    it("200: Password reset, no sign-in, the link goes to sign-in and the user is not signed in", async () => {
        const { wrapper } = await openLink(RESET_TOKENS.openA);
        await submit(wrapper, NEW_PASSWORD);
        expect(wrapper.get("h1").text()).toBe("Password reset");
        expect(wrapper.text()).toContain("Your password has changed. Sign in again.");
        expect(wrapper.text()).not.toMatch(/everywhere|all sessions/i);
        expect(wrapper.find("form").exists()).toBe(false);
        expect(wrapper.get("a.btn-primary").text()).toBe("Sign in again");
        expect(wrapper.get("a.btn-primary").attributes("href")).toBe("/sign-in");
        expect(useAuthStore().isSignedIn).toBe(false);
        expect(storedKeys()).toEqual([]);
    });

    it("200 ends the session of a signed-in user", async () => {
        const { wrapper } = await openLink(RESET_TOKENS.openA);
        const auth = useAuthStore();
        await auth.signIn({ email: mockUsers[0].email, password: MOCK_PASSWORD });
        expect(auth.isSignedIn).toBe(true);
        await submit(wrapper, NEW_PASSWORD);
        expect(auth.isSignedIn).toBe(false);
    });

    it.each([
        ["used", RESET_TOKENS.used],
        ["expired", RESET_TOKENS.expired],
        ["unknown", "Z".repeat(43)],
    ])("a %s link is 410: Link used or expired", async (_name, token) => {
        const { wrapper } = await openLink(token);
        await submit(wrapper, NEW_PASSWORD);
        expect(wrapper.get("h1").text()).toBe("Link used or expired");
        expect(wrapper.text()).toContain(
            "This reset link has already been used or has expired. Request a new link.",
        );
        expect(wrapper.get("a.btn-primary").attributes("href")).toBe("/forgot-password");
    });

    it("a token that is not 43 base64url characters is 400: Invalid reset link", async () => {
        const { wrapper } = await openLink("not-a-real-token");
        await submit(wrapper, NEW_PASSWORD);
        expect(wrapper.get("h1").text()).toBe("Invalid reset link");
        expect(wrapper.find("form").exists()).toBe(false);
    });

    it("a 422 from the server shows Password not accepted and Try again; the link still works", async () => {
        const { wrapper } = await openLink(RESET_TOKENS.openA);
        // Past the page's own check: what the server says about a password the page let through.
        const { api } = await import("../src/api.js");
        const original = api.defaults.adapter;
        const sent = [];
        api.defaults.adapter = async (config) => {
            if (config.url === "/auth/reset-password" && !sent.length) {
                sent.push(config.data);
                const response = {
                    data: {
                        message: "Check",
                        errors: { password: "Password must be 8 to 72 bytes long." },
                    },
                    status: 422,
                    statusText: "",
                    headers: {},
                    config,
                    request: {},
                };
                const { AxiosError } = await import("axios");
                throw new AxiosError("422", "ERR_BAD_REQUEST", config, {}, response);
            }
            return original(config);
        };
        try {
            await submit(wrapper, NEW_PASSWORD);
            expect(wrapper.get("h1").text()).toBe("Password not accepted");
            expect(wrapper.get("[role=alert]").text()).toBe("Use 8–72 characters.");
            expect(wrapper.get(".btn-primary").text()).toBe("Try again");
            expect(wrapper.get("#reset-password").element.value).toBe(NEW_PASSWORD);
            await submit(wrapper, NEW_PASSWORD);
            expect(wrapper.get("h1").text()).toBe("Password reset");
        } finally {
            api.defaults.adapter = original;
        }
    });

    it("keeps the token out of storage, cookie, history state and the page", async () => {
        const { wrapper, router } = await openLink(RESET_TOKENS.openA);
        await submit(wrapper, NEW_PASSWORD);
        const seen = [
            JSON.stringify(localStorage),
            JSON.stringify(sessionStorage),
            document.cookie,
            JSON.stringify(window.history.state),
            router.currentRoute.value.fullPath,
            window.location.href,
            wrapper.html(),
        ].join("\n");
        expect(seen).not.toContain(RESET_TOKENS.openA);
    });

    it("the first field has the focus, and so does the heading of a result state", async () => {
        const wrapper = await openLinkAttached(RESET_TOKENS.used);
        expect(document.activeElement).toBe(wrapper.get("#reset-password").element);
        await submit(wrapper, NEW_PASSWORD);
        expect(document.activeElement).toBe(wrapper.get("h1").element);
        wrapper.unmount();
    });

    it("a rejected password puts the focus back on the field", async () => {
        const wrapper = await openLinkAttached(RESET_TOKENS.openA);
        await submit(wrapper, "short");
        expect(document.activeElement).toBe(wrapper.get("#reset-password").element);
        wrapper.unmount();
    });
});

async function openLinkAttached(token) {
    window.history.replaceState(null, "", `/reset-password#token=${token}`);
    const { pinia, router } = await createTestApp();
    router.push("/reset-password");
    await router.isReady();
    const wrapper = mount(SetNewPasswordPage, {
        attachTo: document.body,
        global: { plugins: [pinia, router] },
    });
    await flushPromises();
    return wrapper;
}
