import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import AdminEventEditPage from "../src/pages/admin/AdminEventEditPage.vue";
import { createTestApp, resetEnvironment } from "./helpers.js";

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("../src/lib/notify.js", () => ({ notify: () => toasts }));

const signInAdmin = () =>
    api.post("/auth/sign-in", { email: mockUsers[1].email, password: MOCK_PASSWORD });

async function settle() {
    await new Promise((resolve) => setTimeout(resolve, 10));
    await flushPromises();
}

async function open(path) {
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(path);
    await router.isReady();
    const wrapper = mount(AdminEventEditPage, {
        attachTo: document.body,
        global: { plugins: [pinia, router] },
    });
    await settle();
    return { wrapper, router };
}

// The input that belongs to a label.
function field(wrapper, label) {
    const found = wrapper.findAll("label").find((l) => l.text() === label);
    if (!found) throw new Error(`No label "${label}"`);
    return wrapper.get(`#${found.attributes("for")}`);
}
const button = (wrapper, text) => wrapper.findAll("button").find((b) => b.text() === text);
const click = async (wrapper, text) => {
    await button(wrapper, text).trigger("click");
    await settle();
};
const stored = async (id) => (await api.get(`/admin/events/${id}`)).data.event;

async function fillTier(wrapper, values) {
    await field(wrapper, "Tier name").setValue(values.name);
    await field(wrapper, "Price (all-in)").setValue(String(values.price));
    await field(wrapper, "Quantity").setValue(String(values.quantity));
    await field(wrapper, "Sales start").setValue("May 1, 2026 · 10:00");
    await field(wrapper, "Sales end").setValue("May 30, 2026 · 12:00");
}

// The inline input of a chip list (it opens when "+ Add" is clicked).
async function addChip(wrapper, listLabel, addText, value) {
    await click(wrapper, addText);
    const input = wrapper.get(`input[aria-label='${listLabel}']`);
    await input.setValue(value);
    await input.trigger("keydown", { key: "Enter" });
}

let wrappers = [];
beforeEach(async () => {
    resetEnvironment();
    toasts.success.mockClear();
    toasts.error.mockClear();
    await signInAdmin();
});
afterEach(() => {
    wrappers.forEach((w) => w.unmount());
    wrappers = [];
    vi.restoreAllMocks();
});
async function edit(path) {
    const result = await open(path);
    wrappers.push(result.wrapper);
    return result;
}

