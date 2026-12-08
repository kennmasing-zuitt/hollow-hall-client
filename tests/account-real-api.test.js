import { flushPromises, mount } from "@vue/test-utils";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Real-API transport (VITE_USE_MOCKS=false) against a test double of the server's HTTP layer
// (hollow-hall-server v1.3.0, account module: GET and PATCH /account/profile, POST
// /account/profile/photo). The mock adapter is replaced by one that counts and throws: every test
// ends by asserting it was never asked to handle a request.
const mocks = vi.hoisted(() => ({ calls: 0 }));
vi.mock("../src/mocks/adapter.js", () => ({
    mockAdapter: () => {
        mocks.calls += 1;
        throw new Error("The mock adapter handled a request in real-API mode.");
    },
    expireMockSession: () => {
        mocks.calls += 1;
    },
}));

const CSRF_MESSAGE = "Invalid CSRF token.";
const VALIDATION_MESSAGE = "Check the highlighted fields.";
const MB = 1024 * 1024;

// The server's mobile rule (users/db/mobile.ts), written out again so the double does not share
// code with the client.
function storedMobile(input) {
    const compact = input.trim().replace(/[\s-]/g, "");
    const stored = /^09\d{9}$/.test(compact) ? `+63${compact.slice(1)}` : compact;
    return /^\+639\d{9}$/.test(stored) ? stored : null;
}

function createServer() {
    const profiles = {
        u1: {
            firstName: "Ana",
            lastName: "Reyes",
            email: "ana@example.com",
            mobile: "+639175550142",
            city: "Makati City",
            memberSince: "2026-11-04T02:00:00.000Z",
        },
        u2: {
            firstName: "Zed",
            lastName: "Admin",
            email: "zed@example.com",
            mobile: "",
            city: "",
            memberSince: "2026-11-01T01:00:00.000Z",
        },
    };
    const sessions = new Map(); // sid -> { csrf, userId }
    let counter = 0;
    const server = {
        profiles,
        sessions,
        cookie: null,
        log: [], // { key, body }
        photos: [], // { name, type, size } for each accepted upload
        force: {}, // "METHOD /path" -> [status, data] | "network"
        gates: {}, // "METHOD /path" -> promise the answer waits for
        alwaysBadCsrf: false,
        signIn(userId) {
            counter += 1;
            server.cookie = `sid-${counter}`;
            sessions.set(server.cookie, { csrf: `tok-${counter}`, userId });
        },
        // The server forgets the session while the tab stays open.
        expire() {
            sessions.delete(server.cookie);
        },
        count(key) {
            return server.log.filter((entry) => entry.key === key).length;
        },
        bodies(key) {
            return server.log.filter((entry) => entry.key === key).map((entry) => entry.body);
        },
    };
    return server;
}

function answer(config, status, data) {
    const response = { data, status, statusText: "", headers: {}, config, request: {} };
    if (status < 400) return response;
    throw new AxiosError(
        `Request failed with status code ${status}`,
        status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
        config,
        {},
        response,
    );
}

// What the server's DTO does with a PATCH body (updateProfile.dto.ts).
function patchProfile(profile, body) {
    const errors = {};
    const next = {};
    for (const [key, label] of [
        ["firstName", "first"],
        ["lastName", "last"],
    ]) {
        const value = typeof body[key] === "string" ? body[key].trim() : "";
        if (!value) errors[key] = `Enter your ${label} name.`;
        else if (value.length > 50) errors[key] = "Use 50 characters or fewer.";
        else next[key] = value;
    }
    if (body.mobile !== undefined) {
        if (!body.mobile.trim()) next.mobile = "";
        else if (!storedMobile(body.mobile)) {
            errors.mobile = "Enter a Philippine mobile number, for example 0917 555 0142.";
        } else next.mobile = storedMobile(body.mobile);
    }
    if (body.city !== undefined) {
        const city = body.city.trim();
        if (city.length > 60) errors.city = "Use 60 characters or fewer.";
        else next.city = city;
    }
    for (const key of Object.keys(body)) {
        if (!["firstName", "lastName", "mobile", "city"].includes(key)) {
            errors[key] = "This field cannot be changed.";
        }
    }
    return { errors, next };
}

