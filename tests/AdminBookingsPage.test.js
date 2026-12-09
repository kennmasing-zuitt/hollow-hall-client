import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { createBooking } from "../src/mocks/bookings.js";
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

const ANDREA = "HHB-261202-1204"; // 2 VIP, confirmed, the last 7 days
const KENNETH = "HHB-260418-0731"; // 1 GA, confirmed

describe("Admin bookings list", () => {
    it("shows the first 12 of the last 7 days, newest first, with every column", async () => {
        const { wrapper, router } = await open();
        const headers = wrapper.find(".bookings-columns").text();
        for (const name of ["Booking", "Buyer", "Event", "Booked", "Tickets", "Total", "Status"]) {
            expect(headers).toContain(name);
        }

        expect(rows(wrapper)).toHaveLength(12);
        // The default is the last 7 days, so the address stays clean.
        expect(currentQuery(router)).toEqual({});

        const row = rowFor(wrapper, ANDREA);
        expect(row.find("[data-test=row-name]").text()).toBe("Andrea Santos");
        expect(row.find("[data-test=row-email]").text()).toBe("andrea.s@example.com");
        expect(row.find("[data-test=row-event]").text()).toBe("WAKAS AT SIMULA");
        expect(row.find("[data-test=row-tickets]").text()).toBe("2× VIP");
        expect(row.find("[data-test=row-total]").text()).toMatch(/^₱[\d,]+$/);
        expect(row.find("[data-test=row-booked]").text()).toBe("DEC 2 · 14:02");
        expect(row.find("[data-test=row-status]").text()).toBe("Confirmed");
    });

    it("shows the toolbar: no search box, Buyers on, Attendees off, outlined Export CSV", async () => {
        const { wrapper } = await open();
        expect(wrapper.find("#bookings-search").exists()).toBe(false);
        expect(wrapper.find("input[type=search]").exists()).toBe(false);
        expect(wrapper.find(".bi-search").exists()).toBe(false);
        const [buyers, attendees] = wrapper.findAll("[data-test=segment-toggle] button");
        expect(buyers.text()).toBe("Buyers");
        expect(buyers.classes()).toContain("is-active");
        expect(attendees.text()).toBe("Attendees");
        expect(attendees.attributes("disabled")).toBeDefined();

        const exportButton = wrapper.get("[data-test=export-csv]");
        expect(exportButton.classes()).toContain("btn-outline");
        expect(exportButton.classes()).not.toContain("btn-primary");
        // The organiser Create event button is outlined here too (red only on Events).
        const create = wrapper.get("[data-test=admin-create]");
        expect(create.classes()).toContain("btn-outline");
        expect(create.classes()).not.toContain("btn-primary");
    });

    it("keeps Attendees off: pressing it changes nothing", async () => {
        const { wrapper } = await open();
        const [buyers, attendees] = wrapper.findAll("[data-test=segment-toggle] button");
        await attendees.trigger("click");
        expect(attendees.attributes("aria-pressed")).toBe("false");
        expect(buyers.attributes("aria-pressed")).toBe("true");
        expect(wrapper.find("[role=status]").exists()).toBe(false);
        expect(rows(wrapper)).toHaveLength(12);
    });

    it("has three chips and no select, and the matching count shares their row", async () => {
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

        // 20 bookings match the last 7 days, out of 31 ever made: not "rows shown".
        const count = wrapper.get("[data-test=bookings-count]");
        expect(count.text()).toBe("20 OF 31 · NEWEST FIRST");
        // Chips and count sit in one row.
        expect(count.element.closest(".filters-chips")).toBe(
            event.element.closest(".filters-chips"),
        );
    });

    it("has pagination, and no needs-a-reply note, demo link or search", async () => {
        const { wrapper } = await open();
        const nav = wrapper.get("nav[aria-label=Pagination]");
        expect(nav.find(".is-current").text()).toBe("1");
        expect(nav.get("a[aria-label='Page 2']").attributes("href")).toBe("/admin/bookings?page=2");
        expect(wrapper.find("[data-test=needs-reply]").exists()).toBe(false);
        expect(wrapper.find("[data-test=demo-no-results]").exists()).toBe(false);
        expect(wrapper.text()).not.toContain("NEEDS A REPLY");
        expect(wrapper.text()).not.toContain("Demo");
    });

    it("goes to page 2 with the filters kept, and back", async () => {
        const { wrapper, router } = await open("/admin/bookings?status=confirmed&date=all");
        const first = refs(wrapper);
        expect(first).toHaveLength(12);
        await wrapper.get("nav[aria-label=Pagination] a[aria-label='Page 2']").trigger("click");
        await settle();
        expect(currentQuery(router)).toEqual({ status: "confirmed", date: "all", page: "2" });
        const second = refs(wrapper);
        expect(second.length).toBeGreaterThan(0);
        expect(second.some((ref) => first.includes(ref))).toBe(false);
        expect(wrapper.get("nav[aria-label=Pagination] .is-current").text()).toBe("2");
        // The count does not depend on the page.
        expect(wrapper.get("[data-test=bookings-count]").text()).toMatch(/^\d+ OF 31 /);
    });

    it("asks the API for the page in the address", async () => {
        const spy = vi.spyOn(service, "listAdminBookings");
        const { wrapper } = await open("/admin/bookings?page=2");
        expect(spy).toHaveBeenCalledWith({ date: "7d", page: "2" });
        // 20 bookings in the last 7 days: page 2 has the other 8.
        expect(rows(wrapper)).toHaveLength(8);
    });

    it("shows the last page for a page past the end", async () => {
        const { wrapper } = await open("/admin/bookings?page=99");
        const current = wrapper.get("nav[aria-label=Pagination] .is-current");
        expect(current.text()).toBe("2");
        expect(rows(wrapper)).toHaveLength(8);
    });

    it("shows one status look per row and links every row to its booking", async () => {
        const { wrapper } = await open("/admin/bookings?date=all");
        const statusOf = (ref) => rowFor(wrapper, ref).get("[data-test=row-status]");
        expect(statusOf(ANDREA).classes()).toContain("is-confirmed");
        for (const row of rows(wrapper)) {
            const status = row.get("[data-test=row-status]").text().toLowerCase();
            expect(row.get("[data-test=row-status]").classes()).toContain(`is-${status}`);
            expect(row.get("a").attributes("href")).toMatch(/^\/admin\/bookings\/HHB-/);
            expect(row.get("[data-test=row-ref]").text()).toMatch(/^HHB-\d{6}-\d{4,}$/);
            expect(row.get("[data-test=row-total]").text()).not.toBe("On request");
        }
        expect(rowFor(wrapper, "HHE-")).toBeUndefined();
    });

    it("filters by status, event and date through the chips", async () => {
        const { wrapper, router } = await open();

        await choose(wrapper, 2, "Cancelled");
        expect(currentQuery(router)).toEqual({ status: "cancelled" });
        expect(rows(wrapper).length).toBeGreaterThan(0);
        for (const row of rows(wrapper)) {
            expect(row.get("[data-test=row-status]").text()).toBe("Cancelled");
        }
        expect(chips(wrapper)[2].find("button").classes()).toContain("is-active");
        expect(chipLabels(wrapper)[2]).toContain("Status: Cancelled");

        await choose(wrapper, 2, "All");
        await choose(wrapper, 0, "BINI");
        expect(currentQuery(router)).toEqual({ event: "2" });
        expect(rows(wrapper).length).toBeGreaterThan(0);
        for (const row of rows(wrapper)) {
            expect(row.get("[data-test=row-event]").text()).toBe("BINI");
        }
        expect(chips(wrapper)[0].find("button").classes()).toContain("is-active");

        await choose(wrapper, 0, "All events");
        await choose(wrapper, 1, "Any time");
        expect(currentQuery(router)).toEqual({ date: "all" });
        expect(rows(wrapper)).toHaveLength(12);
        expect(chips(wrapper)[1].find("button").classes()).not.toContain("is-active");
        expect(wrapper.find("[data-test=bookings-count]").text()).toBe("31 OF 31 · NEWEST FIRST");

        await choose(wrapper, 1, "Last 7 days");
        expect(currentQuery(router)).toEqual({});
        expect(wrapper.find("[data-test=bookings-count]").text()).toBe("20 OF 31 · NEWEST FIRST");
    });

    it("goes back to page 1 when a filter changes", async () => {
        const { wrapper, router } = await open("/admin/bookings?page=2");
        await choose(wrapper, 2, "Confirmed");
        expect(currentQuery(router)).toEqual({ status: "confirmed" });
    });

    it("offers the four server statuses in the Status menu", async () => {
        const { wrapper } = await open();
        await chips(wrapper)[2].find("button").trigger("click");
        expect(
            chips(wrapper)[2]
                .findAll("[role=option]")
                .map((o) => o.text()),
        ).toEqual(["All", "Confirmed", "Pending", "Failed", "Cancelled"]);
    });

    it("offers every event that has bookings in the Event chip", async () => {
        const { wrapper } = await open();
        await chips(wrapper)[0].find("button").trigger("click");
        const options = chips(wrapper)[0]
            .findAll("[role=option]")
            .map((o) => o.text());
        expect(options[0]).toBe("All events");
        expect(options).toContain("WAKAS AT SIMULA");
        expect(options).toContain("Midnight Static");
        expect(options).not.toContain("SB19 · Wakas at Simula");
    });

    it("says nothing matched and clears the filters", async () => {
        const { wrapper, router } = await open("/admin/bookings?status=confirmed&event=nobody");
        expect(rows(wrapper)).toHaveLength(0);
        expect(wrapper.text()).toContain("No bookings found");
        expect(wrapper.text()).toContain("No booking matches these filters.");
        expect(wrapper.get("[data-test=bookings-count]").text()).toBe("0 OF 31 · NEWEST FIRST");
        expect(wrapper.find("nav[aria-label=Pagination]").exists()).toBe(false);
        const clear = wrapper.findAll("button").find((b) => b.text() === "Clear filters");
        expect(clear.classes()).toContain("btn-primary");

        await clear.trigger("click");
        await settle();
        expect(currentQuery(router)).toEqual({ date: "all" });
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
        });
        const { wrapper } = await open();
        expect(wrapper.text()).toContain("No bookings yet");
        expect(wrapper.text()).not.toContain("No bookings found");
    });

    it("Clear filters shows bookings again when the default week is empty", async () => {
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

        const clear = wrapper.findAll("button").find((b) => b.text() === "Clear filters");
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
        expect(rows(wrapper)).toHaveLength(12);
    });

    it("shows the server's sentence for a 422 and offers no retry", async () => {
        vi.spyOn(service, "listAdminBookings").mockRejectedValue({
            response: {
                status: 422,
                data: {
                    message: "Check the highlighted fields.",
                    errors: { event: "Choose a valid event." },
                },
            },
        });
        const { wrapper } = await open("/admin/bookings?event=zzz");
        expect(wrapper.text()).toContain("We could not load the bookings");
        expect(wrapper.text()).toContain("Choose a valid event.");
        expect(wrapper.findAll("button").some((b) => b.text() === "Try again")).toBe(false);
    });

    it("has a Bookings link in the organiser navigation", async () => {
        const { wrapper } = await open();
        const link = wrapper.findAll("nav a").find((a) => a.text() === "Bookings");
        expect(link.attributes("href")).toBe("/admin/bookings");
    });
});