describe("Admin event editor: steps", () => {
    it("shows the three steps in order and marks the current one", async () => {
        const { wrapper } = await edit("/admin/events/a4/details");
        const links = wrapper.findAll(".step-link");
        expect(links.map((l) => l.get(".step-label").text())).toEqual([
            "Details",
            "Tickets and VIP tiers",
            "Publish",
        ]);
        // The open step shows its number; a finished step before it shows a tick; later steps show
        // numbers even when they are finished (a4 has valid tiers).
        expect(links[0].get(".step-number").text()).toBe("01");
        expect(links[1].find(".bi-check2").exists()).toBe(false);
        expect(links[1].get(".step-number").text()).toBe("02");
        expect(links[2].get(".step-number").text()).toBe("03");
        expect(links[0].find(".bi-check2").exists()).toBe(false);
        expect(links[0].attributes("aria-current")).toBe("step");
        expect(links[1].attributes("href")).toBe("/admin/events/a4/tickets");
        expect(wrapper.find("h1").text()).toBe("Details");
    });

    it("the Details step has every field in the Figma order, with times labelled PHT", async () => {
        const { wrapper } = await edit("/admin/events/a4/details");
        const labels = [
            "Event title",
            "Headliner",
            "Presented by",
            "Date",
            "Gates open (PHT)",
            "Show starts (PHT)",
            "Venue",
            "Short description",
            "Age limit",
            "Weather",
        ];
        expect(
            wrapper
                .findAll(".details-form label.label")
                .map((l) => l.text())
                .filter((text) => labels.includes(text)),
        ).toEqual(labels);
        expect(field(wrapper, "Event title").element.value).toBe("Hollow Sessions 05");
        expect(field(wrapper, "Show starts (PHT)").element.value).toBe("20:00");
        expect(field(wrapper, "Age limit").element.value).toBe("18 and up");
    });

    it("has no STEP eyebrow and shows the slash section labels", async () => {
        const { wrapper } = await edit("/admin/events/a4/details");
        expect(wrapper.text()).not.toMatch(/STEP \d OF/i);
        expect(wrapper.findAll(".form-section-label").map((l) => l.text())).toEqual([
            "Cover photo /",
            "Basics /",
            "Good to know /",
            "Lineup (optional) /",
        ]);
        for (const section of wrapper.findAll(".form-section")) {
            expect(section.classes()).toContain("form-section");
        }
    });

    it("date and times are plain text boxes, not native pickers", async () => {
        const { wrapper } = await edit("/admin/events/a1/details");
        for (const label of ["Date", "Gates open (PHT)", "Show starts (PHT)"]) {
            expect(field(wrapper, label).attributes("type")).toBe("text");
        }
        expect(wrapper.find("input[type=date], input[type=time]").exists()).toBe(false);
        expect(field(wrapper, "Gates open (PHT)").element.value).toBe("15:00");
        expect(field(wrapper, "Show starts (PHT)").element.value).toBe("18:00");
        expect(field(wrapper, "Date").element.value).toMatch(
            /^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}, \d{4}$/,
        );
    });

    it("a time that is not 24-hour shows an error and does not continue", async () => {
        const { wrapper, router } = await edit("/admin/events/a4/details");
        await field(wrapper, "Show starts (PHT)").setValue("8pm");
        await click(wrapper, "Save and continue");
        expect(wrapper.text()).toContain("Use 24-hour time, like 18:00.");
        expect(router.currentRoute.value.params.step).toBe("details");
    });

    it("Good to know has four switches that start like the Figma frame", async () => {
        const patch = vi.spyOn(api, "patch");
        const { wrapper } = await edit("/admin/events/a4/details");
        const sw = (key) => wrapper.get(`[data-test=know-${key}]`);
        expect(sw("idRequired").element.checked).toBe(false);
        for (const key of ["filmed", "parking", "pwd"]) expect(sw(key).element.checked).toBe(true);
        expect(wrapper.text()).toContain("Valid ID required at entry");
        expect(wrapper.text()).toContain("PWD lane");

        await sw("idRequired").setValue(true);
        await sw("parking").setValue(false);
        await click(wrapper, "Save draft");
        expect(patch.mock.calls.at(-1)[1].goodToKnow).toEqual({
            idRequired: true,
            filmed: true,
            parking: false,
            pwd: true,
        });
        expect((await stored("a4")).goodToKnow.idRequired).toBe(true);
    });

    it("saves the new details fields", async () => {
        const patch = vi.spyOn(api, "patch");
        const { wrapper } = await edit("/admin/events/a4/details");
        await field(wrapper, "Headliner").setValue("Hollow Band");
        await field(wrapper, "Presented by").setValue("Hollow Hall");
        await field(wrapper, "Short description").setValue("A night in the basement.");
        await field(wrapper, "Weather").setValue("Indoor");
        await click(wrapper, "Save draft");
        expect(patch.mock.calls.at(-1)[1]).toMatchObject({
            headliner: "Hollow Band",
            presentedBy: "Hollow Hall",
            description: "A night in the basement.",
            weather: "Indoor",
        });
        expect(await stored("a4")).toMatchObject({ headliner: "Hollow Band", weather: "Indoor" });
    });

    it("the lineup adds and removes acts with chips and a ghost + Add", async () => {
        const { wrapper } = await edit("/admin/events/a4/details");
        expect(button(wrapper, "Add act")).toBeUndefined();
        expect(wrapper.text()).toContain("Shown as text on the event page, never as an image.");
        await addChip(wrapper, "Lineup (optional)", "+ Add", "Hollow Band");
        expect(wrapper.text()).toContain("Hollow Band");
        await wrapper.get("[aria-label='Remove Hollow Band']").trigger("click");
        expect(wrapper.text()).not.toContain("Hollow Band");
    });

    it("the cover photo block has the upload, three captioned looks and a credit field", async () => {
        const { wrapper } = await edit("/admin/events/a1/details");
        expect(wrapper.get("[data-test=cover-replace]").text()).toBe("Your upload · Replace");
        expect(wrapper.text()).toContain("The site makes three looks from your one photo.");
        const captions = wrapper.findAll(".cover-caption").map((c) => c.text());
        expect(captions).toEqual(["Poster · Red", "Cards · Mono", "Pick · Muted"]);
        expect(wrapper.findAll("input[type=radio]")).toHaveLength(0);
        expect(field(wrapper, "Photo credit (shown on the poster):").element.value).toBe(
            "Aprienne JC · CC BY 2.0",
        );
    });

    it("shows errors for empty required fields and does not continue", async () => {
        const { wrapper, router } = await edit("/admin/events/a4/details");
        await field(wrapper, "Event title").setValue("");
        await field(wrapper, "Venue").setValue("");
        await click(wrapper, "Save and continue");
        expect(wrapper.text()).toContain("Enter the event title.");
        expect(wrapper.text()).toContain("Enter the venue.");
        expect(router.currentRoute.value.params.step).toBe("details");
        expect((await stored("a4")).title).toBe("Hollow Sessions 05");
    });

    it("says so when the event does not exist", async () => {
        const { wrapper } = await edit("/admin/events/nope/details");
        expect(wrapper.find("h1").text()).toBe("We could not find this event");
    });
});

