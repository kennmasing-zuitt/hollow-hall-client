import { flushPromises, mount } from "@vue/test-utils";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { mockEvents } from "../src/mocks/events.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import { formatDateYear, formatSubBarDate } from "../src/lib/format.js";
import EnquiryPage from "../src/pages/account/EnquiryPage.vue";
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
    it("asks for group size, who it is for, company and notes, and shows no price", async () => {
        const { wrapper } = await open();
        expect(wrapper.get("h1").text()).toBe("Enquire about a Skybox");
        expect(wrapper.get("[data-test=enquiry-user]").text()).toContain(mockUsers[0].email);
        expect(wrapper.get("[role=group][aria-label='Group size']").exists()).toBe(true);
        expect(wrapper.get("output").text()).toBe("6");
        expect(wrapper.text()).toContain("Up to 6 per box");
        expect(wrapper.text()).toContain("Group size");
        expect(wrapper.get("textarea").exists()).toBe(true);
        expect(wrapper.get("label[for=enquiry-mobile]").text()).toBe("Mobile number");
        expect(wrapper.text()).toContain("On request");
        expect(wrapper.text()).not.toMatch(/₱/);
        expect(wrapper.find("input[type=password], input[name*=card]").exists()).toBe(false);
    });

    it("asks who the box is for, with Company or clients chosen, and no preferred contact", async () => {
        const { wrapper } = await open();
        expect(wrapper.get("legend").text()).toBe("Is it for? /");
        const cards = wrapper.findAll(".enquiry-card");
        expect(cards.map((c) => c.text())).toEqual([
            "Friends or family",
            "Company or clients",
            "Something else",
        ]);
        const radios = wrapper.findAll("input[type=radio]");
        expect(radios.map((r) => r.element.value)).toEqual(["friends", "company", "other"]);
        expect(radios.filter((r) => r.element.checked).map((r) => r.element.value)).toEqual([
            "company",
        ]);
        expect(wrapper.text().toLowerCase()).not.toContain("preferred contact");
    });

    it("puts the company field between the radios and the notes", async () => {
        const { wrapper } = await open();
        const label = wrapper.get("label[for=enquiry-company]");
        expect(label.text()).toBe("Company (optional)");
        const fieldset = wrapper.get("fieldset").element;
        const company = wrapper.get("#enquiry-company").element;
        const notes = wrapper.get("#enquiry-notes").element;
        expect(
            fieldset.compareDocumentPosition(company) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(
            company.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(wrapper.get("#enquiry-company").element.value).toBe("");
    });

    it("links back to the VIP page and names the headliner in the eyebrow", async () => {
        const { wrapper } = await open();
        const back = wrapper.get("a.enquiry-back");
        expect(back.attributes("href")).toBe("/events/1/vip");
        expect(back.text()).toBe("← VIP experiences");
        expect(wrapper.get(".enquiry-kicker").text()).toBe(
            `Skybox · SB19 · ${formatSubBarDate(mockEvents[0].startsAt)}`,
        );
    });

    it("shows the panel values and the entry note from the ticket", async () => {
        const { wrapper } = await open();
        const panel = wrapper.get("aside");
        const values = panel.findAll("dd").map((dd) => dd.text());
        expect(values).toEqual([formatDateYear(mockEvents[0].startsAt), "2 of 6", "On request"]);
        expect(panel.findAll(".facts-row--rule")).toHaveLength(0);
        expect(panel.get(".enquiry-age").text()).toBe("18+ · Valid ID for every guest");
    });

    it("lists the account card name, email, then Not you?", async () => {
        const { wrapper } = await open();
        const texts = wrapper.get("[data-test=enquiry-user]").findAll("p, button");
        expect(texts.map((node) => node.text())).toEqual([
            mockUsers[0].name,
            mockUsers[0].email,
            "Not you?",
        ]);
    });

    it("sets the textarea so it cannot be dragged and uses the sans font", async () => {
        const { wrapper } = await open();
        expect(wrapper.get("textarea").classes()).toContain("enquiry-notes");
        const css = readFileSync(
            join(import.meta.dirname, "../src/mods/enquiries/components/EnquiryForm.vue"),
            "utf8",
        );
        const rule = css.match(/\.enquiry-notes \{[^}]*\}/)[0];
        expect(rule).toContain("resize: none");
        expect(rule).toContain("font-family: var(--ah-font-sans)");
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
        const minus = wrapper.get("button[aria-label='Fewer guests']");
        expect(wrapper.get("[role=group]").classes()).toContain("stepper--vip");
        // The mock Skybox holds 6, the same as the server's order cap.
        expect(wrapper.get("output").text()).toBe("6");
        expect(plus.attributes("disabled")).toBeDefined();
        await minus.trigger("click");
        expect(wrapper.get("output").text()).toBe("5");
    });

    it("shows a field error and sends nothing when the mobile number is empty", async () => {
        const { wrapper } = await open();
        await wrapper.get("#enquiry-mobile").setValue("");
        await send(wrapper);
        expect(wrapper.get("#enquiry-mobile-error").text()).toContain("mobile number");
        expect(posts("/enquiries")).toHaveLength(0);
    });
});