describe("Admin bookings list on a phone (Figma 103-3873)", () => {
    it("shows all 12 rows of the page, not a slice of 5, and counts the matches", async () => {
        const { wrapper } = await open("/admin/bookings", { narrow: true });
        expect(rows(wrapper)).toHaveLength(12);
        expect(wrapper.get("[data-test=bookings-count]").text()).toBe("20 OF 31 · NEWEST FIRST");
        expect(wrapper.find("nav[aria-label=Pagination]").exists()).toBe(true);
    });

    it("has the toggle, Export CSV and the chips, and no search", async () => {
        const { wrapper } = await open("/admin/bookings", { narrow: true });
        expect(wrapper.find("#bookings-search").exists()).toBe(false);
        expect(wrapper.findAll("[data-test=segment-toggle] button")).toHaveLength(2);
        expect(wrapper.find("[data-test=export-csv]").exists()).toBe(true);
        // The chips keep the same order in the page; CSS puts the date first on a phone.
        expect(chips(wrapper)).toHaveLength(3);
        expect(chips(wrapper)[1].classes()).toContain("chip-date");
        expect(wrapper.find("[data-test=needs-reply]").exists()).toBe(false);
        expect(wrapper.find("[data-test=demo-no-results]").exists()).toBe(false);
        expect(wrapper.find("select").exists()).toBe(false);
    });
});