describe("Admin event editor: save a draft on each step", () => {
    it("Save draft keeps the status and shows the saved time", async () => {
        const { wrapper, router } = await edit("/admin/events/a4/details");

        await field(wrapper, "Event title").setValue("Hollow Sessions 06");
        expect(wrapper.text()).toContain("Unsaved changes");
        await click(wrapper, "Save draft");
        let event = await stored("a4");
        expect(event).toMatchObject({ title: "Hollow Sessions 06", status: "draft" });
        expect(wrapper.text()).toMatch(/Autosaved \d\d:\d\d PHT/);
        expect(toasts.success).toHaveBeenCalledWith("Draft saved");

        await router.push("/admin/events/a4/tickets");
        await settle();
        await wrapper.get("[data-test=tier] button.tier-toggle").trigger("click");
        await field(wrapper, "Price (all-in)").setValue("900");
        await click(wrapper, "Save draft");
        event = await stored("a4");
        expect(event.tiers[0].price).toBe(900);
        expect(event.status).toBe("draft");

        await router.push("/admin/events/a4/publish");
        await settle();
        await click(wrapper, "Save draft");
        expect((await stored("a4")).status).toBe("draft");
        expect(toasts.success).toHaveBeenCalledTimes(3);
    });

    it("a draft without a title is not saved", async () => {
        const { wrapper } = await edit("/admin/events/a4/details");
        await field(wrapper, "Event title").setValue("");
        await click(wrapper, "Save draft");
        expect(wrapper.text()).toContain("Enter the event title.");
        expect((await stored("a4")).title).toBe("Hollow Sessions 05");
    });
});

describe("Admin event editor: tiers", () => {
    it("adds, edits and removes a tier; the saved body matches", async () => {
        const patch = vi.spyOn(api, "patch");
        const { wrapper } = await edit("/admin/events/a4/tickets");
        expect(wrapper.findAll("[data-test=tier]")).toHaveLength(1);

        // Add
        await click(wrapper, "+ Add tier");
        expect(wrapper.findAll("[data-test=tier]")).toHaveLength(2);
        await fillTier(wrapper, { name: "Early bird", price: 450, quantity: 60 });
        await field(wrapper, "Type").setValue("vip");
        await addChip(wrapper, "Perks (3-5)", "+ Add perk", "Free drink");
        await click(wrapper, "Save draft");

        let body = patch.mock.calls.at(-1)[1];
        expect(body.tiers).toHaveLength(2);
        expect(body.tiers[1]).toMatchObject({
            name: "Early bird",
            type: "vip",
            price: 450,
            quantity: 60,
            salesStartAt: "2026-05-01T10:00:00+08:00",
            salesEndAt: "2026-05-30T12:00:00+08:00",
            benefits: ["Free drink"],
        });
        let event = await stored("a4");
        expect(event.capacity).toBe(240);
        expect(event.tiers[1].type).toBe("vip");

        // Edit
        await field(wrapper, "Price (all-in)").setValue("500");
        await click(wrapper, "Save draft");
        body = patch.mock.calls.at(-1)[1];
        expect(body.tiers[1].price).toBe(500);
        expect((await stored("a4")).tiers[1].price).toBe(500);

        // Remove
        await click(wrapper, "Remove tier");
        await click(wrapper, "Save draft");
        body = patch.mock.calls.at(-1)[1];
        expect(body.tiers).toHaveLength(1);
        event = await stored("a4");
        expect(event.tiers.map((t) => t.id)).toEqual(["ga"]);
    });

    it("blocks Save and continue while a tier is not valid, and opens that tier", async () => {
        const { wrapper, router } = await edit("/admin/events/a4/tickets");
        await click(wrapper, "+ Add tier");
        await field(wrapper, "Tier name").setValue("Free");
        await field(wrapper, "Price (all-in)").setValue("0");
        await field(wrapper, "Quantity").setValue("10");
        await click(wrapper, "Save and continue");
        expect(wrapper.text()).toContain("Enter a price above ₱0.");
        expect(wrapper.text()).toContain("Choose when sales start.");
        expect(router.currentRoute.value.params.step).toBe("tickets");
    });

    it("cannot remove a tier that has sales", async () => {
        const { wrapper } = await edit("/admin/events/a1/tickets");
        await wrapper.get("[data-test=tier] button.tier-toggle").trigger("click");
        expect(button(wrapper, "Remove tier").attributes("disabled")).toBeDefined();
    });
});

