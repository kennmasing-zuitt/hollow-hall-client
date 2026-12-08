import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import AdminBookingsPage from "../src/pages/admin/AdminBookingsPage.vue";
import * as service from "../src/mods/admin-bookings/admin-bookings.api.js";
import { createTestApp, mountInAdminLayout, resetEnvironment } from "./helpers.js";

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("../src/lib/notify.js", () => ({ notify: () => toasts }));
const download = vi.hoisted(() => ({ downloadText: vi.fn() }));
vi.mock("../src/lib/download.js", () => download);

const signInAdmin = () =>
    api.post("/auth/sign-in", { email: mockUsers[1].email, password: MOCK_PASSWORD });

async function settle(ms = 10) {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await flushPromises();
}

// jsdom has no matchMedia. `narrow` decides whether the page shows details full screen.
function stubScreen({ narrow }) {
    window.matchMedia = vi.fn((query) => ({
        matches: narrow,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }));
}

const mounted = [];
async function open(path = "/admin/bookings", { narrow = false } = {}) {
    stubScreen({ narrow });
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(path);
    await router.isReady();
    const wrapper = mountInAdminLayout(AdminBookingsPage, {
        global: { plugins: [pinia, router] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    await settle();
    return { wrapper, router };
}

const rows = (wrapper) => wrapper.findAll("[data-test=admin-booking-row]");
const rowFor = (wrapper, text) => rows(wrapper).find((row) => row.text().includes(text));
const refs = (wrapper) => rows(wrapper).map((row) => row.find("[data-test=row-ref]").text());
const currentQuery = (router) => router.currentRoute.value.query;

beforeEach(async () => {
    resetEnvironment();
    toasts.success.mockClear();
    toasts.error.mockClear();
    download.downloadText.mockClear();
    await signInAdmin();
});
afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount());
    vi.restoreAllMocks();
    delete window.matchMedia;
    document.body.style.overflow = "";
});

const chips = (wrapper) => wrapper.findAll("[data-test=filter-chip]");
const chipLabels = (wrapper) => chips(wrapper).map((chip) => chip.find("button").text());
// Open the chip's menu and pick an option by its text.
async function choose(wrapper, chipIndex, optionText) {
    await chips(wrapper)[chipIndex].find("button").trigger("click");
    const option = chips(wrapper)
        [chipIndex].findAll("[role=option]")
        .find((o) => o.text() === optionText);
    await option.trigger("click");
    await settle();
}