describe("Admin booking details on a wide screen", () => {
    it("opens a drawer over the list and closes it with Esc, keeping the filters", async () => {
        const { wrapper, router } = await open("/admin/bookings?status=confirmed");
        const shown = rows(wrapper).length;
        const link = rowFor(wrapper, ANDREA).find("a");
        expect(link.attributes("href")).toBe(`/admin/bookings/${ANDREA}?status=confirmed`);

        await link.trigger("click");
        await settle();
        expect(router.currentRoute.value.name).toBe("AdminBookingDetail");

        const dialog = wrapper.find("[role=dialog]");
        expect(dialog.attributes("aria-modal")).toBe("true");
        expect(dialog.text()).toContain(ANDREA);
        expect(dialog.find("[data-test=details-buyer]").text()).toBe("Andrea Santos");
        expect(dialog.find("[data-test=details-email]").text()).toBe("andrea.s@example.com");
        expect(dialog.find("[data-test=details-event]").text()).toBe("WAKAS AT SIMULA");
        // One line per tier: quantity × name · price each · line total.
        const lines = dialog.findAll("[data-test=details-ticket-line]").map((l) => l.text());
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatch(/^2 × VIP.* · ₱[\d,]+ each · ₱[\d,]+$/);
        expect(dialog.find("[data-test=details-paid]").text()).toMatch(
            /^₱[\d,]+ · GCash · ref 1204 1202$/,
        );
        expect(dialog.text()).toContain("History");
        expect(dialog.text()).toContain("Confirmed");
        // The list is still there behind it.
        expect(rows(wrapper)).toHaveLength(shown);
        expect(document.body.style.overflow).toBe("hidden");

        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        await settle();
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(router.currentRoute.value.name).toBe("AdminBookings");
        expect(currentQuery(router)).toEqual({ status: "confirmed" });
        expect(document.body.style.overflow).toBe("");
        expect(rows(wrapper)).toHaveLength(shown);
    });

    it("lists one line per tier for a booking with two tiers", async () => {
        const booking = createBooking({
            hold: {
                event: { id: "1" },
                tier: { id: "ga" },
                qty: 3,
                total: 17500,
                items: [
                    { tierId: "ga", qty: 2 },
                    { tierId: "vip", qty: 1 },
                ],
            },
            userId: mockUsers[0].id,
            status: "confirmed",
        });
        const { wrapper } = await open();
        // The row in the list says "2× GA, 1× VIP".
        expect(rowFor(wrapper, booking.ref).get("[data-test=row-tickets]").text()).toBe(
            "2× GA, 1× VIP",
        );
        await rowFor(wrapper, booking.ref).find("a").trigger("click");
        await settle();
        const lines = wrapper
            .find("[role=dialog]")
            .findAll("[data-test=details-ticket-line]")
            .map((l) => l.text());
        expect(lines).toHaveLength(2);
        expect(lines[0]).toMatch(/^2 × General admission · ₱[\d,]+ each · ₱[\d,]+$/);
        expect(lines[1]).toMatch(/^1 × .*VIP.* · ₱[\d,]+ each · ₱[\d,]+$/);
        expect(booking.ref).toMatch(/^HHB-\d{6}-\d{4,}$/);
    });

    it("opens from a direct link, focuses Close, and closes from the scrim", async () => {
        const { wrapper, router } = await open(`/admin/bookings/${KENNETH}`);
        expect(wrapper.find("[role=dialog]").text()).toContain("Kenneth Masing");
        expect(document.activeElement.textContent).toContain("Close");

        await wrapper.find("[data-test=drawer-scrim]").trigger("click");
        await settle();
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(router.currentRoute.value.fullPath).toBe("/admin/bookings");
    });

    it("closes with the Close button and puts focus back on the row", async () => {
        const { wrapper } = await open();
        await rowFor(wrapper, ANDREA).find("a").trigger("click");
        await settle();

        const close = wrapper.find("[role=dialog] button");
        await close.trigger("click");
        await settle();
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(document.activeElement.dataset.ref).toBe(ANDREA);
    });

    it("says the booking was not found for an unknown reference", async () => {
        const { wrapper } = await open("/admin/bookings/HHB-000000-0000");
        const dialog = wrapper.find("[role=dialog]");
        expect(dialog.text()).toContain("Booking not found");
        expect(rows(wrapper)).toHaveLength(12);
    });
});