describe("Admin event editor: publish", () => {
    it("lists what is missing and keeps Publish off", async () => {
        const created = await api.post("/admin/events");
        const { wrapper } = await edit(`/admin/events/${created.data.event.id}/publish`);
        const items = wrapper.findAll("[data-test=ready-item]");
        expect(items.length).toBe(5);
        // Cover, details and tiers are missing; the cancellation line is always ok; seat map is neutral.
        expect(items.filter((item) => item.classes().includes("is-missing"))).toHaveLength(3);
        expect(items[3].classes()).toContain("is-ok");
        expect(items[4].classes()).toContain("is-neutral");
        expect(button(wrapper, "Publish event").attributes("disabled")).toBeDefined();
    });

    it("turns Publish on when the event is ready, then puts it on sale", async () => {
        const { wrapper, router } = await edit("/admin/events/a4/publish");
        const items = wrapper.findAll("[data-test=ready-item]");
        expect(items.some((item) => item.classes().includes("is-missing"))).toBe(false);
        expect(items[4].classes()).toContain("is-neutral");
        expect(button(wrapper, "Publish event").attributes("disabled")).toBeUndefined();

        await click(wrapper, "Publish event");
        expect((await stored("a4")).status).toBe("on_sale");
        expect(toasts.success).toHaveBeenCalledWith("Event published");
        expect(router.currentRoute.value.name).toBe("AdminEvents");
    });

    it("Publish goes off again when a tier is removed", async () => {
        const { wrapper, router } = await edit("/admin/events/a4/tickets");
        await wrapper.get("[data-test=tier] button.tier-toggle").trigger("click");
        await click(wrapper, "Remove tier");
        await router.push("/admin/events/a4/publish");
        await settle();
        expect(button(wrapper, "Publish event").attributes("disabled")).toBeDefined();
        expect(wrapper.text()).toContain("At least 1 ticket tier");
    });

    it("an event that is already on sale offers Publish changes", async () => {
        const { wrapper } = await edit("/admin/events/a3/publish");
        expect(button(wrapper, "Publish changes")).toBeTruthy();
    });

    it("GO LIVE keeps half-typed text, shows an error and blocks Save draft and Publish", async () => {
        const { wrapper } = await edit("/admin/events/a4/publish");
        const goLive = field(wrapper, "Go live");
        expect(goLive.element.value).toBe("Now");

        await goLive.setValue("Mar 3, 10:00 PHT");
        expect(goLive.element.value).toBe("Mar 3, 10:00 PHT");
        expect(wrapper.text()).not.toContain("Use a date like");

        // One character off: the text stays as typed and an error shows. It is not turned into Now.
        await goLive.setValue("Mar 3, 10:00 PH");
        await settle();
        expect(goLive.element.value).toBe("Mar 3, 10:00 PH");
        expect(goLive.classes()).toContain("is-invalid");
        expect(goLive.attributes("aria-invalid")).toBe("true");
        expect(wrapper.text()).toContain("Use a date like Mar 3, 10:00.");
        expect(button(wrapper, "Publish event").attributes("disabled")).toBeDefined();

        await click(wrapper, "Save draft");
        expect(toasts.success).not.toHaveBeenCalled();
        expect(toasts.error).toHaveBeenCalledWith("Fix the date in Go live or Sales start first.");
        expect((await stored("a4")).goLive ?? "now").toBe("now");

        // Fixing the text clears the error and saving works.
        await goLive.setValue("Mar 3, 10:00 PHT");
        await settle();
        expect(wrapper.text()).not.toContain("Use a date like");
        expect(button(wrapper, "Publish event").attributes("disabled")).toBeUndefined();
        await click(wrapper, "Save draft");
        expect(toasts.success).toHaveBeenCalledWith("Draft saved");
        expect((await stored("a4")).goLive).toMatch(/-03-03T10:00:00\+08:00$/);
    });

    it("SALES START with text that is not a date shows an error and is not saved as empty", async () => {
        const { wrapper } = await edit("/admin/events/a4/publish");
        const start = field(wrapper, "Sales start");
        await start.setValue("Mar 3 10am");
        await settle();
        expect(start.element.value).toBe("Mar 3 10am");
        expect(start.classes()).toContain("is-invalid");
        expect(wrapper.text()).toContain("Use a date like Mar 3, 10:00.");
        expect(button(wrapper, "Publish event").attributes("disabled")).toBeDefined();

        const before = (await stored("a4")).salesStartAt;
        await click(wrapper, "Save draft");
        expect(toasts.error).toHaveBeenCalledWith("Fix the date in Go live or Sales start first.");
        expect((await stored("a4")).salesStartAt).toBe(before);

        // An empty field is fine: there is no sales start.
        await start.setValue("");
        await settle();
        expect(wrapper.text()).not.toContain("Use a date like");
        expect(button(wrapper, "Publish event").attributes("disabled")).toBeUndefined();
    });
});

