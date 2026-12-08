import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { RouterView } from "vue-router";
import { api } from "../src/api.js";
import { useProfileData } from "../src/mods/account/composables/useProfileData.js";
import AppHeader from "../src/components/layout/AppHeader.vue";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import ProfilePage from "../src/pages/account/ProfilePage.vue";
import { useAuthStore } from "../src/mods/auth/auth.store.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

const customer = { email: mockUsers[0].email, password: MOCK_PASSWORD };
const original = api.defaults.adapter;
const mounted = [];

// Mounts the whole route tree (not just the page) so leave guards run like in the app.
async function openProfile() {
    const { pinia, router } = await createTestApp({ guard: true });
    await useAuthStore().signIn(customer);
    router.push("/account/profile");
    await router.isReady();
    const wrapper = mount(
        { components: { AppHeader, RouterView }, template: "<AppHeader /><RouterView />" },
        { global: { plugins: [pinia, router] } },
    );
    mounted.push(wrapper);
    await flushPromises();
    return { wrapper, router };
}

const field = (wrapper, key) => wrapper.get(`input[name="${key}"]`);
const saveButton = (wrapper) => wrapper.get("button.btn-primary");
const status = (wrapper) => wrapper.get("[role=status].account-status");

async function type(wrapper, key, value) {
    await field(wrapper, key).setValue(value);
    await flushPromises();
}

beforeEach(resetEnvironment);
afterEach(() => {
    // Unmounting removes each page's beforeunload listener.
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    api.defaults.adapter = original;
    vi.restoreAllMocks();
});

