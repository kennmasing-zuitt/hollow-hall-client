import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import EnquiryPage from "../src/pages/EnquiryPage.vue";
import { createTestApp, resetEnvironment } from "./helpers.js";

const PATH = "/events/1/enquire/skybox";
const mounted = [];

const signIn = () =>
    api.post("/auth/sign-in", { email: mockUsers[0].email, password: MOCK_PASSWORD });
const posts = (url) => api.post.mock.calls.filter(([target]) => target === url);

async function open(path = PATH, { signedIn = true } = {}) {
    if (signedIn) await signIn();
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(path);
    await router.isReady();
    const wrapper = mount(EnquiryPage, {
        global: { plugins: [pinia, router] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    await flushPromises();
    return { wrapper, router };
}

const send = async (wrapper) => {
    await wrapper.get("form").trigger("submit");
    await flushPromises();
};

beforeEach(() => {
    resetEnvironment();
    vi.spyOn(api, "post");
});

afterEach(() => {
    for (const wrapper of mounted.splice(0)) wrapper.unmount();
    vi.restoreAllMocks();
});

describe("EnquiryPage access", () => {
    it("sends a guest to sign in and keeps the way back", async () => {
        const { router } = await open(PATH, { signedIn: false });
        expect(router.currentRoute.value.name).toBe("SignIn");
        expect(router.currentRoute.value.query.redirect).toBe(PATH);
    });
});

describe("EnquiryPage form", () => {
    it("asks for party size, preferred contact and notes, and shows no price", async () => {
        const { wrapper } = await open();
        expect(wrapper.get("h1").text()).toBe("Enquire about a Skybox");
        expect(wrapper.get("[data-test=enquiry-user]").text()).toContain(mockUsers[0].email);
        expect(wrapper.get("[role=group][aria-label='Party size']").exists()).toBe(true);
        expect(wrapper.get("output").text()).toBe("8");
        expect(wrapper.text()).toContain("Up to 8 per box");
        const radios = wrapper.findAll("input[type=radio]");
        expect(radios.map((r) => r.element.value)).toEqual(["email", "phone", "sms"]);
        expect(wrapper.get("textarea").exists()).toBe(true);
        expect(wrapper.get("label[for=enquiry-mobile]").text()).toBe("Mobile number");
        expect(wrapper.text()).toContain("On request");
        expect(wrapper.text()).not.toMatch(/₱/);
        expect(wrapper.find("input[type=password], input[name*=card]").exists()).toBe(false);
    });

    it("starts with the news checkbox unticked", async () => {
        const { wrapper } = await open();
        const box = wrapper.get("input[type=checkbox]");
        expect(box.element.checked).toBe(false);
        expect(wrapper.text()).toContain("Send me news from Live Nation PH (optional)");
    });

    it("stops the party size at the box size", async () => {
        const { wrapper } = await open();
        const plus = wrapper.get("button[aria-label='More guests']");
        expect(plus.attributes("disabled")).toBeDefined();
        const minus = wrapper.get("button[aria-label='Fewer guests']");
        await minus.trigger("click");
        expect(wrapper.get("output").text()).toBe("7");
        await plus.trigger("click");
        expect(wrapper.get("output").text()).toBe("8");
    });

    it("shows a field error and sends nothing when SMS has no mobile number", async () => {
        const { wrapper } = await open();
        await wrapper.get("#enquiry-mobile").setValue("");
        await wrapper.get("input[value=sms]").setValue(true);
        await send(wrapper);
        expect(wrapper.get("#enquiry-mobile-error").text()).toContain("mobile number");
        expect(posts("/enquiries")).toHaveLength(0);
    });
});

describe("EnquiryPage send", () => {
    it("posts the enquiry and shows the reference without a hold or payment", async () => {
        const { wrapper } = await open();
        await wrapper.get("#enquiry-mobile").setValue("0917 555 0142");
        await wrapper.get("input[value=sms]").setValue(true);
        await wrapper.get("textarea").setValue("Birthday for the team.");
        await wrapper.get("button[aria-label='Fewer guests']").trigger("click");
        await send(wrapper);

        expect(posts("/enquiries")).toHaveLength(1);
        expect(posts("/enquiries")[0][1]).toEqual({
            eventId: "1",
            tierId: "skybox",
            partySize: 7,
            contact: "sms",
            mobile: "0917 555 0142",
            notes: "Birthday for the team.",
            newsOptIn: false,
        });
        expect(
            api.post.mock.calls.map(([url]) => url).filter((url) => /hold|pay/.test(url)),
        ).toEqual([]);

        const ref = wrapper.get("[data-test=enquiry-ref]").text();
        expect(ref).toMatch(/ENQ-\d{6}-\d{4}/);
        expect(ref).toContain("SKYBOX");
        expect(ref).toContain("7 GUESTS");
        expect(wrapper.get("h1").text()).toBe("We’ll be in touch");
        expect(wrapper.text()).toContain("No payment taken · Nothing reserved yet");
        expect(wrapper.text()).toContain(mockUsers[0].email);
        expect(wrapper.find("form").exists()).toBe(false);
    });

    it("sends the news opt-in only when ticked", async () => {
        const { wrapper } = await open();
        await wrapper.get("input[type=checkbox]").setValue(true);
        await send(wrapper);
        expect(posts("/enquiries")[0][1].newsOptIn).toBe(true);
    });

    it("shows the server's field errors on a 422", async () => {
        const { wrapper } = await open();
        api.post.mockRejectedValueOnce({
            response: { status: 422, data: { errors: { notes: "Too long from the server." } } },
        });
        await send(wrapper);
        expect(wrapper.get("#enquiry-notes-error").text()).toBe("Too long from the server.");
        expect(wrapper.find("form").exists()).toBe(true);
    });
});

describe("EnquiryPage states", () => {
    it("shows loading first", async () => {
        await signIn();
        const { pinia, router } = await createTestApp({ guard: true });
        router.push(PATH);
        await router.isReady();
        const wrapper = mount(EnquiryPage, { global: { plugins: [pinia, router] } });
        mounted.push(wrapper);
        expect(wrapper.find(".state-loading").exists()).toBe(true);
        await flushPromises();
        expect(wrapper.find(".state-loading").exists()).toBe(false);
    });

    it("shows an error with retry, then the form", async () => {
        const original = api.get;
        let offline = true;
        vi.spyOn(api, "get").mockImplementation((url, ...rest) =>
            offline && url.startsWith("/events/")
                ? Promise.reject(new Error("offline"))
                : original(url, ...rest),
        );
        const { wrapper } = await open();
        expect(wrapper.find(".state-error").exists()).toBe(true);
        offline = false;
        await wrapper.get(".state-error button").trigger("click");
        await flushPromises();
        expect(wrapper.find("form").exists()).toBe(true);
    });

    it("says so when the tier is not taken on request", async () => {
        const { wrapper } = await open("/events/1/enquire/ga");
        expect(wrapper.find("form").exists()).toBe(false);
        expect(wrapper.get("h1").text()).toBe("No enquiry for this ticket");
        expect(wrapper.get("a").attributes("href")).toBe("/events/1");
    });

    it("says so when the event does not exist", async () => {
        const { wrapper } = await open("/events/nope/enquire/skybox");
        expect(wrapper.get("h1").text()).toBe("No enquiry for this ticket");
    });

    it("has a Skybox tier to enquire about in the mock data", () => {
        const tier = mockEvents[0].tiers.find((t) => t.id === "skybox");
        expect(tier.onRequest).toBe(true);
    });
});