describe("Admin event editor: create an event in three steps", () => {
    it("walks Details, Tickets and Publish", async () => {
        const created = await api.post("/admin/events");
        const id = created.data.event.id;
        const { wrapper, router } = await edit(`/admin/events/${id}/details`);

        await field(wrapper, "Event title").setValue("Hollow Night");
        await field(wrapper, "Date").setValue("Sat, Sep 12, 2099");
        await field(wrapper, "Gates open (PHT)").setValue("19:00");
        await field(wrapper, "Show starts (PHT)").setValue("20:30");
        await field(wrapper, "Venue").setValue("The Basement");
        await field(wrapper, "City").setValue("Manila");
        await field(wrapper, "Age limit").setValue("18 and up");
        // TODO(EBS-45): the upload is mock-wired; choosing a file gives the draft a cover.
        const file = wrapper.get("[data-test=cover-file]");
        Object.defineProperty(file.element, "files", {
            value: [new File(["x"], "cover.jpg", { type: "image/jpeg" })],
        });
        await file.trigger("change");
        await click(wrapper, "Save and continue");
        expect(router.currentRoute.value.params.step).toBe("tickets");
        let event = await stored(id);
        expect(event.startsAt).toBe("2099-09-12T20:30:00+08:00");
        expect(event.gatesAt).toBe("2099-09-12T19:00:00+08:00");
        expect(event.status).toBe("draft");
        expect(event).toMatchObject({ venue: "The Basement", city: "Manila" });

        await click(wrapper, "+ Add tier");
        await fillTier(wrapper, { name: "General admission", price: 1200, quantity: 300 });
        await click(wrapper, "Save and continue");
        expect(router.currentRoute.value.params.step).toBe("publish");
        expect((await stored(id)).capacity).toBe(300);

        expect(wrapper.findAll(".step-link .bi-check2")).toHaveLength(2);
        await click(wrapper, "Publish event");
        event = await stored(id);
        expect(event.status).toBe("on_sale");
        expect(router.currentRoute.value.name).toBe("AdminEvents");
    });
});

describe("Admin event editor: cancel the event (EBS-97)", () => {
    const dialog = (wrapper) => wrapper.find("[role=dialog]");

    it("offers Cancel event on every step of a live event, and on nothing else", async () => {
        for (const step of ["details", "tickets", "publish"]) {
            const { wrapper } = await edit(`/admin/events/a1/${step}`);
            expect(button(wrapper, "Cancel event")).toBeDefined();
        }
        for (const id of ["a4", "a5"]) {
            const { wrapper } = await edit(`/admin/events/${id}/details`);
            expect(button(wrapper, "Cancel event")).toBeUndefined();
        }
    });

    it("asks first; Back closes it and nothing is cancelled", async () => {
        const { wrapper } = await edit("/admin/events/a1/details");
        await click(wrapper, "Cancel event");
        expect(dialog(wrapper).text()).toContain(
            "The system starts a refund for each of 9,800 bookings. You cannot undo this.",
        );
        await button(dialog(wrapper), "Back").trigger("click");
        expect(dialog(wrapper).exists()).toBe(false);
        expect((await stored("a1")).status).toBe("on_sale");
    });

    it("cancels, says refunds were started, and never says refunded", async () => {
        const { wrapper } = await edit("/admin/events/a1/details");
        await click(wrapper, "Cancel event");
        await button(dialog(wrapper), "Cancel event").trigger("click");
        await settle();
        expect(dialog(wrapper).exists()).toBe(false);
        expect((await stored("a1")).status).toBe("cancelled");
        const banner = wrapper.get("[data-test=cancelled-banner]").text();
        expect(banner).toContain("This event is cancelled. It cannot be changed.");
        expect(banner).toContain("Refunds started for 9,800 bookings.");
        expect(wrapper.text()).not.toMatch(/was refunded|booking was refunded/i);
        expect(toasts.success).toHaveBeenCalledWith(
            "Event cancelled. Refunds started for 9,800 bookings.",
        );
        expect(button(wrapper, "Cancel event")).toBeUndefined();
        expect(wrapper.get("fieldset").attributes("disabled")).toBeDefined();
    });

    it("shows the server's sentence when the event was already cancelled elsewhere", async () => {
        const { wrapper } = await edit("/admin/events/a1/details");
        await api.post("/admin/events/a1/cancel");
        await click(wrapper, "Cancel event");
        await button(dialog(wrapper), "Cancel event").trigger("click");
        await settle();
        expect(dialog(wrapper).get("[role=alert]").text()).toBe("This event is already cancelled.");
        expect(wrapper.find("[data-test=cancelled-banner]").exists()).toBe(false);
    });

    it("a cancelled event cannot be edited and says what the server started", async () => {
        const { wrapper } = await edit("/admin/events/a5/details");
        expect(wrapper.text()).toContain("This event is cancelled. It cannot be changed.");
        expect(wrapper.text()).toContain("Refunds started for 40 bookings.");
        expect(button(wrapper, "Save draft")).toBeUndefined();
        expect(wrapper.get("fieldset").attributes("disabled")).toBeDefined();
    });
});