function handle(server, config) {
    const method = String(config.method).toUpperCase();
    const path = String(config.url).split("?")[0];
    const session = config.withCredentials ? server.sessions.get(server.cookie) : undefined;
    const body = typeof config.data === "string" ? JSON.parse(config.data) : config.data;

    if (path === "/auth/csrf") {
        if (!session) return answer(config, 401, { message: "Sign in required." });
        return answer(config, 200, { token: session.csrf });
    }
    if (!session) return answer(config, 401, { message: "Sign in required." });
    if (method !== "GET") {
        const sent = config.headers.get("X-CSRF-Token");
        if (server.alwaysBadCsrf || !sent || sent !== session.csrf) {
            return answer(config, 403, { message: CSRF_MESSAGE });
        }
    }
    const profile = server.profiles[session.userId];
    if (path === "/account/profile" && method === "GET") return answer(config, 200, { profile });
    if (path === "/account/profile" && method === "PATCH") {
        const { errors, next } = patchProfile(profile, body);
        if (Object.keys(errors).length) {
            return answer(config, 422, { message: VALIDATION_MESSAGE, errors });
        }
        Object.assign(profile, next);
        const name = `${profile.firstName} ${profile.lastName}`;
        return answer(config, 200, {
            profile,
            user: { id: session.userId, name, email: profile.email, role: "customer" },
        });
    }
    if (path === "/account/profile/photo" && method === "POST") {
        const file = body.get("photo");
        if (!file || typeof file === "string") {
            return answer(config, 422, {
                message: "Choose a photo to upload.",
                errors: { photo: "Choose a photo to upload." },
            });
        }
        if (file.size > 5 * MB) {
            return answer(config, 422, {
                message: "That photo is over 5 MB.",
                errors: { photo: "That photo is over 5 MB." },
            });
        }
        if (!["image/png", "image/jpeg"].includes(file.type)) {
            return answer(config, 422, {
                message: "Use a JPG or PNG photo.",
                errors: { photo: "Use a JPG or PNG photo." },
            });
        }
        config.onUploadProgress?.({ loaded: 2, total: 5 });
        server.photos.push({ name: file.name, type: file.type, size: file.size });
        return answer(config, 200, { ok: true });
    }
    return answer(config, 404, { message: "Not found." });
}

let server;
let app;
let ProfilePage;
const mounted = [];

beforeEach(async () => {
    mocks.calls = 0;
    vi.stubEnv("VITE_USE_MOCKS", "false");
    vi.resetModules();
    server = createServer();
    const [apiModule, pinia, routerModule, vueRouter, page, storeModule] = await Promise.all([
        import("../src/api.js"),
        import("pinia"),
        import("../src/router/index.js"),
        import("vue-router"),
        import("../src/pages/account/ProfilePage.vue"),
        import("../src/mods/auth/auth.store.js"),
    ]);
    pinia.setActivePinia(pinia.createPinia());
    apiModule.api.defaults.adapter = async (config) => {
        const key = `${String(config.method).toUpperCase()} ${String(config.url).split("?")[0]}`;
        const raw = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
        server.log.push({ key, body: raw });
        const forced = server.force[key];
        if (forced === "network") throw new AxiosError("Network Error", "ERR_NETWORK", config);
        let result;
        let failure;
        try {
            result = forced ? answer(config, forced[0], forced[1]) : handle(server, config);
        } catch (e) {
            failure = e;
        }
        const held = server.gates[key];
        if (held) {
            if (held.once) delete server.gates[key];
            await held.promise;
        }
        if (failure) throw failure;
        return result;
    };
    ProfilePage = page.default;
    app = {
        ...apiModule,
        pinia: pinia.createPinia(),
        useAuthStore: storeModule.useAuthStore,
        makeRouter: () =>
            vueRouter.createRouter({
                history: vueRouter.createMemoryHistory(),
                routes: routerModule.routes,
            }),
    };
    server.signIn("u1");
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    // "Tests must fail if an unexpected mock handles a request."
    expect(mocks.calls).toBe(0);
    vi.unstubAllEnvs();
});

// Hold the answer to `key` until the returned function is called (only the next request).
function gate(key) {
    let open;
    const promise = new Promise((resolve) => {
        open = () => resolve();
    });
    server.gates[key] = { promise, once: true };
    return open;
}

async function openProfile() {
    const router = app.makeRouter();
    router.push("/account/profile");
    await router.isReady();
    const wrapper = mount(ProfilePage, { global: { plugins: [app.pinia, router] } });
    mounted.push(wrapper);
    await flushPromises();
    return { wrapper, router };
}