describe("EnquiryPage send", () => {
    it("posts the enquiry and shows the reference without a hold or payment", async () => {
        const { wrapper } = await open();
        await wrapper.get("#enquiry-mobile").setValue("0917 555 0142");
        await wrapper.get("input[value=friends]").setValue(true);
        await wrapper.get("#enquiry-company").setValue("Masing Studio");
        await wrapper.get("textarea").setValue("Birthday for the team.");
        await wrapper.get("button[aria-label='Fewer guests']").trigger("click");
        await send(wrapper);

        expect(posts("/enquiries")).toHaveLength(1);
        expect(posts("/enquiries")[0][1]).toEqual({
            eventId: "1",
            tierId: "skybox",
            partySize: 5,
            occasion: "friends",
            company: "Masing Studio",
            mobile: "0917 555 0142",
            notes: "Birthday for the team.",
            newsOptIn: false,
        });
        expect(
            api.post.mock.calls.map(([url]) => url).filter((url) => /hold|pay/.test(url)),
        ).toEqual([]);

        const ref = wrapper.get("[data-test=enquiry-ref]").text();
        expect(ref).toMatch(/HHE-\d{6}-\d{4}/);
        expect(ref).toContain("SKYBOX");
        expect(ref).toContain("5 GUESTS");
        expect(wrapper.get("h1").text()).toBe("We’ll be in touch");
        expect(wrapper.text()).toContain("No payment taken · Nothing reserved yet");
        expect(wrapper.text()).toContain(mockUsers[0].email);
        expect(wrapper.find("form").exists()).toBe(false);
        // The mobile is shown as the server stores it, not as typed.
        expect(wrapper.get("[data-test=enquiry-mobile]").text()).toBe("MOBILE +639175550142");
    });

    it("says the organiser replies by email, with no hold, deadline or payment link", async () => {
        const { wrapper } = await open();
        expect(wrapper.get(".enquiry-foot").text()).toBe(
            "Sending this does not reserve a box or take payment. The organiser replies to you by email.",
        );
        await send(wrapper);
        const steps = wrapper.findAll(".sent-step").map((step) => step.text());
        expect(steps).toHaveLength(2);
        expect(steps[0]).toContain("checks availability for");
        expect(steps[1]).toBe(
            `02They reply by email to ${mockUsers[0].email}, usually within 2 working days.`,
        );
        expect(wrapper.text()).not.toMatch(/48|payment link|secure link|hold a box/i);
        expect(wrapper.text()).not.toMatch(/email (was )?sent/i);
    });

    it("sends once for two submits in the same tick and shows no toast", async () => {
        const { wrapper } = await open();
        const form = wrapper.get("form").element;
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        await flushPromises();
        expect(posts("/enquiries")).toHaveLength(1);
        expect(wrapper.find("[data-test=enquiry-ref]").exists()).toBe(true);
    });

    it("shows the rate-limit message under the button and keeps the form", async () => {
        const { wrapper } = await open();
        api.post.mockRejectedValueOnce({
            response: {
                status: 429,
                data: { message: "Too many enquiries. Try again in an hour." },
            },
        });
        await send(wrapper);
        expect(wrapper.get("[role=alert]").text()).toBe(
            "Too many enquiries. Try again in an hour.",
        );
        expect(wrapper.find("form").exists()).toBe(true);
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
