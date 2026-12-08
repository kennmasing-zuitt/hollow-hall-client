import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import AdminEventsPage from "../src/pages/admin/AdminEventsPage.vue";
import * as service from "../src/mods/admin-events/admin-events.api.js";
import { createTestApp, mountInAdminLayout, resetEnvironment } from "./helpers.js";

const signInAdmin = () =>
    api.post("/auth/sign-in", { email: mockUsers[1].email, password: MOCK_PASSWORD });

async function settle() {
    await new Promise((resolve) => setTimeout(resolve, 10));
    await flushPromises();
}

async function open(path = "/admin/events") {
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(path);
    await router.isReady();
    const wrapper = mountInAdminLayout(AdminEventsPage, { global: { plugins: [pinia, router] } });
    await settle();
    return { wrapper, router };
}

const rows = (wrapper) => wrapper.findAll("[data-test=admin-event-row]");
const rowFor = (wrapper, title) => rows(wrapper).find((row) => row.text().includes(title));

beforeEach(async () => {
    resetEnvironment();
    await signInAdmin();
});
afterEach(() => vi.restoreAllMocks());

describe("Admin events list: Pick of the week", () => {
    it("labels the picked event only, without sponsor wording", async () => {
        const { wrapper } = await open();
        expect(rowFor(wrapper, "BINI").get("[data-test=row-pick]").text()).toBe("Pick of the week");
        expect(wrapper.findAll("[data-test=row-pick]")).toHaveLength(1);
        expect(wrapper.text()).not.toMatch(/sponsor|promoted|advert|featured/i);
    });

    it("moves the label when another event is picked", async () => {
        await api.patch("/admin/events/a1", { pick: true });
        const { wrapper } = await open();
        expect(rowFor(wrapper, "SB19").find("[data-test=row-pick]").exists()).toBe(true);
        expect(rowFor(wrapper, "BINI").find("[data-test=row-pick]").exists()).toBe(false);
    });
});