describe("Admin bookings list", () => {
    it("shows the seven Figma rows for the last 7 days, with every column", async () => {
        const { wrapper, router } = await open();
        const headers = wrapper.find(".bookings-columns").text();
        for (const name of ["Booking", "Buyer", "Event", "Booked", "Tickets", "Total", "Status"]) {
            expect(headers).toContain(name);
        }

        expect(refs(wrapper)).toEqual([
            "HHB-260418-0731",
            "HHB-260418-0730",
            "HHE-260418-0093",
            "HHB-260419-1188",
            "HHB-260430-0042",
            "HHB-260418-0712",
            "HHB-260509-0112",
        ]);
        // The default is the last 7 days, so the address stays clean.
        expect(currentQuery(router)).toEqual({});

        const row = rowFor(wrapper, "HHB-260418-0730");
        expect(row.find("[data-test=row-name]").text()).toBe("Andrea Santos");
        expect(row.find("[data-test=row-email]").text()).toBe("andrea.s@example.com");
        expect(row.find("[data-test=row-event]").text()).toBe("SB19 · Wakas at Simula");
        expect(row.find("[data-test=row-tickets]").text()).toBe("2 × VIP");
        expect(row.find("[data-test=row-total]").text()).toBe("₱25,000");
        expect(row.find("[data-test=row-booked]").text()).toBe("APR 1 · 20:58");
        expect(row.find("[data-test=row-status]").text()).toBe("Confirmed");
    });

    it("shows the toolbar: search with icon, Buyers on, Attendees off, outlined Export CSV", async () => {
        const { wrapper } = await open();
        expect(wrapper.find(".filters-search .bi-search").exists()).toBe(true);
        expect(wrapper.find("#bookings-search").attributes("placeholder")).toBe(
            "Search booking no., email or name",
        );
        const [buyers, attendees] = wrapper.findAll("[data-test=segment-toggle] button");
        expect(buyers.text()).toBe("Buyers");
        expect(buyers.classes()).toContain("is-active");
        expect(attendees.text()).toBe("Attendees");
        expect(attendees.classes()).not.toContain("is-active");

        const exportButton = wrapper.get("[data-test=export-csv]");
        expect(exportButton.classes()).toContain("btn-outline");
        expect(exportButton.classes()).not.toContain("btn-primary");
        // The organiser Create event button is outlined here too (red only on Events).
        const create = wrapper.get("[data-test=admin-create]");
        expect(create.classes()).toContain("btn-outline");
        expect(create.classes()).not.toContain("btn-primary");
    });

    it("lets Attendees be pressed but keeps the list on buyers (mock)", async () => {
        const { wrapper } = await open();
        const [buyers, attendees] = wrapper.findAll("[data-test=segment-toggle] button");
        await attendees.trigger("click");
        expect(attendees.attributes("aria-pressed")).toBe("true");
        expect(buyers.attributes("aria-pressed")).toBe("false");
        expect(wrapper.find("[role=status]").text()).toContain("not available yet");
        expect(rows(wrapper)).toHaveLength(7);
    });

    it("has three chips and no select, and the count shares their row", async () => {
        const { wrapper } = await open();
        expect(wrapper.find("select").exists()).toBe(false);
        expect(chipLabels(wrapper).map((t) => t.replace("▾", "").trim())).toEqual([
            "Event: All",
            "Last 7 days",
            "Status: All",
        ]);
        const [event, date, status] = chips(wrapper);
        expect(date.find("button").classes()).toContain("is-active");
        expect(event.find("button").classes()).not.toContain("is-active");
        expect(status.find("button").classes()).not.toContain("is-active");

        const count = wrapper.get("[data-test=bookings-count]");
        expect(count.text()).toBe("7 OF 2,418 · NEWEST FIRST");
        // Chips and count sit in one row.
        expect(count.element.closest(".filters-chips")).toBe(
            event.element.closest(".filters-chips"),
        );
    });

    it("shows the needs-a-reply note and the demo link, and no pagination", async () => {
        const { wrapper } = await open();
        expect(wrapper.get("[data-test=needs-reply]").text()).toBe(
            "NEEDS A REPLY: 1 MESSAGE · 1 SKYBOX ENQUIRY",
        );
        expect(wrapper.get("[data-test=demo-no-results]").text()).toBe(
            "Demo: search with no results →",
        );
        expect(wrapper.find("nav[aria-label=Pagination]").exists()).toBe(false);
        expect(wrapper.find(".pagination").exists()).toBe(false);
    });

    it("the demo link shows the no-results state", async () => {
        const { wrapper, router } = await open();
        await wrapper.get("[data-test=demo-no-results]").trigger("click");
        await settle(400);
        expect(currentQuery(router).q).toBe("zzzz");
        expect(rows(wrapper)).toHaveLength(0);
        expect(wrapper.text()).toContain("No bookings found");
        expect(wrapper.get("[data-test=bookings-count]").text()).toBe("0 OF 2,418 · NEWEST FIRST");
    });

    it("shows one status look per row and links an enquiry to the enquiry", async () => {
        const { wrapper } = await open();
        const statusOf = (ref) => rowFor(wrapper, ref).get("[data-test=row-status]");
        expect(statusOf("HHB-260418-0731").classes()).toContain("is-message");
        expect(statusOf("HHB-260418-0731").text()).toBe("Message");
        expect(statusOf("HHB-260418-0730").classes()).toContain("is-confirmed");
        expect(statusOf("HHE-260418-0093").classes()).toContain("is-enquiry");
        expect(statusOf("HHB-260418-0712").classes()).toContain("is-pending");
        expect(statusOf("HHB-260509-0112").classes()).toContain("is-cancelled");

        const enquiry = rowFor(wrapper, "HHE-260418-0093");
        expect(enquiry.get("[data-test=row-tickets]").text()).toBe("6 guests");
        expect(enquiry.get("[data-test=row-total]").text()).toBe("On request");
        expect(enquiry.get("[data-test=row-event]").text()).toBe("SB19 · Skybox");
        expect(enquiry.get("a").attributes("href")).toBe("/admin/enquiries/HHE-260418-0093");
        expect(rowFor(wrapper, "HHB-260509-0112").get("[data-test=row-total]").text()).toBe(
            "₱5,000",
        );
    });

    it("moves an old ?page= link to the first page and keeps no page controls", async () => {
        const { wrapper } = await open("/admin/bookings?page=2&date=all");
        expect(rows(wrapper)).toHaveLength(12);
        // Page 1 again: the Figma sample is dated April, so it comes after the newer seeds.
        expect(refs(wrapper)).not.toContain("HHB-251120-0210");
        expect(wrapper.find("nav[aria-label=Pagination]").exists()).toBe(false);
    });

    it("searches by name after the typing pause and keeps it in the address", async () => {
        const { wrapper, router } = await open();
        await wrapper.find("#bookings-search").setValue("Miguel");
        // Nothing yet: the address waits until typing stops.
        expect(currentQuery(router).q).toBeUndefined();
        await settle(400);

        expect(currentQuery(router).q).toBe("Miguel");
        expect(refs(wrapper)).toEqual(["HHB-260419-1188"]);
        expect(wrapper.find("[data-test=bookings-count]").text()).toBe("1 OF 2,418 · NEWEST FIRST");
    });

    it("searches by reference and by email", async () => {
        const { wrapper } = await open();
        await wrapper.find("#bookings-search").setValue("hb-260418-0731");
        await settle(400);
        expect(refs(wrapper)).toEqual(["HHB-260418-0731"]);

        await wrapper.find("#bookings-search").setValue("bea.cruz@example.com");
        await settle(400);
        expect(refs(wrapper)).toEqual(["HHB-260430-0042"]);
    });

    it("filters by status, event and date through the chips", async () => {
        const { wrapper, router } = await open();

        await choose(wrapper, 2, "Cancelled");
        expect(currentQuery(router)).toEqual({ status: "cancelled" });
        expect(refs(wrapper)).toEqual(["HHB-260509-0112"]);
        expect(chips(wrapper)[2].find("button").classes()).toContain("is-active");
        expect(chipLabels(wrapper)[2]).toContain("Status: Cancelled");

        await choose(wrapper, 2, "All");
        await choose(wrapper, 0, "BINI");
        expect(currentQuery(router)).toEqual({ event: "2" });
        expect(refs(wrapper)).toEqual(["HHB-260419-1188"]);
        expect(chips(wrapper)[0].find("button").classes()).toContain("is-active");

        await choose(wrapper, 0, "All events");
        await choose(wrapper, 1, "Any time");
        expect(currentQuery(router)).toEqual({ date: "all" });
        expect(rows(wrapper)).toHaveLength(12);
        expect(chips(wrapper)[1].find("button").classes()).not.toContain("is-active");
        expect(wrapper.find("[data-test=bookings-count]").text()).toBe(
            "12 OF 2,418 · NEWEST FIRST",
        );

        await choose(wrapper, 1, "Last 7 days");
        expect(currentQuery(router)).toEqual({});
        expect(rows(wrapper)).toHaveLength(7);
    });

    it("offers Message and Enquiry in the Status menu, in Figma order", async () => {
        const { wrapper } = await open();
        await chips(wrapper)[2].find("button").trigger("click");
        expect(
            chips(wrapper)[2]
                .findAll("[role=option]")
                .map((o) => o.text()),
        ).toEqual(["All", "Message", "Confirmed", "Enquiry", "Pending", "Failed", "Cancelled"]);
        await chips(wrapper)[2].findAll("[role=option]")[1].trigger("click");
        await settle();
        expect(refs(wrapper)).toEqual(["HHB-260418-0731"]);
    });

    it("offers every event that has bookings in the Event chip", async () => {
        const { wrapper } = await open();
        await chips(wrapper)[0].find("button").trigger("click");
        const options = chips(wrapper)[0]
            .findAll("[role=option]")
            .map((o) => o.text());
        expect(options[0]).toBe("All events");
        expect(options).toContain("SB19 · Wakas at Simula");
        expect(options).toContain("WAKAS AT SIMULA");
        expect(options).toContain("Midnight Static");
    });

    it("says nothing matched and clears the search and filters", async () => {
        const { wrapper, router } = await open("/admin/bookings?status=confirmed");
        await wrapper.find("#bookings-search").setValue("nobody@nowhere");
        await settle(400);

        expect(rows(wrapper)).toHaveLength(0);
        expect(wrapper.text()).toContain("No bookings found");
        expect(wrapper.text()).toContain("nobody@nowhere");
        const clear = wrapper
            .findAll("button")
            .find((b) => b.text() === "Clear search and filters");
        expect(clear.classes()).toContain("btn-primary");

        await clear.trigger("click");
        await settle();
        expect(currentQuery(router)).toEqual({ date: "all" });
        expect(wrapper.find("#bookings-search").element.value).toBe("");
        expect(rows(wrapper).length).toBeGreaterThan(7);
    });

    it("shows No bookings yet when the organiser has no bookings at all", async () => {
        vi.spyOn(service, "listAdminBookings").mockResolvedValue({
            items: [],
            page: 1,
            totalPages: 1,
            total: 0,
            events: [],
            allTotal: 0,
            needsReply: { message: 0, enquiry: 0 },
        });
        const { wrapper } = await open();
        expect(wrapper.text()).toContain("No bookings yet");
        expect(wrapper.text()).not.toContain("No bookings found");
    });

    it("Clear search and filters shows bookings again when the default week is empty", async () => {
        const real = service.listAdminBookings;
        const spy = vi.spyOn(service, "listAdminBookings").mockImplementation(async (params) => {
            const data = await real(params);
            if (params.date !== "7d") return data;
            return { ...data, items: [], total: 0, totalPages: 1 };
        });
        const { wrapper, router } = await open();
        expect(wrapper.text()).not.toContain("No bookings yet");
        expect(wrapper.text()).toContain("No bookings found");
        expect(rows(wrapper)).toHaveLength(0);

        const clear = wrapper
            .findAll("button")
            .find((b) => b.text() === "Clear search and filters");
        await clear.trigger("click");
        await settle();
        expect(currentQuery(router)).toEqual({ date: "all" });
        expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ date: "all" }));
        expect(rows(wrapper).length).toBeGreaterThan(0);
    });

    it("shows an error with Try again when the list cannot load", async () => {
        const spy = vi.spyOn(service, "listAdminBookings").mockRejectedValueOnce(new Error("down"));
        const { wrapper } = await open();
        expect(wrapper.text()).toContain("We could not load the bookings");

        const retry = wrapper.findAll("button").find((b) => b.text() === "Try again");
        await retry.trigger("click");
        await settle();
        expect(spy).toHaveBeenCalledTimes(2);
        expect(rows(wrapper)).toHaveLength(7);
    });

    it("has a Bookings link in the organiser navigation", async () => {
        const { wrapper } = await open();
        const link = wrapper.findAll("nav a").find((a) => a.text() === "Bookings");
        expect(link.attributes("href")).toBe("/admin/bookings");
    });
});

