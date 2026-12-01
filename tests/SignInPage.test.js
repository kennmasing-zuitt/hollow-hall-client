import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import App from "../src/App.vue";
import SignInPage from "../src/pages/SignInPage.vue";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { mountAt, resetEnvironment, storedKeys } from "./helpers.js";

beforeEach(resetEnvironment);

const checkout = "/events/1/checkout?tier=vip&qty=2";
const signInPath = (redirect) => `/sign-in?redirect=${encodeURIComponent(redirect)}`;

async function fillAndSubmit(wrapper, email, password) {
    await wrapper.get("#signin-email").setValue(email);
    await wrapper.get("#signin-password").setValue(password);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
}

describe("SignInPage", () => {
    it("plain sign-in has no ticket summary and one red button", async () => {
        const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
        expect(wrapper.get("h1").text()).toBe("Sign in");
        expect(wrapper.find(".ticket-summary").exists()).toBe(false);
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
    });

    it("booking variant shows SIGN IN TO BOOK and the chosen tier, quantity and total", async () => {
        const { wrapper } = await mountAt(SignInPage, signInPath(checkout), { guard: true });
        await flushPromises();
        expect(wrapper.text()).toContain("One step before checkout /");
        expect(wrapper.get("h1").text()).toBe("Sign in to book");
        const summary = wrapper.get(".ticket-summary").text();
        expect(summary).toContain("2 × VIP");
        expect(summary).toContain("₱13,000"); // 2 × ₱6,500
        expect(summary).toContain("All-in price. Fees included.");
        expect(summary).toContain("SB19");
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
    });

    it("shows a message when the ticket choice does not exist", async () => {
        const path = signInPath("/events/1/checkout?tier=nope&qty=1");
        const { wrapper } = await mountAt(SignInPage, path, { guard: true });
        await flushPromises();
        expect(wrapper.get(".ticket-summary").text()).toContain("not available");
        expect(wrapper.find("form").exists()).toBe(true);
    });

    it("a wrong password shows an error and stays on sign-in", async () => {
        const { wrapper, router } = await mountAt(SignInPage, signInPath(checkout), {
            guard: true,
        });
        await fillAndSubmit(wrapper, mockUsers[0].email, "wrong-password");
        expect(wrapper.get(".signin-error").text()).toContain("Wrong email or password");
        expect(router.currentRoute.value.name).toBe("SignIn");
        expect(wrapper.get("button[type=submit]").attributes("disabled")).toBeUndefined();
    });

    it("a correct sign-in returns to the same event, tier and quantity", async () => {
        const { wrapper, router } = await mountAt(SignInPage, signInPath(checkout), {
            guard: true,
        });
        await fillAndSubmit(wrapper, mockUsers[0].email, MOCK_PASSWORD);
        expect(router.currentRoute.value.fullPath).toBe(checkout);
        expect(storedKeys()).toEqual([]);
    });

    it("ignores a redirect to another site", async () => {
        const { wrapper, router } = await mountAt(SignInPage, signInPath("//evil.com"), {
            guard: true,
        });
        await fillAndSubmit(wrapper, mockUsers[0].email, MOCK_PASSWORD);
        expect(router.currentRoute.value.fullPath).toBe("/");
    });

    it("the whole app: guest at checkout sees the booking sign-in with one red button", async () => {
        const { wrapper, router } = await mountAt(App, checkout, { guard: true });
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("SignIn");
        expect(wrapper.get("h1").text()).toBe("Sign in to book");
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
    });
});