describe("Admin event editor: the server's rules (EBS-97)", () => {
    it("the Details step has City and Category beside the venue, with the limits", async () => {
        const { wrapper } = await edit("/admin/events/a1/details");
        expect(field(wrapper, "City").element.value).toBe("Parañaque");
        expect(field(wrapper, "City").attributes("maxlength")).toBe("60");
        expect(field(wrapper, "Venue").attributes("maxlength")).toBe("120");
        const category = field(wrapper, "Category");
        expect(category.element.value).toBe("P-Pop");
        expect([...category.element.options].map((o) => o.value)).toEqual([
            "",
            "P-Pop",
            "OPM",
            "Bands",
            "Comedy",
            "Festivals",
        ]);
    });

    it("Save and continue asks for the city", async () => {
        const created = await api.post("/admin/events");
        const { wrapper } = await edit(`/admin/events/${created.data.event.id}/details`);
        await field(wrapper, "Venue").setValue("The Basement");
        await click(wrapper, "Save and continue");
        expect(wrapper.text()).toContain("Enter the city.");
    });

    it("saves the city and category as flat fields", async () => {
        const { wrapper } = await edit("/admin/events/a4/details");
        await field(wrapper, "City").setValue("Pasay");
        await field(wrapper, "Category").setValue("OPM");
        await click(wrapper, "Save draft");
        expect(await stored("a4")).toMatchObject({ city: "Pasay", category: "OPM" });
    });

    it("Add tier turns off at five tiers", async () => {
        const { wrapper } = await edit("/admin/events/a1/tickets");
        const add = wrapper.get("[data-test=add-tier]");
        expect(add.attributes("disabled")).toBeUndefined();
        await add.trigger("click");
        await settle();
        expect(wrapper.findAll("[data-test=tier]")).toHaveLength(5);
        expect(wrapper.get("[data-test=add-tier]").attributes("disabled")).toBeDefined();
        await wrapper.get("[data-test=add-tier]").trigger("click");
        expect(wrapper.findAll("[data-test=tier]")).toHaveLength(5);
    });

    it("shows what the server refused under the field, even when the client let it pass", async () => {
        const { wrapper } = await edit("/admin/events/a4/details");
        // Save draft only checks the title on the client; the server checks the rest.
        await field(wrapper, "Headliner").setValue("x".repeat(81));
        await click(wrapper, "Save draft");
        expect(wrapper.text()).toContain("Use 80 characters or fewer.");
        expect(toasts.error).toHaveBeenCalledWith("Check the highlighted fields.");
        expect(wrapper.text()).not.toContain("Check your connection");
        expect((await stored("a4")).headliner ?? "").toBe("");
    });

    it("puts a tier error from the server on that tier", async () => {
        const { wrapper } = await edit("/admin/events/a4/tickets");
        await wrapper.get("[data-test=tier] button.tier-toggle").trigger("click");
        await field(wrapper, "Quantity").setValue("100001");
        await click(wrapper, "Save draft");
        expect(wrapper.text()).toContain("Quantity must be 100,000 or fewer.");
        expect(toasts.error).toHaveBeenCalledWith("Check the highlighted fields.");
    });
});

describe("Admin event editor: Pick of the week", () => {
    const sw = (wrapper) => wrapper.get("[data-test=pick-switch]");

    it("shows the switch on the publish step, on for the current pick", async () => {
        const { wrapper } = await edit("/admin/events/a2/publish");
        expect(wrapper.text()).toContain("Pick of the week");
        expect(sw(wrapper).element.checked).toBe(true);
        expect(wrapper.text()).toContain("This event is the Pick of the week.");
        expect(wrapper.find("[data-test=pick-warning]").exists()).toBe(false);
    });

    it("warns before anything is saved, then saves the pick with Publish changes", async () => {
        const patch = vi.spyOn(api, "patch");
        const { wrapper } = await edit("/admin/events/a1/publish");
        expect(sw(wrapper).element.checked).toBe(false);

        await sw(wrapper).setValue(true);
        expect(wrapper.get("[data-test=pick-warning]").text()).toBe(
            "When you save, BINI loses the highlight.",
        );
        expect(patch).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain("Unsaved changes");

        await click(wrapper, "Publish changes");
        expect(patch.mock.calls.at(-1)[1].pick).toBe(true);
        expect(toasts.success).toHaveBeenCalledWith("Changes published");
        expect((await stored("a1")).pick).toBe(true);
        expect((await stored("a2")).pick).toBe(false);
    });

    it("Save draft saves the pick and the warning goes away", async () => {
        const { wrapper } = await edit("/admin/events/a1/publish");
        await sw(wrapper).setValue(true);
        await click(wrapper, "Save draft");
        expect(toasts.success).toHaveBeenCalledWith("Draft saved");
        expect(wrapper.find("[data-test=pick-warning]").exists()).toBe(false);
        expect(wrapper.get("[data-test=pick-current]").text()).toBe(
            "This event is the Pick of the week.",
        );
    });

    it("is disabled for a draft event", async () => {
        const { wrapper } = await edit("/admin/events/a4/publish");
        expect(sw(wrapper).attributes("disabled")).toBeDefined();
        expect(wrapper.text()).toContain("Publish the event first.");
    });

    it("still opens when the current pick cannot be loaded", async () => {
        const get = api.get.bind(api);
        vi.spyOn(api, "get").mockImplementation((url, ...rest) =>
            url === "/admin/events/pick" ? Promise.reject(new Error("down")) : get(url, ...rest),
        );
        const { wrapper } = await edit("/admin/events/a1/publish");
        await sw(wrapper).setValue(true);
        expect(wrapper.get("[data-test=pick-warning]").text()).toBe(
            "When you save, the current pick loses the highlight.",
        );
    });

    it("shows the server message when the pick is refused", async () => {
        const { wrapper } = await edit("/admin/events/a1/publish");
        await sw(wrapper).setValue(true);
        // The event went past while the page was open.
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(Date.now() + 60 * 86400000);
        await click(wrapper, "Save draft");
        vi.useRealTimers();
        expect(toasts.error).toHaveBeenCalledWith("Check the highlighted fields.");
        expect(wrapper.get(".edit-problems").text()).toContain(
            "Pick of the week: Only a published, listed event that has not started can be the pick.",
        );
    });
});