describe("Admin bookings list on a phone (Figma 103-3873)", () => {
    it("shows the 5 newest rows and counts 5", async () => {
        const { wrapper } = await open("/admin/bookings", { narrow: true });
        expect(refs(wrapper)).toEqual([
            "HHB-260418-0731",
            "HHB-260418-0730",
            "HHE-260418-0093",
            "HHB-260419-1188",
            "HHB-260430-0042",
        ]);
        expect(wrapper.get("[data-test=bookings-count]").text()).toBe("5 OF 2,418 · NEWEST FIRST");
    });

    it("has the shorter search text, the toggle, Export CSV, the chips, the note and the link", async () => {
        const { wrapper } = await open("/admin/bookings", { narrow: true });
        expect(wrapper.find("#bookings-search").attributes("placeholder")).toBe(
            "Booking no., email or name",
        );
        expect(wrapper.findAll("[data-test=segment-toggle] button")).toHaveLength(2);
        expect(wrapper.find("[data-test=export-csv]").exists()).toBe(true);
        // The chips keep the same order in the page; CSS puts the date first on a phone.
        expect(chips(wrapper)).toHaveLength(3);
        expect(chips(wrapper)[1].classes()).toContain("chip-date");
        expect(wrapper.get("[data-test=needs-reply]").exists()).toBe(true);
        expect(wrapper.get("[data-test=demo-no-results]").exists()).toBe(true);
        expect(wrapper.find("select").exists()).toBe(false);
    });
});

