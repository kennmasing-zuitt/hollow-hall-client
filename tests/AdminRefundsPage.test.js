import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { failNextRefund } from "../src/mocks/bookings.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import AdminRefundsPage from "../src/pages/admin/AdminRefundsPage.vue";
import * as service from "../src/mods/admin-refunds/admin-refunds.api.js";
import { formatDateTime } from "../src/lib/format.js";
import { createTestApp, mountInAdminLayout, resetEnvironment } from "./helpers.js";

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("../src/lib/notify.js", () => ({ notify: () => toasts }));

const signInAdmin = () =>
    api.post("/auth/sign-in", { email: mockUsers[1].email, password: MOCK_PASSWORD });

// Lets the mock server and the page catch up. Works with real and fake timers.
async function settle(ms = 10) {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(ms);
    else await new Promise((resolve) => setTimeout(resolve, ms));
    await flushPromises();
}

const mounted = [];
async function open(path = "/admin/refunds") {
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(path);
    await router.isReady();
    const wrapper = mountInAdminLayout(AdminRefundsPage, {
        global: { plugins: [pinia, router] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    await settle();
    return { wrapper, router };
}

const rows = (wrapper) => wrapper.findAll("[data-test=admin-refund-row]");
const rowFor = (wrapper, ref) => rows(wrapper).find((row) => row.text().includes(ref));
const chip = (wrapper, label) =>
    wrapper.findAll(".status-chip").find((button) => button.text().startsWith(label));
const statusOf = (wrapper, ref) => rowFor(wrapper, ref).find("[data-test=row-status]").text();
const retryButton = (wrapper, ref) => rowFor(wrapper, ref).find("[data-test=retry-refund]");

const FAILED = "HHB-260418-0611"; // buyer_cancel, failed
const EVENT_FAILED = "HHB-261123-0921"; // event_cancelled, failed
const LATE_FAILED = "HHB-261114-0779"; // late_payment, failed
const LATE_PENDING = "HHB-261120-0868";
const REFUNDED = "HHB-260418-0520";

beforeEach(async () => {
    resetEnvironment();
    toasts.success.mockClear();
    await signInAdmin();
});
afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount());
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("Admin refunds list", () => {
    it("shows the title, the count and the column headers", async () => {
        const { wrapper } = await open();
        expect(wrapper.find("h1").text()).toBe("Refunds");
        expect(wrapper.text()).toContain("Organiser / Refunds");
        expect(wrapper.find("[data-test=refunds-count]").text()).toBe("9 refunds · newest first");
        const headers = wrapper.find(".refunds-columns").text();
        for (const name of ["Booking", "Buyer", "Amount", "Reason", "Status", "Date"]) {
            expect(headers).toContain(name);
        }
        expect(rows(wrapper)).toHaveLength(9);
    });

    it("shows reference, amount, reason, status and date for each refund", async () => {
        const { wrapper } = await open();
        const { data } = await api.get("/admin/refunds");
        const labels = {
            buyer_cancel: "Buyer cancel",
            event_cancelled: "Event cancelled",
            late_payment: "Late payment",
        };
        const statusLabels = {
            pending: "Refund pending",
            refunded: "Refunded",
            failed: "Refund failed",
        };
        const reasons = new Set();
        for (const item of data.items) {
            const row = rowFor(wrapper, item.ref);
            expect(row.find("[data-test=row-ref]").text()).toBe(item.ref);
            expect(row.find("[data-test=row-ref]").attributes("href")).toBe(
                `/admin/bookings/${item.ref}`,
            );
            expect(row.find("[data-test=row-name]").text()).toBe(item.name);
            expect(row.find("[data-test=row-amount]").text()).toContain("₱");
            expect(row.find("[data-test=row-amount]").text().replace(/\D/g, "")).toBe(
                String(item.amount).replace(/\D/g, ""),
            );
            expect(row.find("[data-test=row-reason]").text()).toBe(labels[item.reason]);
            expect(row.find("[data-test=row-status]").text()).toBe(statusLabels[item.status]);
            const date = row.find("[data-test=row-date]").text();
            expect(date).toBe(formatDateTime(item.updatedAt));
            expect(date).toContain("PHT");
            reasons.add(item.reason);
        }
        expect([...reasons].sort()).toEqual(["buyer_cancel", "event_cancelled", "late_payment"]);
    });

    it("filters by status and keeps the filter in the address", async () => {
        const { wrapper, router } = await open();
        expect(chip(wrapper, "All").text()).toBe("All · 9");
        expect(chip(wrapper, "Failed").text()).toBe("Failed · 3");

        await chip(wrapper, "Failed").trigger("click");
        await settle();
        expect(router.currentRoute.value.query).toEqual({ status: "failed" });
        expect(rows(wrapper)).toHaveLength(3);
        for (const row of rows(wrapper)) {
            expect(row.find("[data-test=row-status]").text()).toBe("Refund failed");
        }
        expect(chip(wrapper, "Failed").attributes("aria-pressed")).toBe("true");

        await chip(wrapper, "All").trigger("click");
        await settle();
        expect(router.currentRoute.value.query).toEqual({});
        expect(rows(wrapper)).toHaveLength(9);
    });

    it("opens straight onto a filter from the address", async () => {
        const { wrapper } = await open("/admin/refunds?status=refunded");
        expect(rows(wrapper)).toHaveLength(4);
        expect(wrapper.find("[data-test=refunds-count]").text()).toContain("4 refunds");
    });

    it("shows Retry only on failed rows", async () => {
        const { wrapper } = await open();
        expect(wrapper.findAll("[data-test=retry-refund]")).toHaveLength(3);
        for (const ref of [FAILED, EVENT_FAILED, LATE_FAILED]) {
            expect(retryButton(wrapper, ref).exists()).toBe(true);
        }
        for (const ref of [LATE_PENDING, REFUNDED]) {
            expect(retryButton(wrapper, ref).exists()).toBe(false);
        }
    });

    it("shows pagination past 12 refunds", async () => {
        const { createBooking } = await import("../src/mocks/bookings.js");
        for (let i = 0; i < 4; i += 1) {
            createBooking({
                hold: { event: { id: "1" }, tier: { id: "ga" }, qty: 1 },
                userId: mockUsers[0].id,
                status: "cancelled",
            });
        }
        const { wrapper, router } = await open("/admin/refunds?page=2");
        expect(rows(wrapper)).toHaveLength(1);
        expect(router.currentRoute.value.query.page).toBe("2");
        expect(wrapper.find("nav[aria-label=Pagination]").exists()).toBe(true);
    });

    it("has no Refunds item in the organiser navigation (Figma nav)", async () => {
        const { wrapper } = await open();
        const items = wrapper.findAll("nav[aria-label=Organiser] a").map((a) => a.text());
        expect(items).toEqual(["Events", "Bookings", "Reports", "Settings"]);
    });
});

describe("Retry a failed refund", () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
        vi.setSystemTime(new Date("2026-12-02T04:00:00Z"));
    });

    it("goes to pending and shows Refunded only after the provider confirms", async () => {
        const { wrapper } = await open();
        await retryButton(wrapper, FAILED).trigger("click");
        await settle();

        expect(toasts.success).toHaveBeenCalledWith("Retry started");
        expect(statusOf(wrapper, FAILED)).toBe("Refund pending");
        expect(retryButton(wrapper, FAILED).exists()).toBe(false);
        expect(chip(wrapper, "Failed").text()).toBe("Failed · 2");

        // The page keeps asking, but the provider has not answered yet.
        await settle(3000);
        expect(statusOf(wrapper, FAILED)).toBe("Refund pending");
        expect(statusOf(wrapper, FAILED)).not.toBe("Refunded");

        // The provider clock (5 s) passes; the next quiet check shows the result.
        await settle(3000);
        expect(statusOf(wrapper, FAILED)).toBe("Refunded");
        expect(chip(wrapper, "Refunded").text()).toBe("Refunded · 5");
    });

    it("shows Refund failed again when the provider fails it", async () => {
        const { wrapper } = await open();
        await retryButton(wrapper, FAILED).trigger("click");
        await settle();
        failNextRefund(FAILED);
        await settle(6000);
        await settle(3000);
        expect(statusOf(wrapper, FAILED)).toBe("Refund failed");
        expect(retryButton(wrapper, FAILED).exists()).toBe(true);
        expect(chip(wrapper, "Failed").text()).toBe("Failed · 3");
    });

    it("disables the button and says Retrying while it works", async () => {
        let finish;
        vi.spyOn(service, "retryRefund").mockReturnValueOnce(
            new Promise((resolve) => {
                finish = resolve;
            }),
        );
        const { wrapper } = await open();
        await retryButton(wrapper, FAILED).trigger("click");
        await flushPromises();
        const button = retryButton(wrapper, FAILED);
        expect(button.attributes("disabled")).toBeDefined();
        expect(button.text()).toBe("Retrying");

        // The server answers: the row stops being busy and shows what the server says.
        finish({ ...(await api.get("/admin/refunds")).data.items.find((i) => i.ref === FAILED) });
        await settle();
        expect(retryButton(wrapper, FAILED).attributes("disabled")).toBeUndefined();
    });

    it("shows the server's message on the row when the retry is refused", async () => {
        const { wrapper } = await open();
        // Another admin already retried it: this page still shows the old failed row.
        await api.post(`/admin/refunds/${FAILED}/retry`);
        await retryButton(wrapper, FAILED).trigger("click");
        await settle();
        const error = rowFor(wrapper, FAILED).find("[data-test=row-error]");
        expect(error.text()).toBe("Only a failed refund can be retried.");
        expect(toasts.success).not.toHaveBeenCalled();
        // The list caught up with the server.
        expect(statusOf(wrapper, FAILED)).toBe("Refund pending");
    });

    it("says the outcome is unknown when there is no answer, and reads the list again", async () => {
        vi.spyOn(service, "retryRefund").mockRejectedValueOnce(new Error("network"));
        const { wrapper } = await open();
        const list = vi.spyOn(service, "listAdminRefunds");
        await retryButton(wrapper, FAILED).trigger("click");
        await settle();
        expect(rowFor(wrapper, FAILED).find("[data-test=row-error]").text()).toBe(
            "We could not confirm the retry. Checking the refund status.",
        );
        expect(toasts.success).not.toHaveBeenCalled();
        expect(list).toHaveBeenCalledTimes(1);
        // Never called "failed" by the page itself: the status is whatever the list says.
        expect(statusOf(wrapper, FAILED)).toBe("Refund failed");
    });

    it("says the outcome is unknown on a 5xx answer", async () => {
        vi.spyOn(service, "retryRefund").mockRejectedValueOnce({
            response: { status: 503, data: { message: "Service unavailable." } },
        });
        const { wrapper } = await open();
        await retryButton(wrapper, FAILED).trigger("click");
        await settle();
        expect(rowFor(wrapper, FAILED).find("[data-test=row-error]").text()).toBe(
            "We could not confirm the retry. Checking the refund status.",
        );
        expect(toasts.success).not.toHaveBeenCalled();
    });

    it("shows the server's sentence for a refund that is not found", async () => {
        vi.spyOn(service, "retryRefund").mockRejectedValueOnce({
            response: { status: 404, data: { message: "Refund not found." } },
        });
        const { wrapper } = await open();
        await retryButton(wrapper, FAILED).trigger("click");
        await settle();
        expect(rowFor(wrapper, FAILED).find("[data-test=row-error]").text()).toBe(
            "Refund not found.",
        );
    });

    it("sends one request for a double click", async () => {
        const spy = vi.spyOn(service, "retryRefund");
        const { wrapper } = await open();
        const button = retryButton(wrapper, FAILED);
        // Both clicks land before the page has drawn the disabled button.
        const first = button.trigger("click");
        const second = button.trigger("click");
        await Promise.all([first, second]);
        await settle();
        expect(spy).toHaveBeenCalledTimes(1);
        expect(
            (await api.get("/admin/refunds")).data.items.find((i) => i.ref === FAILED),
        ).toMatchObject({ status: "pending", attempts: 2 });
    });

    it("does not let a late retry answer overwrite a newer list read", async () => {
        let finish;
        vi.spyOn(service, "retryRefund").mockReturnValueOnce(
            new Promise((resolve) => {
                finish = resolve;
            }),
        );
        const { wrapper } = await open();
        const real = service.listAdminRefunds;
        let calls = 0;
        // The first read after the click is the newer one; the quiet read after the answer hangs,
        // so only the answer itself could change the row.
        vi.spyOn(service, "listAdminRefunds").mockImplementation((...args) => {
            calls += 1;
            return calls === 2 ? new Promise(() => {}) : real(...args);
        });
        await retryButton(wrapper, FAILED).trigger("click");
        await flushPromises();
        await chip(wrapper, "Failed").trigger("click"); // a newer read starts (and hangs)
        await settle();
        const failedRow = (await api.get("/admin/refunds")).data.items.find(
            (i) => i.ref === FAILED,
        );
        finish({ ...failedRow, status: "pending", attempts: 2 });
        await settle();
        expect(statusOf(wrapper, FAILED)).toBe("Refund failed");
        expect(toasts.success).toHaveBeenCalledWith("Retry started");
    });

    it("drops the answer of a read that a newer one replaced", async () => {
        const { wrapper } = await open();
        const real = service.listAdminRefunds;
        let late;
        let calls = 0;
        vi.spyOn(service, "listAdminRefunds").mockImplementation((...args) => {
            calls += 1;
            if (calls === 1) {
                return new Promise((resolve) => {
                    late = () => resolve(real(...args));
                });
            }
            return real(...args);
        });
        await chip(wrapper, "Failed").trigger("click"); // read 1 hangs
        await chip(wrapper, "Refunded").trigger("click"); // read 2 answers
        await settle();
        late();
        await settle();
        expect(rows(wrapper)).toHaveLength(4);
        expect(chip(wrapper, "Refunded").attributes("aria-pressed")).toBe("true");
    });

    it("stops asking when the page closes", async () => {
        const { wrapper } = await open();
        const spy = vi.spyOn(service, "listAdminRefunds");
        wrapper.unmount();
        mounted.splice(0);
        await settle(10000);
        expect(spy).not.toHaveBeenCalled();
    });
});