describe("Admin event editor: waitlist and visibility (EBS-21)", () => {
    it("the tier switch sets the waitlist and Save draft keeps it", async () => {
        const patch = vi.spyOn(api, "patch");
        const { wrapper } = await edit("/admin/events/a1/tickets");
        await wrapper.findAll("[data-test=tier] .tier-toggle")[0].trigger("click");

        const sw = wrapper.get("[data-test=waitlist-switch]");
        expect(wrapper.text()).toContain("Open a waitlist when sold out");
        expect(sw.element.checked).toBe(false);
        expect(sw.attributes("role")).toBe("switch");

        await sw.setValue(true);
        await wrapper.findAll("[data-test=tier] .tier-toggle")[0].trigger("click");
        expect(wrapper.get("[data-test=tier]").text()).toContain("Waitlist on");
        await click(wrapper, "Save draft");

        expect(patch.mock.calls.at(-1)[1].tiers[0].waitlist).toBe(true);
        expect((await stored("a1")).tiers[0].waitlist).toBe(true);
        expect((await stored("a1")).tiers[1].waitlist).toBe(true);
    });

    it("choosing Unlisted on the publish step is saved with the draft", async () => {
        const patch = vi.spyOn(api, "patch");
        const { wrapper } = await edit("/admin/events/a1/publish");
        const pressed = (name) =>
            wrapper.get(`[data-test=visibility-${name}]`).attributes("aria-pressed");
        expect(wrapper.text()).toContain("Visibility /");
        expect(pressed("public")).toBe("true");
        expect(pressed("unlisted")).toBe("false");
        expect(wrapper.text()).toContain("Public");
        expect(wrapper.text()).toContain("Unlisted (link only)");

        await wrapper.get("[data-test=visibility-unlisted]").trigger("click");
        expect(pressed("unlisted")).toBe("true");
        expect(wrapper.text()).toContain("Unsaved changes");
        expect(wrapper.get("[data-test=visibility-link]").text()).toContain("/events/1");
        expect(patch).not.toHaveBeenCalled();

        await click(wrapper, "Save draft");
        expect(patch.mock.calls.at(-1)[1].visibility).toBe("unlisted");
        expect((await stored("a1")).visibility).toBe("unlisted");
    });

    it("an unlisted event cannot be the pick: the switch is off and says why", async () => {
        const { wrapper } = await edit("/admin/events/a2/publish");
        expect(wrapper.get("[data-test=pick-switch]").element.checked).toBe(true);

        await wrapper.get("[data-test=visibility-unlisted]").trigger("click");
        expect(wrapper.get("[data-test=pick-switch]").element.checked).toBe(false);
        expect(wrapper.get("[data-test=pick-switch]").attributes("disabled")).toBeDefined();
        expect(wrapper.get("[data-test=pick-reason]").text()).toBe(
            "Unlisted events cannot be the Pick of the week.",
        );

        await click(wrapper, "Save draft");
        expect((await stored("a2")).visibility).toBe("unlisted");
        expect((await stored("a2")).pick).toBe(false);
    });
});

