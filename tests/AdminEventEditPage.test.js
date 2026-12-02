import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import AdminEventEditPage from "../src/pages/AdminEventEditPage.vue";
import { createTestApp, resetEnvironment } from "./helpers.js";

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("../src/notify.js", () => ({ notify: () => toasts }));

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
    await field(wrapper, "Price, all-in (₱)").setValue(String(values.price));
    await field(wrapper, "Quantity").setValue(String(values.quantity));
    await field(wrapper, "Sales start (PHT)").setValue("2026-05-01T10:00");
    await field(wrapper, "Sales end (PHT)").setValue("2026-05-30T12:00");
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
        const text = (l) => `${l.get(".step-number").text()} ${l.get(".step-label").text()}`;
        expect(links.map(text)).toEqual(["01 Details", "02 Tickets and VIP tiers", "03 Publish"]);
        expect(links[0].attributes("aria-current")).toBe("step");
        expect(links[1].attributes("href")).toBe("/admin/events/a4/tickets");
        expect(wrapper.find("h1").text()).toBe("Details");
    });

    it("the Details step has every field, with times labelled PHT", async () => {
        const { wrapper } = await edit("/admin/events/a4/details");
        for (const label of [
            "Event title",
            "Acts",
            "Date",
            "Gates open (PHT)",
            "Show starts (PHT)",
            "Venue",
            "Age limit",
        ]) {
            expect(field(wrapper, label).exists()).toBe(true);
        }
        expect(wrapper.text()).toContain("Cover photo");
        expect(wrapper.findAll("input[type=radio]").length).toBeGreaterThan(3);
        expect(field(wrapper, "Event title").element.value).toBe("Hollow Sessions 05");
        expect(field(wrapper, "Show starts (PHT)").element.value).toBe("20:00");
        expect(field(wrapper, "Age limit").element.value).toBe("18 and up");
        expect(wrapper.get("input[type=radio]:checked").element.value).toBe("band");
    });

    it("adds and removes acts", async () => {
        const { wrapper } = await edit("/admin/events/a4/details");
        await field(wrapper, "Acts").setValue("Hollow Band");
        await click(wrapper, "Add act");
        expect(wrapper.text()).toContain("Hollow Band");
        await wrapper.get("[aria-label='Remove Hollow Band']").trigger("click");
        expect(wrapper.text()).not.toContain("Hollow Band");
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
        expect(wrapper.text()).toMatch(/Saved \d\d:\d\d PHT/);
        expect(toasts.success).toHaveBeenCalledWith("Draft saved");

        await router.push("/admin/events/a4/tickets");
        await settle();
        await wrapper.get("[data-test=tier] button.tier-toggle").trigger("click");
        await field(wrapper, "Price, all-in (₱)").setValue("900");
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
        await field(wrapper, "Benefits").setValue("Free drink");
        await click(wrapper, "Add benefit");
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
        await field(wrapper, "Price, all-in (₱)").setValue("500");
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
        await field(wrapper, "Price, all-in (₱)").setValue("0");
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
        expect(items.every((item) => !item.classes().includes("is-ok"))).toBe(true);
        expect(button(wrapper, "Publish event").attributes("disabled")).toBeDefined();
    });

    it("turns Publish on when the event is ready, then puts it on sale", async () => {
        const { wrapper, router } = await edit("/admin/events/a4/publish");
        const items = wrapper.findAll("[data-test=ready-item]");
        expect(items.every((item) => item.classes().includes("is-ok"))).toBe(true);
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
});

describe("Admin event editor: create an event in three steps", () => {
    it("walks Details, Tickets and Publish", async () => {
        const created = await api.post("/admin/events");
        const id = created.data.event.id;
        const { wrapper, router } = await edit(`/admin/events/${id}/details`);

        await field(wrapper, "Event title").setValue("Hollow Night");
        await field(wrapper, "Date").setValue("2099-09-12");
        await field(wrapper, "Gates open (PHT)").setValue("19:00");
        await field(wrapper, "Show starts (PHT)").setValue("20:30");
        await field(wrapper, "Venue").setValue("The Basement");
        await field(wrapper, "Age limit").setValue("18 and up");
        await wrapper.get("input[type=radio]").setValue();
        await click(wrapper, "Save and continue");
        expect(router.currentRoute.value.params.step).toBe("tickets");
        let event = await stored(id);
        expect(event.startsAt).toBe("2099-09-12T20:30:00+08:00");
        expect(event.gatesAt).toBe("2099-09-12T19:00:00+08:00");
        expect(event.status).toBe("draft");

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

describe("Admin event editor: cancel", () => {
    const dialog = () => document.body.querySelector("[role=dialog]");

    it("asks first, says refunds, and Back does nothing", async () => {
        const { wrapper } = await edit("/admin/events/a1/details");
        await click(wrapper, "Cancel event");
        expect(dialog()).toBeTruthy();
        expect(dialog().textContent).toContain("Cancel this event?");
        expect(dialog().textContent).toContain("The system refunds all 9,800 bookings.");
        expect(dialog().textContent).toContain("You cannot undo this.");

        const back = [...dialog().querySelectorAll("button")].find(
            (b) => b.textContent.trim() === "Back",
        );
        back.click();
        await settle();
        expect(dialog()).toBeNull();
        expect((await stored("a1")).status).toBe("on_sale");
    });

    it("Confirm cancels the event and goes back to the list", async () => {
        const { wrapper, router } = await edit("/admin/events/a1/details");
        await click(wrapper, "Cancel event");
        const confirm = [...dialog().querySelectorAll("button")].find(
            (b) => b.textContent.trim() === "Cancel event",
        );
        confirm.click();
        await settle();

        const event = await stored("a1");
        expect(event.status).toBe("cancelled");
        expect(event.refundedCount).toBe(9800);
        expect(toasts.success).toHaveBeenCalledWith("Event cancelled. 9,800 bookings refunded.");
        expect(router.currentRoute.value.name).toBe("AdminEvents");
    });

    it("a cancelled event cannot be edited or cancelled again", async () => {
        const { wrapper } = await edit("/admin/events/a5/details");
        expect(wrapper.text()).toContain("This event is cancelled");
        expect(button(wrapper, "Cancel event")).toBeUndefined();
        expect(button(wrapper, "Save draft")).toBeUndefined();
        expect(wrapper.get("fieldset").attributes("disabled")).toBeDefined();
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
        await api.patch("/admin/events/a1", {
            startsAt: new Date(Date.now() - 86400000).toISOString(),
        });
        await click(wrapper, "Save draft");
        expect(toasts.error).toHaveBeenCalledWith(
            "Only a published event that is not past can be the Pick of the week.",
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
        expect(wrapper.text()).toContain("Buyers can join a list when this tier sells out.");
        expect(sw.element.checked).toBe(false);
        expect(sw.attributes("role")).toBe("switch");

        await sw.setValue(true);
        expect(wrapper.get("[data-test=tier]").text()).toContain("Waitlist on");
        await click(wrapper, "Save draft");

        expect(patch.mock.calls.at(-1)[1].tiers[0].waitlist).toBe(true);
        expect((await stored("a1")).tiers[0].waitlist).toBe(true);
        expect((await stored("a1")).tiers[1].waitlist).toBe(false);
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