const field = (wrapper, key) => wrapper.get(`input[name="${key}"]`);
async function type(wrapper, key, value) {
    await field(wrapper, key).setValue(value);
    await flushPromises();
}
const submit = async (wrapper) => {
    await wrapper.get("form#profile-form").trigger("submit");
    await flushPromises();
};
const status = (wrapper) => wrapper.findAll("[role=status]").at(-1).text();

function upload(wrapper, file) {
    const input = wrapper.get("input[type=file]");
    Object.defineProperty(input.element, "files", { value: [file], configurable: true });
    return input.trigger("change");
}
const photo = (name, type, size = 10) => {
    const file = new File(["x"], name, { type });
    Object.defineProperty(file, "size", { value: size });
    return file;
};

describe("account over the real transport", () => {
    it("uses the real adapter and sends cookies", () => {
        expect(app.useMocks).toBe(false);
        expect(app.api.defaults.withCredentials).toBe(true);
    });

    it("loads the profile the server sent", async () => {
        const { wrapper } = await openProfile();
        expect(field(wrapper, "firstName").element.value).toBe("Ana");
        expect(field(wrapper, "lastName").element.value).toBe("Reyes");
        // Shown as stored: the server's +639 form, untouched.
        expect(field(wrapper, "mobile").element.value).toBe("+639175550142");
        expect(field(wrapper, "city").element.value).toBe("Makati City");
        expect(wrapper.text()).toContain("Member since NOV 2026");
        expect(wrapper.find("input[name=email]").exists()).toBe(false);
        expect(server.count("GET /account/profile")).toBe(1);
    });

    it("shows empty fields when mobile and city are not set", async () => {
        server.signIn("u2");
        const { wrapper } = await openProfile();
        expect(field(wrapper, "mobile").element.value).toBe("");
        expect(field(wrapper, "city").element.value).toBe("");
        expect(wrapper.get("button.btn-primary").attributes("disabled")).toBeDefined();
    });

    it("shows an error with retry when the load fails (500), and loads on retry", async () => {
        server.force["GET /account/profile"] = [500, { message: "Something went wrong." }];
        const { wrapper } = await openProfile();
        expect(wrapper.text()).toContain("We could not load your profile");
        delete server.force["GET /account/profile"];
        await wrapper.get("button.btn-outline").trigger("click");
        await flushPromises();
        expect(field(wrapper, "firstName").element.value).toBe("Ana");
    });

    it("shows an error with retry when the network is down", async () => {
        server.force["GET /account/profile"] = "network";
        const { wrapper } = await openProfile();
        expect(wrapper.text()).toContain("We could not load your profile");
    });

    it("a 401 on load tells the app the session ended", async () => {
        const handler = vi.fn();
        app.setUnauthorizedHandler(handler);
        server.expire();
        await openProfile();
        expect(handler).toHaveBeenCalledTimes(1);
    });

    it("saves with PATCH: exactly four keys, no email, mobile as typed, answer shown as stored", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "firstName", "  Anna ");
        await type(wrapper, "mobile", "0917 555 0199");
        await type(wrapper, "city", "Taguig");
        await submit(wrapper);

        const [sent] = server.bodies("PATCH /account/profile");
        expect(Object.keys(sent).sort()).toEqual(["city", "firstName", "lastName", "mobile"]);
        expect(sent).toEqual({
            firstName: "Anna",
            lastName: "Reyes",
            mobile: "0917 555 0199",
            city: "Taguig",
        });
        expect(status(wrapper)).toBe("Saved");
        expect(field(wrapper, "mobile").element.value).toBe("+639175550199");
        expect(field(wrapper, "firstName").element.value).toBe("Anna");
        expect(server.profiles.u1.mobile).toBe("+639175550199");
        // The header name follows the answer.
        expect(app.pinia.state.value.auth.user.name).toBe("Anna Reyes");
    });

    it("clears mobile and city with empty strings", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "mobile", "");
        await type(wrapper, "city", "");
        await submit(wrapper);
        expect(server.bodies("PATCH /account/profile")[0]).toMatchObject({ mobile: "", city: "" });
        expect(server.profiles.u1).toMatchObject({ mobile: "", city: "" });
        expect(status(wrapper)).toBe("Saved");
    });

    it("refuses a bad mobile before sending anything", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "mobile", "12345");
        await submit(wrapper);
        expect(server.count("PATCH /account/profile")).toBe(0);
        expect(wrapper.get("#profile-mobile-error").text()).toContain("Philippine mobile");
    });

    it.each([
        ["firstName", "Enter your first name."],
        ["lastName", "Enter your last name."],
        ["mobile", "Enter a Philippine mobile number, for example 0917 555 0142."],
        ["city", "Use 60 characters or fewer."],
    ])("shows a 422 on %s under the field", async (key, message) => {
        const { wrapper } = await openProfile();
        await type(wrapper, "city", "Taguig");
        server.force["PATCH /account/profile"] = [
            422,
            { message: VALIDATION_MESSAGE, errors: { [key]: message } },
        ];
        await submit(wrapper);
        expect(wrapper.find(`#profile-${key}-error`).exists()).toBe(true);
        expect(status(wrapper)).not.toBe("Saved");
    });

    it("words a server name error in the client's own text, not the server's Zod text", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "firstName", "Valid");
        server.force["PATCH /account/profile"] = [
            422,
            {
                message: VALIDATION_MESSAGE,
                errors: { firstName: "Too big: expected string to have <=50 characters" },
            },
        ];
        await submit(wrapper);
        expect(wrapper.get("#profile-firstName-error").text()).toBe("Check your first name.");
    });

    it("a 422 for a key the form does not show is a failed save, not a silent one", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "city", "Taguig");
        server.force["PATCH /account/profile"] = [
            422,
            { message: VALIDATION_MESSAGE, errors: { email: "This field cannot be changed." } },
        ];
        await submit(wrapper);
        expect(wrapper.text()).toContain("We could not save your changes");
    });

    it("a 403 on save is a failed save", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "city", "Taguig");
        server.force["PATCH /account/profile"] = [403, { message: "Not allowed." }];
        await submit(wrapper);
        expect(wrapper.text()).toContain("We could not save your changes");
        expect(status(wrapper)).toBe("Unsaved changes");
    });

    it("a stale CSRF token is replaced once and the save goes through", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "city", "Pasig");
        await submit(wrapper); // the token is now cached
        server.expire();
        server.signIn("u1"); // same user, new session: the cached token is stale
        await type(wrapper, "city", "Taguig");
        await submit(wrapper);
        expect(server.profiles.u1.city).toBe("Taguig");
        expect(server.count("PATCH /account/profile")).toBe(3); // good, refused, retried
        expect(status(wrapper)).toBe("Saved");
    });

    it("a network failure on save is a failed save", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "city", "Taguig");
        server.force["PATCH /account/profile"] = "network";
        await submit(wrapper);
        expect(wrapper.text()).toContain("We could not save your changes");
    });
});