describe("Refunds states", () => {
    it("shows the server's 403 sentence without Try again", async () => {
        vi.spyOn(service, "listAdminRefunds").mockRejectedValueOnce({
            response: { status: 403, data: { message: "Administrators only." } },
        });
        const { wrapper } = await open();
        expect(wrapper.text()).toContain("We could not load the refunds");
        expect(wrapper.text()).toContain("Administrators only.");
        expect(wrapper.text()).not.toContain("Check your connection");
        expect(wrapper.findAll("button").some((b) => b.text() === "Try again")).toBe(false);
    });

    it("goes back to the first page when the server refuses the page number", async () => {
        const { wrapper, router } = await open("/admin/refunds?page=100001");
        expect(router.currentRoute.value.query).toEqual({});
        expect(rows(wrapper)).toHaveLength(9);
    });

    it("shows an error with Try again when the list cannot load", async () => {
        const spy = vi.spyOn(service, "listAdminRefunds").mockRejectedValueOnce(new Error("x"));
        const { wrapper } = await open();
        expect(wrapper.text()).toContain("We could not load the refunds");
        await wrapper
            .findAll("button")
            .find((b) => b.text() === "Try again")
            .trigger("click");
        await settle();
        expect(spy).toHaveBeenCalledTimes(2);
        expect(rows(wrapper)).toHaveLength(9);
    });

    it("shows an empty state when there are no refunds at all", async () => {
        vi.spyOn(service, "listAdminRefunds").mockResolvedValue({
            items: [],
            page: 1,
            pageSize: 12,
            total: 0,
            totalPages: 1,
            counts: { all: 0, pending: 0, refunded: 0, failed: 0 },
        });
        const { wrapper } = await open();
        expect(wrapper.text()).toContain("No refunds yet");
        expect(wrapper.find("h1").text()).toBe("No refunds yet");
    });

    it("shows a no-match state with Show all", async () => {
        const counts = { all: 3, pending: 0, refunded: 3, failed: 0 };
        vi.spyOn(service, "listAdminRefunds").mockResolvedValue({
            items: [],
            page: 1,
            pageSize: 12,
            total: 0,
            totalPages: 1,
            counts,
        });
        const { wrapper, router } = await open("/admin/refunds?status=failed");
        expect(wrapper.text()).toContain("No failed refunds");
        const show = wrapper.findAll("button").find((b) => b.text() === "Show all");
        await show.trigger("click");
        await settle();
        expect(router.currentRoute.value.query).toEqual({});
    });
});
