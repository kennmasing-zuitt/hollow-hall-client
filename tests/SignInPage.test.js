import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.vue";
import SignInPage from "../src/pages/public/SignInPage.vue";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { notify } from "../src/lib/notify.js";
import { useAuthStore } from "../src/mods/auth/auth.store.js";
import { createTestApp, mountAt, resetEnvironment, storedKeys } from "./helpers.js";

beforeEach(resetEnvironment);

const checkout = "/events/1/checkout?tier=vip&qty=2";
const signInPath = (redirect) => `/sign-in?redirect=${encodeURIComponent(redirect)}`;
const known = mockUsers[0].email;
const fresh = { name: "Mia Cruz", email: "mia@example.com", password: "longenough1" };

async function submitEmail(wrapper, email) {
    await wrapper.get("#signin-email").setValue(email);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
}

async function submitPassword(wrapper, password) {
    await wrapper.get("#signin-password").setValue(password);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
}

// Both steps for an existing account.
async function fillAndSubmit(wrapper, email, password) {
    await submitEmail(wrapper, email);
    await submitPassword(wrapper, password);
}

async function submitRegister(wrapper, { name, password }) {
    await wrapper.get("#register-name").setValue(name);
    await wrapper.get("#register-password").setValue(password);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
}

// Every input has a <label for>, and any error is inside the same field wrapper.
function expectLabelled(wrapper) {
    const inputs = wrapper.findAll("input");
    expect(inputs.length).toBeGreaterThan(0);
    for (const input of inputs) {
        const label = wrapper.find(`label[for="${input.attributes("id")}"]`);
        expect(label.exists()).toBe(true);
        expect(label.text()).not.toBe("");
    }
}