describe("ProfilePage", () => {
    it("shows a loading state, then the fields filled from the profile", async () => {
        const { pinia, router } = await createTestApp({ guard: true });
        await useAuthStore().signIn(customer);
        router.push("/account/profile");
        await router.isReady();
        const wrapper = mount(ProfilePage, { global: { plugins: [pinia, router] } });
        mounted.push(wrapper);
        expect(wrapper.text()).toContain("Loading your profile");
        await flushPromises();
        expect(field(wrapper, "firstName").element.value).toBe("Kenneth");
        expect(field(wrapper, "lastName").element.value).toBe("Masing");
        expect(field(wrapper, "mobile").element.value).toBe("+639175550142");
        expect(field(wrapper, "city").element.value).toBe("Makati City");
        expect(wrapper.text()).toContain("Member since NOV 2026");
    });

    it("has the four fields, no email, and the intro line", async () => {
        const { wrapper } = await openProfile();
        expect(
            wrapper.findAll("form:not([role=search]) input").map((i) => i.attributes("name")),
        ).toEqual(["firstName", "lastName", "mobile", "city"]);
        expect(wrapper.find("input[name=email]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("You sign in with this email");
        expect(wrapper.find(".account-copy").exists()).toBe(false);
        expect(wrapper.get(".account-avatar").text()).toBe("KM");
    });

    it("has one label for the mobile field, with a long and a short text", async () => {
        const { wrapper } = await openProfile();
        const labels = wrapper.findAll("label[for=profile-mobile]");
        expect(labels).toHaveLength(1);
        expect(labels[0].get(".profile-label-full").text()).toBe(
            "Mobile number (for SMS reminders)",
        );
        expect(labels[0].get(".profile-label-short").text()).toBe("Mobile number");
    });

    it("keeps the back link, the section label and the photo zone in order", async () => {
        const { wrapper } = await openProfile();
        const back = wrapper.get("a.account-back");
        expect(back.attributes("href")).toBe("/account");
        expect(back.text()).toBe("← Account");
        expect(wrapper.text()).toContain("Account / Profile");
        expect(wrapper.find(".account-photo-row .photo-drop").exists()).toBe(true);
    });

    it("uploads a chosen photo and keeps Save off", async () => {
        const seen = [];
        api.defaults.adapter = (config) => {
            seen.push(config);
            return original(config);
        };
        const create = vi.fn(() => "blob:preview");
        URL.createObjectURL = create;
        URL.revokeObjectURL = vi.fn();
        const { wrapper } = await openProfile();
        const input = wrapper.get("input[type=file]");
        Object.defineProperty(input.element, "files", {
            value: [new File(["x"], "me.png", { type: "image/png" })],
            configurable: true,
        });
        await input.trigger("change");
        await flushPromises();
        expect(seen.filter((c) => c.url === "/account/profile/photo")).toHaveLength(1);
        expect(wrapper.get(".account-avatar img").attributes("src")).toBe("blob:preview");
        expect(saveButton(wrapper).attributes("disabled")).toBeDefined();
        expect(status(wrapper).text()).toBe("Nothing to save yet");
    });

    it("Save is disabled at first and the status says nothing to save", async () => {
        const { wrapper } = await openProfile();
        expect(saveButton(wrapper).attributes("disabled")).toBeDefined();
        expect(status(wrapper).text()).toBe("Nothing to save yet");
    });

    it("Save turns on after a change and off again when the old value is typed back", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "city", "Taguig");
        expect(saveButton(wrapper).attributes("disabled")).toBeUndefined();
        expect(status(wrapper).text()).toBe("Unsaved changes");
        await type(wrapper, "city", "Makati City");
        expect(saveButton(wrapper).attributes("disabled")).toBeDefined();
    });

    it("saves with PATCH, shows Saved, keeps the value and updates the header name", async () => {
        const seen = [];
        api.defaults.adapter = (config) => {
            seen.push(config);
            return original(config);
        };
        const { wrapper, router } = await openProfile();
        await type(wrapper, "firstName", "Anna");
        await type(wrapper, "city", "  Taguig ");
        await wrapper.get("form:not([role=search])").trigger("submit");
        await flushPromises();

        const patch = seen.find((c) => c.method === "patch");
        expect(patch.url).toBe("/account/profile");
        expect(JSON.parse(patch.data)).toMatchObject({ firstName: "Anna", city: "Taguig" });
        expect(status(wrapper).text()).toBe("Saved");
        expect(saveButton(wrapper).attributes("disabled")).toBeDefined();
        expect(field(wrapper, "city").element.value).toBe("Taguig");
        expect(wrapper.get('a[href="/account"]').text()).toBe("Anna");

        // Saved stays until the next edit.
        await type(wrapper, "city", "Pasig");
        expect(status(wrapper).text()).toBe("Unsaved changes");

        // The mock server remembers it: a fresh page shows the new values.
        wrapper.unmount();
        mounted.splice(mounted.indexOf(wrapper), 1);
        const { pinia } = await createTestApp({ guard: true });
        const again = mount(ProfilePage, { global: { plugins: [pinia, router] } });
        mounted.push(again);
        await flushPromises();
        expect(field(again, "city").element.value).toBe("Taguig");
        expect(field(again, "firstName").element.value).toBe("Anna");
    });

    it("shows a field error for a bad mobile number and does not save", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "mobile", "12345");
        await wrapper.get("form:not([role=search])").trigger("submit");
        await flushPromises();
        expect(wrapper.get("#profile-mobile-error").text()).toContain("Philippine mobile");
        expect(wrapper.text()).not.toContain("Saved");
        expect(field(wrapper, "mobile").attributes("aria-invalid")).toBe("true");
    });

    it("shows the server's field errors (422)", async () => {
        const { wrapper } = await openProfile();
        api.defaults.adapter = (config) => {
            if (config.method === "patch") {
                return original({ ...config, url: "/account/profile", data: "{}" });
            }
            return original(config);
        };
        await type(wrapper, "city", "Taguig");
        await wrapper.get("form:not([role=search])").trigger("submit");
        await flushPromises();
        expect(wrapper.find("#profile-firstName-error").exists()).toBe(true);
        expect(wrapper.text()).not.toContain("Saved");
    });

    it("shows an error with retry when the profile cannot be loaded", async () => {
        api.defaults.adapter = () => Promise.reject(new Error("offline"));
        const { pinia, router } = await createTestApp({ guard: true });
        router.push("/account/profile");
        await router.isReady();
        const wrapper = mount(ProfilePage, { global: { plugins: [pinia, router] } });
        mounted.push(wrapper);
        await flushPromises();
        expect(wrapper.text()).toContain("We could not load your profile");
        api.defaults.adapter = original;
        await useAuthStore().signIn(customer);
        await wrapper.get("button.btn-outline").trigger("click");
        await flushPromises();
        expect(field(wrapper, "firstName").element.value).toBe("Kenneth");
    });

    it("asks before leaving with unsaved changes, and stays when the answer is no", async () => {
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
        const { wrapper, router } = await openProfile();
        await type(wrapper, "city", "Taguig");
        await router.push("/events");
        await flushPromises();
        expect(confirm).toHaveBeenCalledOnce();
        expect(router.currentRoute.value.path).toBe("/account/profile");

        confirm.mockReturnValue(true);
        await router.push("/events");
        await flushPromises();
        expect(router.currentRoute.value.path).toBe("/events");
        wrapper.unmount();
    });

    it("does not ask when nothing changed", async () => {
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
        const { wrapper, router } = await openProfile();
        await router.push("/events");
        await flushPromises();
        expect(confirm).not.toHaveBeenCalled();
        expect(router.currentRoute.value.path).toBe("/events");
        wrapper.unmount();
    });

    it("Sign out in the account menu keeps the user signed in when they decline", async () => {
        vi.spyOn(window, "confirm").mockReturnValue(false);
        const { wrapper } = await openProfile();
        await type(wrapper, "city", "Taguig");
        const signOut = wrapper.findAll("button").find((b) => b.text() === "Sign out");
        await signOut.trigger("click");
        await flushPromises();
        expect(useAuthStore().isSignedIn).toBe(true);
        expect(wrapper.find("form:not([role=search])").exists()).toBe(true);
    });

    it("warns before the tab closes only while there are unsaved changes", async () => {
        const { wrapper } = await openProfile();
        const clean = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(clean);
        expect(clean.defaultPrevented).toBe(false);

        await type(wrapper, "city", "Taguig");
        const dirty = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(dirty);
        expect(dirty.defaultPrevented).toBe(true);

        wrapper.unmount();
        const after = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(after);
        expect(after.defaultPrevented).toBe(false);
    });

    const choosePng = async (wrapper) => {
        const input = wrapper.get("input[type=file]");
        Object.defineProperty(input.element, "files", {
            value: [new File(["x"], "me.png", { type: "image/png" })],
            configurable: true,
        });
        await input.trigger("change");
    };

    it("shows the upload progress while the photo goes up, then the preview", async () => {
        URL.createObjectURL = vi.fn(() => "blob:preview");
        URL.revokeObjectURL = vi.fn();
        let finish;
        api.defaults.adapter = async (config) => {
            if (config.url !== "/account/profile/photo") return original(config);
            config.onUploadProgress?.({ loaded: 1, total: 4 });
            await new Promise((resolve) => (finish = resolve));
            return original(config);
        };
        const { wrapper } = await openProfile();
        await choosePng(wrapper);
        await flushPromises();
        expect(wrapper.get(".photo-drop [role=status]").text()).toBe("Uploading photo 25%");
        expect(wrapper.get(".photo-drop-browse").attributes("disabled")).toBeDefined();
        expect(wrapper.find(".account-avatar img").exists()).toBe(false);
        finish();
        await flushPromises();
        expect(wrapper.find(".photo-drop [role=status]").exists()).toBe(false);
        expect(wrapper.get(".account-avatar img").attributes("src")).toBe("blob:preview");
    });

    it("shows the server's words when the photo is refused, the generic line otherwise", async () => {
        const { wrapper } = await openProfile();
        const refuse = (status, data) => {
            api.defaults.adapter = async (config) => {
                if (config.url !== "/account/profile/photo") return original(config);
                return Promise.reject(
                    Object.assign(new Error("failed"), { config, response: { status, data } }),
                );
            };
        };
        refuse(422, { message: "x", errors: { photo: "That photo is over 5 MB." } });
        await choosePng(wrapper);
        await flushPromises();
        expect(wrapper.get(".account-photo-row + [role=alert]").text()).toBe(
            "That photo is over 5 MB.",
        );
        refuse(500, { message: "Something went wrong." });
        await choosePng(wrapper);
        await flushPromises();
        expect(wrapper.get(".account-photo-row + [role=alert]").text()).toBe(
            "We could not upload that photo. Try again.",
        );
        expect(wrapper.find(".account-avatar img").exists()).toBe(false);
    });

    it("saves a 09 number and then shows it in the stored +639 form (mock mode)", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "mobile", "0918 555 0199");
        await wrapper.get("form:not([role=search])").trigger("submit");
        await flushPromises();
        expect(field(wrapper, "mobile").element.value).toBe("+639185550199");
        expect(status(wrapper).text()).toBe("Saved");
    });
});

describe("useProfileData", () => {
    it("ignores the answer of an older load when a newer one started", async () => {
        const answers = [];
        api.defaults.adapter = (config) => {
            if (config.url !== "/account/profile") return original(config);
            return new Promise((resolve) => answers.push((name) => resolve(reply(config, name))));
        };
        const reply = (config, firstName) => ({
            data: { profile: { firstName, lastName: "X", email: "x@example.com" } },
            status: 200,
            statusText: "",
            headers: {},
            config,
            request: {},
        });
        let loaded;
        const Probe = defineComponent({
            setup() {
                loaded = useProfileData();
                return () => h("p", loaded.profile.value?.firstName ?? "none");
            },
        });
        const wrapper = mount(Probe);
        mounted.push(wrapper);
        loaded.load(); // a second load, while the first is still on its way
        await flushPromises();
        expect(answers).toHaveLength(2);
        answers[1]("New");
        await flushPromises();
        expect(wrapper.text()).toBe("New");
        answers[0]("Old");
        await flushPromises();
        expect(wrapper.text()).toBe("New");
        expect(loaded.loading.value).toBe(false);
    });
});