describe("Admin booking details on a wide screen", () => {
    it("opens a drawer over the list and closes it with Esc, keeping the search", async () => {
        const { wrapper, router } = await open("/admin/bookings?status=confirmed");
        const link = rowFor(wrapper, "HHB-260418-0730").find("a");
        expect(link.attributes("href")).toBe("/admin/bookings/HHB-260418-0730?status=confirmed");

        await link.trigger("click");
        await settle();
        expect(router.currentRoute.value.name).toBe("AdminBookingDetail");

        const dialog = wrapper.find("[role=dialog]");
        expect(dialog.attributes("aria-modal")).toBe("true");
        expect(dialog.text()).toContain("HHB-260418-0730");
        expect(dialog.find("[data-test=details-buyer]").text()).toBe("Andrea Santos");
        expect(dialog.find("[data-test=details-email]").text()).toBe("andrea.s@example.com");
        expect(dialog.find("[data-test=details-event]").text()).toBe("SB19 · Wakas at Simula");
        expect(dialog.find("[data-test=details-tickets]").text()).toBe("2 × VIP");
        expect(dialog.find("[data-test=details-paid]").text()).toBe(
            "₱25,000 · GCash · ref 7730 0418",
        );
        expect(dialog.text()).toContain("History");
        expect(dialog.text()).toContain("Confirmed");
        // The list is still there behind it.
        expect(rows(wrapper)).toHaveLength(3);
        expect(document.body.style.overflow).toBe("hidden");

        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        await settle();
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(router.currentRoute.value.name).toBe("AdminBookings");
        expect(currentQuery(router)).toEqual({ status: "confirmed" });
        expect(document.body.style.overflow).toBe("");
        expect(rows(wrapper)).toHaveLength(3);
    });

    it("opens from a direct link, focuses Close, and closes from the scrim", async () => {
        const { wrapper, router } = await open("/admin/bookings/HHB-260418-0731");
        expect(wrapper.find("[role=dialog]").text()).toContain("Kenneth Masing");
        expect(document.activeElement.textContent).toContain("Close");

        await wrapper.find("[data-test=drawer-scrim]").trigger("click");
        await settle();
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(router.currentRoute.value.fullPath).toBe("/admin/bookings");
    });

    it("closes with the Close button and puts focus back on the row", async () => {
        const { wrapper } = await open();
        await rowFor(wrapper, "HHB-260418-0730").find("a").trigger("click");
        await settle();

        const close = wrapper.find("[role=dialog] button");
        await close.trigger("click");
        await settle();
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(document.activeElement.dataset.ref).toBe("HHB-260418-0730");
    });

    it("says the booking was not found for an unknown reference", async () => {
        const { wrapper } = await open("/admin/bookings/HHB-000000-0000");
        const dialog = wrapper.find("[role=dialog]");
        expect(dialog.text()).toContain("Booking not found");
        expect(rows(wrapper)).toHaveLength(7);
    });
});