describe("SignInPage", () => {
    it("plain sign-in has no ticket summary and one red button", async () => {
        const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
        expect(wrapper.get("h1").text()).toBe("Sign in or create an account");
        expect(wrapper.text()).toContain("Welcome /");
        expect(wrapper.find(".ticket-summary").exists()).toBe(false);
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
    });

    it("step 1 asks only for the email address", async () => {
        const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
        expect(wrapper.findAll("input")).toHaveLength(1);
        expect(wrapper.find("#signin-email").exists()).toBe(true);
        expect(wrapper.find("input[type=password]").exists()).toBe(false);
        expect(wrapper.find("#register-name").exists()).toBe(false);
        expectLabelled(wrapper);
    });

    describe("Figma layout (69-2354)", () => {
        it("has the form column and the photo panel", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            expect(wrapper.find(".signin > .signin-main").exists()).toBe(true);
            expect(wrapper.find(".signin > .signin-photo").exists()).toBe(true);
        });

        it("has the OR divider, the Google button and the organiser row", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            expect(wrapper.get(".signin-or").text()).toBe("Or");
            const google = wrapper.get(".signin-google");
            expect(google.text()).toBe("Continue with Google");
            expect(google.classes()).toContain("btn-outline");
            expect(google.attributes("type")).toBe("button");
            expect(wrapper.text()).toContain("Running an event?");
            const link = wrapper.get(".signin-organiser a");
            expect(link.text()).toBe("Organiser sign-in →");
            expect(link.attributes("href")).toBe("/admin");
        });

        it("shows the demo line on mock data, without account details", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            const demo = wrapper.get(".signin-demo").text();
            expect(demo).toBe("Demo: new email → create account");
            expect(demo).not.toContain("@");
        });

        it("prefills the email in mock mode and focuses it", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            wrapper.unmount();
            const holder = document.createElement("div");
            document.body.appendChild(holder);
            const { pinia, router } = await createTestApp({ guard: true });
            router.push("/sign-in");
            await router.isReady();
            const attached = mount(SignInPage, {
                attachTo: holder,
                global: { plugins: [pinia, router] },
            });
            await flushPromises();
            const input = attached.get("#signin-email");
            expect(input.element.value).toBe("kenneth@example.com");
            expect(document.activeElement).toBe(input.element);
            attached.unmount();
            holder.remove();
        });

        it("Google does not navigate and says it is not available yet", async () => {
            const { wrapper, router } = await mountAt(SignInPage, "/sign-in", { guard: true });
            const open = vi.spyOn(notify(), "open").mockReturnValue(null);
            await wrapper.get(".signin-google").trigger("click");
            expect(open).toHaveBeenCalledWith(
                expect.objectContaining({ message: "Google sign-in is not available yet" }),
            );
            expect(router.currentRoute.value.name).toBe("SignIn");
            expect(useAuthStore().isSignedIn).toBe(false);
            expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
            open.mockRestore();
        });

        it("photo title has three lines and the credit has no EDITED, aligned left", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            const title = wrapper.get(".signin-photo-text");
            expect(title.findAll("br")).toHaveLength(2);
            expect(title.html()).toContain("See you<br>at the<br>front");
            expect(title.attributes("aria-hidden")).toBe("true");
            const credit = wrapper.get(".photo-credit");
            expect(credit.text()).toBe("PHOTO: HARIBONEAGLE927 · CC BY-SA 4.0");
            expect(credit.classes()).toContain("photo-credit--left");
        });

        it("the footer stays and the newsletter field is empty", async () => {
            const { wrapper } = await mountAt(App, "/sign-in", { guard: true });
            await flushPromises();
            expect(wrapper.find("footer").exists()).toBe(true);
            const newsletter = wrapper.get("footer input");
            expect(newsletter.element.value).toBe("");
        });

        it("password and register steps share the layout and have no Google button", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            await submitEmail(wrapper, known);
            expect(wrapper.get(".signin-main").find("#signin-password").exists()).toBe(true);
            expect(wrapper.find(".signin-organiser").exists()).toBe(true);
            expect(wrapper.find(".signin-or").exists()).toBe(false);
            expect(wrapper.find(".signin-google").exists()).toBe(false);
            expect(wrapper.find(".signin-demo").exists()).toBe(false);

            await wrapper.get(".signin-change").trigger("click");
            await submitEmail(wrapper, fresh.email);
            expect(wrapper.get(".signin-main").find("#register-name").exists()).toBe(true);
            expect(wrapper.find(".signin-organiser").exists()).toBe(true);
            expect(wrapper.find(".signin-google").exists()).toBe(false);
        });
    });

    it("booking variant shows SIGN IN TO BOOK and the chosen tier, quantity and total", async () => {
        const { wrapper } = await mountAt(SignInPage, signInPath(checkout), { guard: true });
        await flushPromises();
        expect(wrapper.text()).toContain("One step before checkout /");
        expect(wrapper.get("h1").text()).toBe("Sign in to book");
        const summary = wrapper.get(".ticket-summary").text();
        expect(summary).toContain("2 × VIP");
        expect(summary).toContain("₱25,000"); // 2 × ₱12,500
        expect(summary).not.toContain("All-in price");
        expect(summary).toContain("WAKAS AT SIMULA");
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
        expect(wrapper.find(".signin-photo").exists()).toBe(false);
    });

    it("shows a message when the ticket choice does not exist", async () => {
        const path = signInPath("/events/1/checkout?tier=nope&qty=1");
        const { wrapper } = await mountAt(SignInPage, path, { guard: true });
        await flushPromises();
        expect(wrapper.get(".ticket-summary").text()).toContain("not available");
        expect(wrapper.find("form").exists()).toBe(true);
    });

    describe("known email", () => {
        it("goes to the password step with the email shown", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            await submitEmail(wrapper, known);
            expect(wrapper.get("h1").text()).toBe("Sign in");
            expect(wrapper.find("#signin-password").exists()).toBe(true);
            expect(wrapper.find("#register-name").exists()).toBe(false);
            expect(wrapper.get("[data-test=email-chip]").text()).toBe(known);
            expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
            expectLabelled(wrapper);
        });

        it("a wrong password shows an error under the field and keeps the email", async () => {
            const { wrapper, router } = await mountAt(SignInPage, signInPath(checkout), {
                guard: true,
            });
            await fillAndSubmit(wrapper, known, "wrong-password");
            const field = wrapper.get("#signin-password").element.closest(".field");
            expect(field.querySelector(".field-error").textContent).toContain("Wrong password");
            expect(wrapper.get("#signin-password").classes()).toContain("is-invalid");
            expect(wrapper.get("#signin-password").attributes("aria-describedby")).toBe(
                "signin-password-error",
            );
            expect(wrapper.get("#signin-password").element.value).toBe("");
            expect(wrapper.get("[data-test=email-chip]").text()).toBe(known);
            expect(router.currentRoute.value.name).toBe("SignIn");
            expect(wrapper.get("button[type=submit]").attributes("disabled")).toBeUndefined();

            await wrapper.get(".signin-change").trigger("click");
            expect(wrapper.get("#signin-email").element.value).toBe(known);
        });

        it("an empty password shows an error and sends nothing", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            await submitEmail(wrapper, known);
            await wrapper.get("form").trigger("submit");
            await flushPromises();
            expect(wrapper.get(".field-error").text()).toContain("Enter your password");
            expect(useAuthStore().isSignedIn).toBe(false);
        });

        it("a correct sign-in returns to the same event, tier and quantity", async () => {
            const { wrapper, router } = await mountAt(SignInPage, signInPath(checkout), {
                guard: true,
            });
            await fillAndSubmit(wrapper, known, MOCK_PASSWORD);
            expect(router.currentRoute.value.fullPath).toBe(checkout);
            expect(storedKeys()).toEqual([]);
        });

        it("ignores a redirect to another site", async () => {
            const { wrapper, router } = await mountAt(SignInPage, signInPath("//evil.com"), {
                guard: true,
            });
            await fillAndSubmit(wrapper, known, MOCK_PASSWORD);
            expect(router.currentRoute.value.fullPath).toBe("/");
        });
    });

    describe("email check", () => {
        it.each(["", "not-an-email"])(
            "%j shows an error under the field and sends no request",
            async (value) => {
                const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
                await submitEmail(wrapper, value);
                const field = wrapper.get("#signin-email").element.closest(".field");
                expect(field.querySelector(".field-error").textContent).not.toBe("");
                expect(wrapper.get("#signin-email").attributes("aria-invalid")).toBe("true");
                expect(wrapper.find("#signin-password").exists()).toBe(false);
                expect(wrapper.find("#register-name").exists()).toBe(false);
            },
        );

        it("explains a network failure in plain words", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            const auth = useAuthStore();
            auth.lookupEmail = () => Promise.reject(new Error("Network Error"));
            await submitEmail(wrapper, known);
            expect(wrapper.get(".signin-error").text()).toContain("could not reach Hollow Hall");
            expect(wrapper.find("#signin-email").exists()).toBe(true);
        });
    });

    describe("new email", () => {
        it("goes to the Create account form", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            await submitEmail(wrapper, fresh.email);
            expect(wrapper.get("h1").text()).toBe("Create account");
            expect(wrapper.find("#register-name").exists()).toBe(true);
            expect(wrapper.find("#register-password").exists()).toBe(true);
            expect(wrapper.get("[data-test=email-chip]").text()).toBe(fresh.email);
            expect(wrapper.get("button[type=submit]").text()).toBe("Create account");
            expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
            expectLabelled(wrapper);
        });

        it("creating the account signs in and opens the page the user came from", async () => {
            const { wrapper, router } = await mountAt(SignInPage, signInPath(checkout), {
                guard: true,
            });
            await submitEmail(wrapper, fresh.email);
            await submitRegister(wrapper, fresh);
            expect(router.currentRoute.value.fullPath).toBe(checkout);
            const auth = useAuthStore();
            expect(auth.isSignedIn).toBe(true);
            expect(auth.user).toMatchObject({ name: fresh.name, email: fresh.email });
        });

        it("without a redirect, registering opens Home", async () => {
            const { wrapper, router } = await mountAt(SignInPage, "/sign-in", { guard: true });
            await submitEmail(wrapper, fresh.email);
            await submitRegister(wrapper, fresh);
            expect(router.currentRoute.value.fullPath).toBe("/");
        });

        it("a short password and a missing name show an error next to each field", async () => {
            const { wrapper, router } = await mountAt(SignInPage, "/sign-in", { guard: true });
            await submitEmail(wrapper, fresh.email);
            await submitRegister(wrapper, { name: "", password: "short" });
            const nameField = wrapper.get("#register-name").element.closest(".field");
            const passwordField = wrapper.get("#register-password").element.closest(".field");
            expect(nameField.querySelector(".field-error").textContent).toContain("full name");
            expect(passwordField.querySelector(".field-error").textContent).toContain(
                "at least 8 characters",
            );
            expect(useAuthStore().isSignedIn).toBe(false);
            expect(router.currentRoute.value.name).toBe("SignIn");
        });

        it("typing in a field clears its error", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            await submitEmail(wrapper, fresh.email);
            await submitRegister(wrapper, { name: "", password: "short" });
            await wrapper.get("#register-name").setValue("Mia");
            expect(
                wrapper
                    .get("#register-name")
                    .element.closest(".field")
                    .querySelector(".field-error"),
            ).toBeNull();
            expect(wrapper.find("#register-password-error").exists()).toBe(true);
        });

        it("Change email goes back with the email still filled in", async () => {
            const { wrapper } = await mountAt(SignInPage, "/sign-in", { guard: true });
            await submitEmail(wrapper, fresh.email);
            await wrapper.get(".signin-change").trigger("click");
            expect(wrapper.get("h1").text()).toBe("Sign in or create an account");
            expect(wrapper.get("#signin-email").element.value).toBe(fresh.email);
        });
    });

    it("the whole app: guest at checkout sees the booking sign-in with one red button", async () => {
        const { wrapper, router } = await mountAt(App, checkout, { guard: true });
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("SignIn");
        expect(wrapper.get("h1").text()).toBe("Sign in to book");
        expect(wrapper.findAll(".btn-primary")).toHaveLength(1);
    });
});