describe("photo upload over the real transport", () => {
    it("sends the file in the photo field and shows the preview only after 200", async () => {
        const create = vi.fn(() => "blob:preview");
        URL.createObjectURL = create;
        URL.revokeObjectURL = vi.fn();
        const { wrapper } = await openProfile();
        const open = gate("POST /account/profile/photo");
        await upload(wrapper, photo("me.png", "image/png"));
        await flushPromises();
        // Still on its way: no preview yet, progress shown, BROWSE off.
        expect(wrapper.find(".account-avatar img").exists()).toBe(false);
        expect(wrapper.get(".photo-drop [role=status]").text()).toBe("Uploading photo 40%");
        expect(wrapper.get(".photo-drop-browse").attributes("disabled")).toBeDefined();
        open();
        await flushPromises();
        expect(wrapper.get(".account-avatar img").attributes("src")).toBe("blob:preview");
        expect(wrapper.find(".photo-drop [role=status]").exists()).toBe(false);
        expect(server.photos).toEqual([{ name: "me.png", type: "image/png", size: 10 }]);
    });

    it("shows the server's text for a 422 (size, type) and no preview", async () => {
        const { wrapper } = await openProfile();
        server.force["POST /account/profile/photo"] = [
            422,
            { message: "That photo is over 5 MB.", errors: { photo: "That photo is over 5 MB." } },
        ];
        await upload(wrapper, photo("me.png", "image/png"));
        await flushPromises();
        expect(wrapper.get(".account-photo-row + [role=alert]").text()).toBe(
            "That photo is over 5 MB.",
        );
        expect(wrapper.find(".account-avatar img").exists()).toBe(false);

        server.force["POST /account/profile/photo"] = [
            422,
            { message: "Use a JPG or PNG photo.", errors: { photo: "Use a JPG or PNG photo." } },
        ];
        await upload(wrapper, photo("me.png", "image/png"));
        await flushPromises();
        expect(wrapper.get(".account-photo-row + [role=alert]").text()).toBe(
            "Use a JPG or PNG photo.",
        );
    });

    it("a 400 and a network failure show the generic line", async () => {
        const { wrapper } = await openProfile();
        server.force["POST /account/profile/photo"] = [400, { message: "Bad request." }];
        await upload(wrapper, photo("me.png", "image/png"));
        await flushPromises();
        expect(wrapper.get(".account-photo-row + [role=alert]").text()).toBe(
            "We could not upload that photo. Try again.",
        );
        server.force["POST /account/profile/photo"] = "network";
        await upload(wrapper, photo("me.png", "image/png"));
        await flushPromises();
        expect(wrapper.get(".account-photo-row + [role=alert]").text()).toBe(
            "We could not upload that photo. Try again.",
        );
        expect(wrapper.find(".account-avatar img").exists()).toBe(false);
        expect(wrapper.get(".photo-drop-browse").attributes("disabled")).toBeUndefined();
    });

    it("the drop zone refuses a 6 MB file and a text file before any request", async () => {
        const { wrapper } = await openProfile();
        await upload(wrapper, photo("big.png", "image/png", 6 * MB));
        expect(wrapper.get(".photo-drop-error").text()).toBe("That photo is over 5 MB.");
        await upload(wrapper, photo("a.txt", "text/plain"));
        expect(wrapper.get(".photo-drop-error").text()).toBe("Use a JPG or PNG photo.");
        expect(server.count("POST /account/profile/photo")).toBe(0);
    });
});