describe("Admin events list", () => {
    it("shows status, date (PHT), sold / capacity and gross for each event", async () => {
        const { wrapper } = await open();
        expect(rows(wrapper)).toHaveLength(5);

        const sb19 = rowFor(wrapper, "SB19");
        expect(sb19.find("[data-test=row-status]").text()).toBe("On sale");
        expect(sb19.find("[data-test=row-date]").text()).toMatch(
            /^[A-Z]{3}, [A-Z]{3} \d{1,2} · 18:00 PHT$/,
        );
        expect(sb19.find("[data-test=row-sold]").text()).toBe("18,420 / 25,000");
        expect(sb19.find("[data-test=row-gross]").text()).toBe("₱52.4M");
        expect(sb19.text()).toContain("SMDC Festival Grounds");

        expect(rowFor(wrapper, "BINI").find("[data-test=row-gross]").text()).toBe("₱96.7M");
        expect(rowFor(wrapper, "Comedy Manila").find("[data-test=row-gross]").text()).toBe("₱254K");

        const draft = rowFor(wrapper, "Hollow Sessions 05");
        expect(draft.find("[data-test=row-status]").text()).toBe("Draft");
        expect(draft.find("[data-test=row-sold]").text()).toBe("0 / 180");
        expect(draft.find("[data-test=row-gross]").text()).toBe("—");

        const cancelled = rowFor(wrapper, "Manila Music Fest");
        expect(cancelled.find("[data-test=row-status]").text()).toBe("Cancelled");
        expect(cancelled.find("[data-test=row-gross]").text()).toBe("Refunded");
    });

    it("each row has an Edit link to step 1 of that event", async () => {
        const { wrapper } = await open();
        const link = rowFor(wrapper, "BINI")
            .findAll("a")
            .find((a) => a.text().startsWith("Edit"));
        expect(link.attributes("href")).toBe("/admin/events/a2/details");
    });

    it("has the Create event button in the top bar, red, and none in the page body", async () => {
        const { wrapper } = await open();
        const bar = wrapper.get("[data-test=admin-bar]");
        const barLinks = bar.findAll("a").filter((a) => a.text() === "+ Create event");
        expect(barLinks).toHaveLength(1);
        expect(barLinks[0].attributes("href")).toBe("/admin/events/new");
        expect(barLinks[0].classes()).toContain("btn-primary");
        // The only other one is the phone-width bar under the title (hidden by CSS on desktop).
        const body = wrapper.findAll("a").filter((a) => a.text() === "+ Create event");
        expect(body.filter((a) => !bar.element.contains(a.element))).toHaveLength(1);
        expect(body.find((a) => !bar.element.contains(a.element)).classes()).toContain(
            "events-create-mobile",
        );
    });

    it("lists on-sale events first, then drafts, with cancelled last", async () => {
        const { wrapper } = await open();
        const names = rows(wrapper).map((row) => row.get(".row-title").text());
        expect(names).toEqual([
            "SB19 · Wakas at Simula",
            "BINI",
            "Comedy Manila: Big Room",
            "Hollow Sessions 05",
            "Manila Music Fest",
        ]);
    });

    it("shows the date on one line, the venue, and an EDIT → action", async () => {
        const { wrapper } = await open();
        const comedy = rowFor(wrapper, "Comedy Manila");
        expect(comedy.get("[data-test=row-date]").text()).not.toContain("\n");
        expect(comedy.text()).toContain("Hollow Hall · Main Hall");
        const edit = comedy.findAll("a").find((a) => a.text().startsWith("Edit →"));
        expect(edit.attributes("href")).toBe("/admin/events/a3/details");
    });

    it("puts the pick chip next to the name, not in the status cell", async () => {
        const { wrapper } = await open();
        const bini = rowFor(wrapper, "BINI");
        const pick = bini.get("[data-test=row-pick]");
        expect(bini.get("[data-test=row-main]").element.contains(pick.element)).toBe(true);
        expect(bini.get("[data-test=row-status]").element.contains(pick.element)).toBe(false);
        expect(bini.get("[data-test=row-status]").text()).toBe("On sale");
        expect(pick.classes()).toContain("chip-pick");
    });

    it("shows landscape thumbnails, not squares", async () => {
        const { wrapper } = await open();
        const photo = rows(wrapper)[0].get("figure");
        expect(photo.attributes("style")).toContain("aspect-ratio: 36 / 25");
    });

    it("has a search with a magnifier and a LIST / CALENDAR toggle", async () => {
        const { wrapper } = await open();
        expect(wrapper.find(".events-search .bi-search").exists()).toBe(true);
        const toggle = wrapper.get("[data-test=list-toggle]");
        const [list, calendar] = toggle.findAll("button");
        expect(list.text()).toBe("List");
        expect(list.attributes("aria-pressed")).toBe("true");
        expect(calendar.text()).toContain("Calendar");
        expect(calendar.attributes("aria-disabled")).toBe("true");
    });

    it("ends with the footer note (set in capitals by CSS, so the copy is mixed case)", async () => {
        const { wrapper } = await open();
        const note = wrapper.get("[data-test=events-note]");
        expect(note.text()).toBe(
            "5 events · Gross includes fees · Refunds shown separately in reports",
        );
        expect(note.classes()).toContain("label");
    });

    it("shows the filter chips with counts and filters by status", async () => {
        const { wrapper, router } = await open();
        const chips = () => wrapper.findAll(".status-chip").map((c) => c.text());
        expect(chips()).toEqual(["All · 5", "On sale · 3", "Draft · 1", "Past · 0"]);

        await wrapper.findAll(".status-chip")[2].trigger("click");
        await settle();
        expect(router.currentRoute.value.query.status).toBe("draft");
        expect(rows(wrapper)).toHaveLength(1);
        expect(rows(wrapper)[0].text()).toContain("Hollow Sessions 05");
        expect(wrapper.findAll(".status-chip")[2].attributes("aria-pressed")).toBe("true");
    });

    it("opens the status named in the address", async () => {
        const { wrapper } = await open("/admin/events?status=on_sale");
        expect(rows(wrapper)).toHaveLength(3);
    });

    it("searches by title", async () => {
        const { wrapper, router } = await open();
        await wrapper.get("#admin-search").setValue("bini");
        await new Promise((resolve) => setTimeout(resolve, 350));
        await settle();
        expect(router.currentRoute.value.query.q).toBe("bini");
        expect(rows(wrapper)).toHaveLength(1);
        // The search box stays on screen while it searches.
        expect(wrapper.find("#admin-search").exists()).toBe(true);
    });

    it("says so when nothing matches, and clears the filters", async () => {
        const { wrapper, router } = await open("/admin/events?status=past");
        expect(wrapper.text()).toContain("No events match");
        await wrapper
            .findAll("button")
            .find((b) => b.text().startsWith("Clear"))
            .trigger("click");
        await settle();
        expect(router.currentRoute.value.query).toEqual({});
        expect(rows(wrapper)).toHaveLength(5);
    });

    it("shows a loading state first", async () => {
        const { pinia, router } = await createTestApp({ guard: true });
        router.push("/admin/events");
        await router.isReady();
        const wrapper = mount(AdminEventsPage, { global: { plugins: [pinia, router] } });
        expect(wrapper.find("[role=status]").text()).toBe("Loading events");
        await settle();
        expect(wrapper.text()).not.toContain("Loading events");
    });

    it("shows the empty state with a Create your first event button", async () => {
        vi.spyOn(service, "listAdminEvents").mockResolvedValue({
            items: [],
            page: 1,
            pageSize: 12,
            total: 0,
            totalPages: 1,
            counts: { all: 0, on_sale: 0, draft: 0, past: 0, cancelled: 0 },
        });
        const { wrapper } = await open();
        expect(wrapper.find("h1").text()).toBe("Create your first event");
        const buttons = wrapper.findAll("a").filter((a) => a.text() === "+ Create event");
        // The empty state keeps its own button; the top bar has none (Figma).
        expect(buttons).toHaveLength(1);
        expect(buttons[0].attributes("href")).toBe("/admin/events/new");
        expect(wrapper.get("[data-test=admin-bar]").text()).not.toContain("Create event");
    });

    it("shows an error state and retries", async () => {
        const spy = vi.spyOn(service, "listAdminEvents").mockRejectedValueOnce(new Error("down"));
        const { wrapper } = await open();
        expect(wrapper.find("[role=alert]").text()).toContain("We could not load the events");
        spy.mockRestore();
        await wrapper.get("button.btn-outline").trigger("click");
        await settle();
        expect(rows(wrapper)).toHaveLength(5);
    });

    it("pages 12 events at a time", async () => {
        for (let i = 0; i < 9; i += 1) await api.post("/admin/events");
        const { wrapper } = await open();
        expect(rows(wrapper)).toHaveLength(12);
        const next = wrapper.findAll("a").find((a) => a.text().includes("Next"));
        expect(next.attributes("href")).toBe("/admin/events?page=2");
    });
});
