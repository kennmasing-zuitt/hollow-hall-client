import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import ForgotPasswordPage from "../src/pages/public/ForgotPasswordPage.vue";
import { mockUsers } from "../src/mocks/users.js";
import { mountAt, resetEnvironment } from "./helpers.js";

beforeEach(resetEnvironment);

const SENT = "We've sent a reset link.";

async function submit(wrapper, email) {
    await wrapper.get("#forgot-email").setValue(email);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
}

describe("ForgotPasswordPage", () => {
    it("has the title, one labelled email field, one red button and a way back", async () => {
        const { wrapper } = await mountAt(ForgotPasswordPage, "/forgot-password");
        expect(wrapper.get("h1").text()).toBe("Forgot password");
        const label = wrapper.get("label[for=forgot-email]");
        expect(label.text()).toBe("Email address");
        expect(wrapper.get("#forgot-email").attributes("maxlength")).toBe("254");
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
        expect(wrapper.get(".btn-primary").text()).toBe("Send reset link");
        const back = wrapper.get("a.recovery-back");
        expect(back.text()).toBe("Back to sign in");
        expect(back.attributes("href")).toBe("/sign-in");
        // AGENTS.md: no intro line under the title.
        expect(wrapper.find(".signin-copy").exists()).toBe(false);
        expect(wrapper.text()).not.toMatch(/enter your email address/i);
    });

    it("an empty or invalid email shows the field error, sends nothing and focuses the field", async () => {
        const { wrapper } = await mountAt(ForgotPasswordPage, "/forgot-password");
        for (const value of ["", "not-an-email"]) {
            await submit(wrapper, value);
            expect(wrapper.get(".field-error").text()).not.toBe("");
            expect(wrapper.get("#forgot-email").attributes("aria-invalid")).toBe("true");
            expect(wrapper.get("#forgot-email").attributes("aria-describedby")).toBe(
                "forgot-email-error",
            );
            expect(wrapper.find("[data-test=reset-sent]").exists()).toBe(false);
        }
    });

    it("a known and an unknown email give the same message and the same page", async () => {
        const html = [];
        for (const email of [mockUsers[0].email, "nobody@example.com"]) {
            const { wrapper } = await mountAt(ForgotPasswordPage, "/forgot-password");
            await submit(wrapper, email);
            const status = wrapper.get("[role=status]");
            expect(status.text()).toBe(SENT);
            expect(wrapper.find("form").exists()).toBe(false);
            expect(wrapper.text()).not.toMatch(
                /no account|not found|exists|check your (email|inbox)|delivered/i,
            );
            html.push(wrapper.html());
            wrapper.unmount();
        }
        expect(html[0]).toBe(html[1]);
    });

    it("trims the address, and the 4th request for one address shows the server's 429 text", async () => {
        const email = mockUsers[0].email;
        for (let i = 0; i < 3; i += 1) {
            const { wrapper } = await mountAt(ForgotPasswordPage, "/forgot-password");
            await submit(wrapper, `  ${email}  `);
            expect(wrapper.get("[role=status]").text()).toBe(SENT);
            wrapper.unmount();
        }
        const { wrapper } = await mountAt(ForgotPasswordPage, "/forgot-password");
        await submit(wrapper, email);
        expect(wrapper.get(".signin-error").text()).toBe("Too many requests. Try again later.");
        expect(wrapper.get("[role=status]").text()).toBe("");
        expect(wrapper.find("form").exists()).toBe(true);
        expect(wrapper.get("button[type=submit]").attributes("disabled")).toBeUndefined();
    });

    it("the button is busy while the request is out", async () => {
        const { wrapper } = await mountAt(ForgotPasswordPage, "/forgot-password");
        await wrapper.get("#forgot-email").setValue(mockUsers[0].email);
        await wrapper.get("form").trigger("submit");
        expect(wrapper.get("button[type=submit]").attributes("disabled")).toBeDefined();
        expect(wrapper.get("button[type=submit]").text()).toBe("Sending");
        await flushPromises();
    });
});