describe("late answers", () => {
    it("a profile that arrives after the account changed is dropped", async () => {
        const open = gate("GET /account/profile");
        const router = app.makeRouter();
        router.push("/account/profile");
        await router.isReady();
        const wrapper = mount(ProfilePage, { global: { plugins: [app.pinia, router] } });
        mounted.push(wrapper);
        await flushPromises();
        expect(wrapper.text()).toContain("Loading your profile");
        // Sign-out / another account while the answer is on its way.
        app.clearCsrf();
        server.signIn("u2");
        open();
        await flushPromises();
        expect(wrapper.find("input[name=firstName]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("Ana");
    });

    it("a save answer that arrives after the account changed touches nothing", async () => {
        const { wrapper } = await openProfile();
        const store = app.useAuthStore(app.pinia);
        store.setUser({ id: "u2", name: "Zed Admin", email: "zed@example.com", role: "admin" });
        await type(wrapper, "city", "Taguig");
        const open = gate("PATCH /account/profile");
        await submit(wrapper);
        expect(status(wrapper)).toBe("Saving");
        app.clearCsrf();
        open();
        await flushPromises();
        expect(status(wrapper)).not.toBe("Saved");
        expect(store.user).toMatchObject({ id: "u2", name: "Zed Admin" });
    });

    it("a late 422 for an old session shows no field error", async () => {
        const { wrapper } = await openProfile();
        await type(wrapper, "city", "Taguig");
        server.force["PATCH /account/profile"] = [
            422,
            { message: VALIDATION_MESSAGE, errors: { city: "Use 60 characters or fewer." } },
        ];
        const open = gate("PATCH /account/profile");
        await submit(wrapper);
        app.clearCsrf();
        open();
        await flushPromises();
        expect(wrapper.find("#profile-city-error").exists()).toBe(false);
    });

    it("a photo answer that arrives after the account changed shows no preview", async () => {
        const create = vi.fn(() => "blob:late");
        URL.createObjectURL = create;
        URL.revokeObjectURL = vi.fn();
        const { wrapper } = await openProfile();
        const open = gate("POST /account/profile/photo");
        await upload(wrapper, photo("me.png", "image/png"));
        await flushPromises();
        app.clearCsrf();
        open();
        await flushPromises();
        expect(create).not.toHaveBeenCalled();
        expect(wrapper.find(".account-avatar img").exists()).toBe(false);
    });
});