describe("Admin booking details on a narrow screen", () => {
    it("shows the details full screen with a link back to the list", async () => {
        const { wrapper, router } = await open("/admin/bookings?status=confirmed", {
            narrow: true,
        });
        await rowFor(wrapper, "HHB-260418-0730").find("a").trigger("click");
        await settle();

        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(rows(wrapper)).toHaveLength(0);
        const screen = wrapper.find("[data-test=booking-screen]");
        expect(screen.find("h1").text()).toBe("HHB-260418-0730");
        expect(screen.find("[data-test=details-buyer]").text()).toBe("Andrea Santos");

        const back = screen.findAll("a").find((a) => a.text() === "← Bookings");
        expect(back.attributes("href")).toBe("/admin/bookings?status=confirmed");
        await back.trigger("click");
        await settle();
        expect(router.currentRoute.value.name).toBe("AdminBookings");
        expect(rows(wrapper).length).toBeGreaterThan(0);
    });

    it("says the booking was not found for an unknown reference", async () => {
        const { wrapper } = await open("/admin/bookings/HHB-000000-0000", { narrow: true });
        expect(wrapper.find("[data-test=booking-screen]").text()).toContain("Booking not found");
    });
});

describe("Admin bookings: Export CSV (EBS-21)", () => {
    const exportButton = (wrapper) => wrapper.get("[data-test=export-csv]");

    it("exports every match of the current search and filters, with no page", async () => {
        const exportSpy = vi.spyOn(service, "exportAdminBookings");
        const { wrapper } = await open("/admin/bookings?status=confirmed&page=2");
        await wrapper.find("#bookings-search").setValue("example.com");
        // Not waited for: the box text counts even before the address follows.
        await exportButton(wrapper).trigger("click");
        await settle();

        expect(exportSpy).toHaveBeenCalledTimes(1);
        // The date is always spelled out, and there is no page.
        expect(exportSpy).toHaveBeenCalledWith({
            q: "example.com",
            status: "confirmed",
            date: "7d",
        });
        expect(download.downloadText).toHaveBeenCalledTimes(1);
        const [filename, csv] = download.downloadText.mock.calls[0];
        expect(filename).toMatch(/^hollow-hall-bookings-\d{4}-\d{2}-\d{2}\.csv$/);
        expect(csv.split("\r\n")[0]).toContain("Booking,Buyer name");
        expect(csv).toContain(",Confirmed,");
        expect(csv).not.toContain(",Failed,");
        expect(toasts.success).toHaveBeenCalledWith("CSV downloaded");
    });

    it("is busy while it works", async () => {
        let finish;
        vi.spyOn(service, "exportAdminBookings").mockReturnValue(
            new Promise((resolve) => {
                finish = resolve;
            }),
        );
        const { wrapper } = await open();
        await exportButton(wrapper).trigger("click");
        expect(exportButton(wrapper).text()).toBe("Exporting…");
        expect(exportButton(wrapper).attributes("disabled")).toBeDefined();
        expect(exportButton(wrapper).attributes("aria-busy")).toBe("true");

        finish("Booking\r\n");
        await settle();
        expect(exportButton(wrapper).text()).toBe("Export CSV");
        expect(exportButton(wrapper).attributes("disabled")).toBeUndefined();
    });

    it("shows an error and downloads nothing when the export fails", async () => {
        vi.spyOn(service, "exportAdminBookings").mockRejectedValue(new Error("down"));
        const { wrapper } = await open();
        await exportButton(wrapper).trigger("click");
        await settle();
        expect(toasts.error).toHaveBeenCalledWith("We could not export the bookings. Try again.");
        expect(download.downloadText).not.toHaveBeenCalled();
        expect(exportButton(wrapper).attributes("disabled")).toBeUndefined();
    });

    it("is off when nothing matches", async () => {
        const { wrapper } = await open("/admin/bookings?q=nobody%40nowhere");
        expect(rows(wrapper)).toHaveLength(0);
        expect(exportButton(wrapper).attributes("disabled")).toBeDefined();
    });
});