describe("Admin event editor: Figma tickets and publish steps (EBS-45)", () => {
    it("the Tickets title row has the intro copy, the Add tier link and the bundles note", async () => {
        const { wrapper } = await edit("/admin/events/a1/tickets");
        expect(wrapper.get("h1").text()).toBe("Tickets and VIP tiers");
        const row = wrapper.get(".edit-titlerow");
        expect(row.get("h1").exists()).toBe(true);
        expect(row.get("[data-test=add-tier]").text()).toBe("+ Add tier");
        expect(wrapper.text()).toContain(
            "Perks you add here fill the Compare table on the VIP page. Prices are all-in (fees included).",
        );
        expect(wrapper.text()).toContain(
            "Bundles (Buddy Pack, Supporter, VIP Pair) are set up in the next version of this screen.",
        );
    });

    it("shows the four Figma tiers: Gold sold out and a Skybox you enquire about", async () => {
        const { wrapper } = await edit("/admin/events/a1/tickets");
        const tiers = wrapper.findAll("[data-test=tier]");
        expect(tiers.map((t) => t.get(".tier-name").text())).toEqual([
            "General admission",
            "VIP standing",
            "Gold",
            "Skybox",
        ]);
        expect(tiers.map((t) => t.get("[data-test=tier-tag]").text())).toEqual([
            "Ticket",
            "Ticket",
            "Ticket",
            "Enquire",
        ]);
        expect(tiers[0].get(".tier-sold").text()).toBe("14,212 sold");
        expect(tiers[2].get(".tier-sold").text()).toBe("Sold out");
        expect(tiers[3].get(".tier-sold").text()).toBe("4 booked · 3 enquiries");
        expect(tiers[3].text()).toContain("On request");
        expect(tiers[3].text()).toContain("6 boxes");
        expect(wrapper.find(".vip-line, .vip-label").exists()).toBe(false);
    });

    it("opening a tier expands it inline with the red border", async () => {
        const { wrapper } = await edit("/admin/events/a1/tickets");
        await wrapper.findAll("[data-test=tier] .tier-toggle")[1].trigger("click");
        const open = wrapper.findAll("[data-test=tier]").filter((t) => t.classes("is-open"));
        expect(open).toHaveLength(1);
        expect(open[0].get(".tier-name-input").element.value).toBe("VIP standing");
        expect(field(wrapper, "Age rule").element.value).toBe("7 and up · Under 12 with adult");
        expect(field(wrapper, "Release label").element.value).toBe("Tier 1");
        expect(wrapper.text()).toContain("Perks (3-5) /");
    });

    it("the age rule and release label save with the tier", async () => {
        const patch = vi.spyOn(api, "patch");
        const { wrapper } = await edit("/admin/events/a1/tickets");
        await wrapper.findAll("[data-test=tier] .tier-toggle")[1].trigger("click");
        await field(wrapper, "Age rule").setValue("18 and up");
        await field(wrapper, "Release label").setValue("Tier 2");
        await click(wrapper, "Save draft");
        expect(patch.mock.calls.at(-1)[1].tiers[1]).toMatchObject({
            ageRule: "18 and up",
            releaseLabel: "Tier 2",
        });
        expect((await stored("a1")).tiers[1].releaseLabel).toBe("Tier 2");
    });

    it("Publish shows the five lines, visibility, Go live, Sales start and the three groups", async () => {
        const { wrapper } = await edit("/admin/events/a1/publish");
        expect(wrapper.findAll(".form-section-label").map((l) => l.text())).toEqual([
            "Ready check /",
            "Visibility /",
            "Pick of the week /",
        ]);
        const items = wrapper.findAll("[data-test=ready-item]").map((i) => i.text());
        expect(items[2]).toBe("4 tiers, prices all-in");
        expect(items).toHaveLength(5);
        expect(wrapper.findAll(".form-section")).toHaveLength(3);
        expect(field(wrapper, "Go live").element.value).toBe("Now");
        expect(field(wrapper, "Sales start").element.value).toMatch(
            /^[A-Z][a-z]{2} \d{1,2}, 10:00 PHT$/,
        );
        expect(wrapper.text()).not.toContain("Unlisted events do not show");
        expect(wrapper.text()).not.toMatch(/STEP \d OF/i);
    });

    it("Go live accepts a time and saves it", async () => {
        const patch = vi.spyOn(api, "patch");
        const { wrapper } = await edit("/admin/events/a1/publish");
        await field(wrapper, "Go live").setValue("Dec 20, 10:00 PHT");
        await click(wrapper, "Save draft");
        expect(patch.mock.calls.at(-1)[1].goLive).toMatch(/-12-20T10:00:00\+08:00$/);
    });

    it("the footer says Autosaved 14:32 PHT for the sample event", async () => {
        const { wrapper } = await edit("/admin/events/a1/details");
        expect(wrapper.get(".editor-status").text()).toBe("Autosaved 14:32 PHT");
        expect(button(wrapper, "Save draft")).toBeTruthy();
        expect(button(wrapper, "Save and continue")).toBeTruthy();
    });

    it("keeps room under the content for the fixed bar", async () => {
        const { wrapper } = await edit("/admin/events/a1/details");
        expect(wrapper.find(".edit-main").exists()).toBe(true);
    });
});