describe("Admin booking details on a narrow screen", () => {
    it("shows the details full screen with a link back to the list", async () => {
        const { wrapper, router } = await open("/admin/bookings?status=confirmed", {
            narrow: true,
        });
        await rowFor(wrapper, ANDREA).find("a").trigger("click");
        await settle();

        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(rows(wrapper)).toHaveLength(0);
        const screen = wrapper.find("[data-test=booking-screen]");
        expect(screen.find("h1").text()).toBe(ANDREA);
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

describe("Admin bookings: Export CSV", () => {
    const exportButton = (wrapper) => wrapper.get("[data-test=export-csv]");

    it("exports every match of the active filters (event, status, date), with no page", async () => {
        const exportSpy = vi.spyOn(service, "exportAdminBookings");
        const { wrapper } = await open("/admin/bookings?status=confirmed&page=2");
        await exportButton(wrapper).trigger("click");
        await settle();

        expect(exportSpy).toHaveBeenCalledTimes(1);
        // The date is always spelled out, and there is no page and no search.
        expect(exportSpy).toHaveBeenCalledWith({ status: "confirmed", date: "7d" });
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

    it("shows the server's sentence when it refuses the export (422)", async () => {
        const message = "Too many bookings to export. Narrow the filters.";
        vi.spyOn(service, "exportAdminBookings").mockRejectedValue({
            response: { status: 422, data: { message, errors: { _: message } } },
        });
        const { wrapper } = await open();
        await exportButton(wrapper).trigger("click");
        await settle();
        expect(toasts.error).toHaveBeenCalledWith(message);
        expect(download.downloadText).not.toHaveBeenCalled();
    });

    it("is off when nothing matches", async () => {
        const { wrapper } = await open("/admin/bookings?event=nobody");
        expect(rows(wrapper)).toHaveLength(0);
        expect(exportButton(wrapper).attributes("disabled")).toBeDefined();
    });
});
