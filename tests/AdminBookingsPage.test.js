import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import AdminBookingsPage from "../src/pages/AdminBookingsPage.vue";
import * as service from "../src/services/adminBookings.js";
import { createTestApp, resetEnvironment } from "./helpers.js";

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("../src/notify.js", () => ({ notify: () => toasts }));
const download = vi.hoisted(() => ({ downloadText: vi.fn() }));
vi.mock("../src/utils/download.js", () => download);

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
    const wrapper = mount(AdminBookingsPage, {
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

describe("Admin bookings list", () => {
    it("shows reference, buyer, event, time, tickets, total and status for each booking", async () => {
        const { wrapper } = await open();
        const headers = wrapper.find(".bookings-columns").text();
        for (const name of ["Booking", "Buyer", "Event", "Booked", "Tickets", "Total", "Status"]) {
            expect(headers).toContain(name);
        }

        expect(rows(wrapper)).toHaveLength(12);
        const row = rowFor(wrapper, "HB-261202-1204");
        expect(row.find("[data-test=row-name]").text()).toBe("Andrea Santos");
        expect(row.find("[data-test=row-email]").text()).toBe("andrea.s@example.com");
        expect(row.find("[data-test=row-event]").text()).toBe("WAKAS AT SIMULA");
        expect(row.find("[data-test=row-tickets]").text()).toBe("2 × VIP");
        expect(row.find("[data-test=row-total]").text()).toBe("₱25,000");
        expect(row.find("[data-test=row-booked]").text()).toMatch(
            /^[A-Z]{3}, [A-Z]{3} \d{1,2} · \d{2}:\d{2} PHT$/,
        );
        expect(row.find("[data-test=row-status]").text()).toBe("Confirmed");
        expect(wrapper.find("[data-test=bookings-count]").text()).toBe(
            "32 bookings · newest first",
        );
    });

    it("shows pagination and moves to page 2", async () => {
        const { wrapper, router } = await open("/admin/bookings?page=2");
        expect(rows(wrapper)).toHaveLength(12);
        expect(refs(wrapper)).not.toContain("HB-261202-1204");
        expect(router.currentRoute.value.query.page).toBe("2");
        expect(wrapper.find("nav[aria-label=Pagination]").exists()).toBe(true);
    });

    it("searches by name after the typing pause and keeps it in the address", async () => {
        const { wrapper, router } = await open();
        await wrapper.find("#bookings-search").setValue("Miguel");
        // Nothing yet: the address waits until typing stops.
        expect(currentQuery(router).q).toBeUndefined();
        await settle(400);

        expect(currentQuery(router).q).toBe("Miguel");
        expect(refs(wrapper)).toEqual(["HB-261202-1189"]);
        expect(wrapper.find("[data-test=bookings-count]").text()).toBe("1 booking · newest first");
    });

    it("searches by reference and by email", async () => {
        const { wrapper } = await open();
        await wrapper.find("#bookings-search").setValue("hb-260418-0731");
        await settle(400);
        expect(refs(wrapper)).toEqual(["HB-260418-0731"]);

        await wrapper.find("#bookings-search").setValue("tina.garcia@example.com");
        await settle(400);
        expect(refs(wrapper)).toEqual(["HB-261124-0902"]);
    });

    it("filters by status, event and date, and goes back to page 1", async () => {
        const { wrapper, router } = await open("/admin/bookings?page=2");

        await wrapper.find("#bookings-status").setValue("failed");
        await settle();
        expect(currentQuery(router)).toEqual({ status: "failed" });
        expect(rows(wrapper).length).toBeGreaterThan(0);
        for (const row of rows(wrapper)) {
            expect(row.find("[data-test=row-status]").text()).toBe("Failed");
        }

        await wrapper.find("#bookings-event").setValue("1");
        await settle();
        expect(currentQuery(router)).toEqual({ status: "failed", event: "1" });

        await wrapper.find("#bookings-event").setValue("");
        await settle();
        await wrapper.find("#bookings-status").setValue("");
        await settle();
        await wrapper.find("#bookings-date").setValue("7d");
        await settle();
        expect(currentQuery(router)).toEqual({ date: "7d" });
        expect(rows(wrapper).length).toBeGreaterThan(0);
        // Some of the 32 bookings are older than a week.
        const total = Number(wrapper.find("[data-test=bookings-count]").text().split(" ")[0]);
        expect(total).toBeGreaterThan(0);
        expect(total).toBeLessThan(32);
    });

    it("offers every event that has bookings in the Event filter", async () => {
        const { wrapper } = await open();
        const options = wrapper.findAll("#bookings-event option").map((o) => o.text());
        expect(options[0]).toBe("All events");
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
        expect(currentQuery(router)).toEqual({});
        expect(wrapper.find("#bookings-search").element.value).toBe("");
        expect(rows(wrapper)).toHaveLength(12);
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

    it("has a Bookings link in the organiser navigation", async () => {
        const { wrapper } = await open();
        const link = wrapper.findAll("nav a").find((a) => a.text() === "Bookings");
        expect(link.attributes("href")).toBe("/admin/bookings");
    });
});

describe("Admin booking details on a wide screen", () => {
    it("opens a drawer over the list and closes it with Esc, keeping the search", async () => {
        const { wrapper, router } = await open("/admin/bookings?status=confirmed");
        const link = rowFor(wrapper, "HB-261202-1204").find("a");
        expect(link.attributes("href")).toBe("/admin/bookings/HB-261202-1204?status=confirmed");

        await link.trigger("click");
        await settle();
        expect(router.currentRoute.value.name).toBe("AdminBookingDetail");

        const dialog = wrapper.find("[role=dialog]");
        expect(dialog.attributes("aria-modal")).toBe("true");
        expect(dialog.text()).toContain("HB-261202-1204");
        expect(dialog.find("[data-test=details-buyer]").text()).toBe("Andrea Santos");
        expect(dialog.find("[data-test=details-email]").text()).toBe("andrea.s@example.com");
        expect(dialog.find("[data-test=details-event]").text()).toBe("WAKAS AT SIMULA");
        expect(dialog.find("[data-test=details-tickets]").text()).toBe("2 × VIP standing");
        expect(dialog.find("[data-test=details-paid]").text()).toBe(
            "₱25,000 · GCash · ref 1204 1202",
        );
        expect(dialog.text()).toContain("History");
        expect(dialog.text()).toContain("Confirmed");
        // The list is still there behind it.
        expect(rows(wrapper)).toHaveLength(12);
        expect(document.body.style.overflow).toBe("hidden");

        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        await settle();
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(router.currentRoute.value.name).toBe("AdminBookings");
        expect(currentQuery(router)).toEqual({ status: "confirmed" });
        expect(document.body.style.overflow).toBe("");
        expect(rows(wrapper)).toHaveLength(12);
    });

    it("opens from a direct link, focuses Close, and closes from the scrim", async () => {
        const { wrapper, router } = await open("/admin/bookings/HB-260418-0731");
        expect(wrapper.find("[role=dialog]").text()).toContain("Kenneth Masing");
        expect(document.activeElement.textContent).toContain("Close");

        await wrapper.find("[data-test=drawer-scrim]").trigger("click");
        await settle();
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(router.currentRoute.value.fullPath).toBe("/admin/bookings");
    });

    it("closes with the Close button and puts focus back on the row", async () => {
        const { wrapper } = await open();
        await rowFor(wrapper, "HB-261202-1204").find("a").trigger("click");
        await settle();

        const close = wrapper.find("[role=dialog] button");
        await close.trigger("click");
        await settle();
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(document.activeElement.dataset.ref).toBe("HB-261202-1204");
    });

    it("says the booking was not found for an unknown reference", async () => {
        const { wrapper } = await open("/admin/bookings/HB-000000-0000");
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
        await rowFor(wrapper, "HB-261202-1204").find("a").trigger("click");
        await settle();

        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(rows(wrapper)).toHaveLength(0);
        const screen = wrapper.find("[data-test=booking-screen]");
        expect(screen.find("h1").text()).toBe("HB-261202-1204");
        expect(screen.find("[data-test=details-buyer]").text()).toBe("Andrea Santos");

        const back = screen.findAll("a").find((a) => a.text() === "← Bookings");
        expect(back.attributes("href")).toBe("/admin/bookings?status=confirmed");
        await back.trigger("click");
        await settle();
        expect(router.currentRoute.value.name).toBe("AdminBookings");
        expect(rows(wrapper).length).toBeGreaterThan(0);
    });

    it("says the booking was not found for an unknown reference", async () => {
        const { wrapper } = await open("/admin/bookings/HB-000000-0000", { narrow: true });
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
        expect(exportSpy).toHaveBeenCalledWith({ q: "example.com", status: "confirmed" });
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
