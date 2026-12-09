import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { setMockReplyOutcome } from "../src/mocks/enquiries.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import AdminEnquiriesPage from "../src/pages/admin/AdminEnquiriesPage.vue";
import * as service from "../src/mods/admin-enquiries/admin-enquiries.api.js";
import { createTestApp, mountInAdminLayout, resetEnvironment } from "./helpers.js";

const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), open: vi.fn() }));
vi.mock("../src/lib/notify.js", () => ({ notify: () => toasts }));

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
async function open(path = "/admin/enquiries", { narrow = false } = {}) {
    stubScreen({ narrow });
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(path);
    await router.isReady();
    const wrapper = mountInAdminLayout(AdminEnquiriesPage, {
        global: { plugins: [pinia, router] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    await settle();
    return { wrapper, router };
}

const rows = (wrapper) => wrapper.findAll("[data-test=admin-enquiry-row]");
const rowFor = (wrapper, ref) => rows(wrapper).find((row) => row.text().includes(ref));
const currentQuery = (router) => router.currentRoute.value.query;
const chip = (wrapper, label) =>
    wrapper.findAll(".status-chip").find((button) => button.text().startsWith(label));
async function openAna(wrapper) {
    const ref = await refOf("Ana Reyes", "new");
    await rowFor(wrapper, ref).find("a").trigger("click");
    await settle();
    return ref;
}
const newCount = (wrapper) => Number(chip(wrapper, "New").text().split("·")[1]);

// The refs depend on the event date (today in the mock), so find them by buyer.
async function refOf(name, status) {
    const { data } = await api.get("/admin/enquiries", { params: { status } });
    return data.items.find((item) => item.name === name).ref;
}

beforeEach(async () => {
    resetEnvironment();
    toasts.success.mockClear();
    toasts.error.mockClear();
    toasts.open.mockClear();
    await signInAdmin();
});
afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount());
    vi.restoreAllMocks();
    delete window.matchMedia;
    document.body.style.overflow = "";
});

describe("Admin enquiries list", () => {
    it("shows reference, event, name, party size, date and status for each enquiry", async () => {
        const { wrapper } = await open();
        const headers = wrapper.find(".enquiries-columns").text();
        for (const name of [
            "Reference",
            "Event",
            "Name",
            "Party size",
            "Date received",
            "Status",
        ]) {
            expect(headers).toContain(name);
        }

        expect(rows(wrapper)).toHaveLength(12);
        const ref = await refOf("Ana Reyes", "new");
        const row = rowFor(wrapper, ref);
        expect(row.find("[data-test=row-event]").text()).toBe("WAKAS AT SIMULA");
        expect(row.find("[data-test=row-name]").text()).toBe("Ana Reyes");
        expect(row.find("[data-test=row-party]").text()).toBe("6");
        expect(row.find("[data-test=row-date]").text()).toMatch(
            /^[A-Z]{3}, [A-Z]{3} \d{1,2} · \d{2}:\d{2} PHT$/,
        );
        expect(row.find("[data-test=row-status]").text()).toBe("New");
        const replied = rowFor(wrapper, await refOf("Miguel Reyes", "replied"));
        expect(replied.find("[data-test=row-status]").text()).toBe("Replied");
        expect(wrapper.find("[data-test=enquiries-count]").text()).toBe(
            "14 enquiries · newest first",
        );
        expect(wrapper.find("h1").text()).toBe("Enquiries");
    });

    it("shows pagination and moves to page 2", async () => {
        const { wrapper, router } = await open("/admin/enquiries?page=2");
        expect(rows(wrapper)).toHaveLength(2);
        expect(currentQuery(router).page).toBe("2");
        expect(wrapper.find("nav[aria-label=Pagination]").exists()).toBe(true);
    });

    it("filters New and Replied and keeps the filter in the address", async () => {
        const { wrapper, router } = await open("/admin/enquiries?page=2");
        expect(chip(wrapper, "All").text()).toBe("All · 14");

        await chip(wrapper, "New").trigger("click");
        await settle();
        expect(currentQuery(router)).toEqual({ status: "new" });
        expect(rows(wrapper).length).toBeGreaterThan(0);
        for (const row of rows(wrapper)) {
            expect(row.find("[data-test=row-status]").text()).toBe("New");
        }
        expect(chip(wrapper, "New").attributes("aria-pressed")).toBe("true");

        await chip(wrapper, "Replied").trigger("click");
        await settle();
        expect(currentQuery(router)).toEqual({ status: "replied" });
        for (const row of rows(wrapper)) {
            expect(row.find("[data-test=row-status]").text()).toBe("Replied");
        }

        await chip(wrapper, "All").trigger("click");
        await settle();
        expect(currentQuery(router)).toEqual({});
        expect(rows(wrapper)).toHaveLength(12);
    });

    it("shows an error with Try again when the list cannot load", async () => {
        const spy = vi.spyOn(service, "listAdminEnquiries").mockRejectedValueOnce(new Error("x"));
        const { wrapper } = await open();
        expect(wrapper.text()).toContain("We could not load the enquiries");

        const retry = wrapper.findAll("button").find((b) => b.text() === "Try again");
        await retry.trigger("click");
        await settle();
        expect(spy).toHaveBeenCalledTimes(2);
        expect(rows(wrapper)).toHaveLength(12);
    });

    it("says there are no enquiries yet", async () => {
        vi.spyOn(service, "listAdminEnquiries").mockResolvedValue({
            items: [],
            page: 1,
            pageSize: 12,
            total: 0,
            totalPages: 1,
            counts: { all: 0, new: 0, replied: 0 },
        });
        const { wrapper } = await open();
        expect(wrapper.find("h1").text()).toBe("No enquiries yet");
        expect(rows(wrapper)).toHaveLength(0);
    });

    it("says nothing matches a filter and shows all again", async () => {
        const real = service.listAdminEnquiries;
        vi.spyOn(service, "listAdminEnquiries").mockImplementation(async (params) => {
            const data = await real(params);
            return params.status === "replied"
                ? { ...data, items: [], total: 0, counts: { ...data.counts, replied: 0 } }
                : data;
        });
        const { wrapper, router } = await open("/admin/enquiries?status=replied");
        expect(wrapper.text()).toContain("No replied enquiries");
        const showAll = wrapper.findAll("button").find((b) => b.text() === "Show all");
        expect(showAll.classes()).toContain("btn-primary");

        await showAll.trigger("click");
        await settle();
        expect(currentQuery(router)).toEqual({});
        expect(rows(wrapper)).toHaveLength(12);
    });

    it("has no Enquiries item in the organiser navigation (Figma nav)", async () => {
        const { wrapper } = await open();
        const items = wrapper.findAll("nav[aria-label=Organiser] a").map((a) => a.text());
        expect(items).toEqual(["Events", "Bookings", "Reports", "Settings"]);
        expect(wrapper.find("[data-test=new-count]").exists()).toBe(false);
    });
});

describe("Admin enquiry details on a wide screen", () => {
    it("opens a drawer from a row and closes it with Esc, keeping the filter", async () => {
        const { wrapper, router } = await open("/admin/enquiries?status=new");
        const ref = await refOf("Ana Reyes", "new");
        const link = rowFor(wrapper, ref).find("a");
        expect(link.attributes("href")).toBe(`/admin/enquiries/${ref}?status=new`);

        await link.trigger("click");
        await settle();
        expect(router.currentRoute.value.name).toBe("AdminEnquiryDetail");

        const dialog = wrapper.find("[role=dialog]");
        expect(dialog.text()).toContain(ref);
        expect(dialog.find("[data-test=details-buyer]").text()).toBe("Ana Reyes");
        expect(dialog.find("[data-test=details-event]").text()).toMatch(
            /^WAKAS AT SIMULA · .* PHT$/,
        );
        expect(dialog.find("[data-test=details-party]").text()).toBe("6");
        expect(dialog.find("[data-test=details-occasion]").text()).toBe("Friends or family");
        expect(dialog.find("[data-test=details-company]").text()).toBe("—");
        expect(dialog.find("[data-test=details-email]").text()).toBe("ana.reyes@example.com");
        expect(dialog.find("[data-test=details-notes]").text()).toContain("Birthday group");
        expect(dialog.find("[data-test=details-status]").text()).toBe("New");
        expect(dialog.text()).toContain("No reply yet");
        // The list is still there behind it.
        expect(rows(wrapper).length).toBeGreaterThan(0);

        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        await settle();
        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(router.currentRoute.value.name).toBe("AdminEnquiries");
        expect(currentQuery(router)).toEqual({ status: "new" });
        expect(document.activeElement.dataset.ref).toBe(ref);
    });

    it("sends a reply: the reply, Replied and the counts update in place", async () => {
        const { wrapper } = await open();
        const ref = await refOf("Ana Reyes", "new");
        const before = newCount(wrapper);
        await rowFor(wrapper, ref).find("a").trigger("click");
        await settle();

        const dialog = wrapper.find("[role=dialog]");
        const send = dialog.findAll("button").find((b) => b.text() === "Send reply");
        expect(send.classes()).toContain("btn-primary");
        // The only red button in view.
        expect(wrapper.findAll(".btn-primary").filter((b) => b.text() !== "Send reply")).toEqual(
            [],
        );

        await dialog.find("textarea").setValue("We can hold a box for you.");
        expect(dialog.find("[data-test=reply-count]").text()).toBe("26 / 2000");
        await dialog.find("form").trigger("submit");
        await settle();

        expect(toasts.success).toHaveBeenCalledTimes(1);
        const after = wrapper.find("[role=dialog]");
        expect(after.find("[data-test=details-status]").text()).toBe("Replied");
        expect(after.find("[data-test=reply-list]").text()).toContain("We can hold a box for you.");
        expect(after.find("[data-test=reply-list]").text()).toContain("Hollow Hall Admin");
        expect(after.find("textarea").element.value).toBe("");
        // The row and the counts changed without a reload.
        expect(rowFor(wrapper, ref).find("[data-test=row-status]").text()).toBe("Replied");
        expect(newCount(wrapper)).toBe(before - 1);
    });

    it("shows an error for an empty reply and sends nothing", async () => {
        const spy = vi.spyOn(service, "replyToEnquiry");
        const { wrapper } = await open();
        await rowFor(wrapper, await refOf("Ana Reyes", "new"))
            .find("a")
            .trigger("click");
        await settle();

        const dialog = wrapper.find("[role=dialog]");
        await dialog.find("textarea").setValue("   ");
        await dialog.find("form").trigger("submit");
        await settle();

        expect(dialog.text()).toContain("Write a reply before you send it.");
        expect(dialog.find("textarea").attributes("aria-invalid")).toBe("true");
        expect(spy).not.toHaveBeenCalled();
        expect(toasts.success).not.toHaveBeenCalled();
        expect(dialog.find("[data-test=details-status]").text()).toBe("New");
    });

    it("keeps the text and rereads the enquiry when the answer never comes", async () => {
        vi.spyOn(service, "replyToEnquiry").mockRejectedValueOnce(new Error("down"));
        const fetchSpy = vi.spyOn(service, "fetchAdminEnquiry");
        const { wrapper } = await open();
        await openAna(wrapper);

        const dialog = wrapper.find("[role=dialog]");
        await dialog.find("textarea").setValue("Hello there");
        await dialog.find("form").trigger("submit");
        await settle();

        expect(dialog.text()).toContain(
            "We could not confirm your reply. Check the replies below before you try again.",
        );
        expect(dialog.find("textarea").element.value).toBe("Hello there");
        expect(dialog.find("[data-test=details-status]").text()).toBe("New");
        expect(toasts.success).not.toHaveBeenCalled();
        // One read for the details, one more to see what the server saved.
        expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it("treats a lost answer as sent when the reread shows the reply as sent", async () => {
        const { wrapper } = await open();
        const ref = await openAna(wrapper);
        // The server took the reply, but the answer was lost on the way.
        await api.post(`/admin/enquiries/${ref}/replies`, { message: "Lost answer" });
        vi.spyOn(service, "replyToEnquiry").mockRejectedValueOnce(new Error("timeout"));

        const dialog = wrapper.find("[role=dialog]");
        await dialog.find("textarea").setValue("Lost answer");
        await dialog.find("form").trigger("submit");
        await settle();

        expect(toasts.success).toHaveBeenCalledWith("Reply sent");
        expect(dialog.find("textarea").element.value).toBe("");
        expect(dialog.find("[data-test=details-status]").text()).toBe("Replied");
        expect(dialog.findAll("[data-test=reply-delivery]").map((l) => l.text())).toEqual(["Sent"]);
    });

    it("shows a Sent label with a date and the address the reply went to", async () => {
        const { wrapper } = await open();
        await openAna(wrapper);
        const dialog = wrapper.find("[role=dialog]");
        await dialog.find("textarea").setValue("We can hold a box for you.");
        await dialog.find("form").trigger("submit");
        await settle();

        const meta = dialog.get("[data-test=reply-meta]");
        expect(meta.get("[data-test=reply-delivery]").text()).toBe("Sent");
        expect(meta.get("[data-test=reply-sent-at]").text()).toMatch(/PHT$/);
        expect(meta.get("[data-test=reply-to]").text()).toBe("ana.reyes@example.com");
        expect(toasts.success).toHaveBeenCalledWith("Reply sent");
    });

    it("a failed send: Failed label, no date, the text stays, the enquiry stays New", async () => {
        setMockReplyOutcome("failed");
        const { wrapper } = await open();
        const ref = await openAna(wrapper);
        const dialog = wrapper.find("[role=dialog]");
        await dialog.find("textarea").setValue("Will not go out");
        await dialog.find("form").trigger("submit");
        await settle();

        expect(dialog.text()).toContain(
            "The reply is saved but the email was not sent. Try again.",
        );
        expect(dialog.find("textarea").element.value).toBe("Will not go out");
        expect(toasts.success).not.toHaveBeenCalled();
        // The saved reply is shown as the server has it.
        const meta = dialog.get("[data-test=reply-meta]");
        expect(meta.get("[data-test=reply-delivery]").text()).toBe("Failed");
        expect(meta.find("[data-test=reply-sent-at]").exists()).toBe(false);
        expect(meta.text()).not.toContain("1970");
        expect(dialog.find("[data-test=details-status]").text()).toBe("New");
        expect(rowFor(wrapper, ref).find("[data-test=row-status]").text()).toBe("New");

        // Try again with the mail server back: the same text goes out.
        setMockReplyOutcome("sent");
        await dialog.find("form").trigger("submit");
        await settle();
        expect(toasts.success).toHaveBeenCalledWith("Reply sent");
        expect(dialog.findAll("[data-test=reply-delivery]").map((l) => l.text())).toEqual(["Sent"]);
        expect(dialog.find("[data-test=details-status]").text()).toBe("Replied");
    });

    it("a queued reply is saved: the box clears, the toast says delivery is not confirmed", async () => {
        setMockReplyOutcome("queued");
        const { wrapper } = await open();
        await openAna(wrapper);
        const dialog = wrapper.find("[role=dialog]");
        await dialog.find("textarea").setValue("Waiting for the mail server");
        await dialog.find("form").trigger("submit");
        await settle();

        expect(toasts.success).not.toHaveBeenCalled();
        expect(toasts.open).toHaveBeenCalledWith(
            expect.objectContaining({ message: "Reply saved. Delivery is not confirmed yet." }),
        );
        expect(dialog.find("textarea").element.value).toBe("");
        const meta = dialog.get("[data-test=reply-meta]");
        expect(meta.get("[data-test=reply-delivery]").text()).toBe("Queued");
        expect(meta.find("[data-test=reply-sent-at]").exists()).toBe(false);
        expect(dialog.find("[data-test=details-status]").text()).toBe("New");
    });

    it("shows the server's text for a reply that is already being sent, and keeps the text", async () => {
        setMockReplyOutcome("queued");
        const { wrapper } = await open();
        await openAna(wrapper);
        const dialog = wrapper.find("[role=dialog]");
        await dialog.find("textarea").setValue("Same text");
        await dialog.find("form").trigger("submit");
        await settle();
        // Same text again while the first is still queued.
        await dialog.find("textarea").setValue("Same text");
        await dialog.find("form").trigger("submit");
        await settle();

        expect(dialog.text()).toContain("This reply is already being sent.");
        expect(dialog.find("textarea").element.value).toBe("Same text");
        expect(dialog.findAll("[data-test=reply-delivery]")).toHaveLength(1);
    });

    it("sends one request for a double click", async () => {
        const spy = vi.spyOn(service, "replyToEnquiry");
        const { wrapper } = await open();
        await openAna(wrapper);
        const dialog = wrapper.find("[role=dialog]");
        await dialog.find("textarea").setValue("Once only");
        await dialog.find("form").trigger("submit");
        await dialog.find("form").trigger("submit");
        await settle();

        expect(spy).toHaveBeenCalledTimes(1);
        expect(dialog.findAll("[data-test=reply-delivery]")).toHaveLength(1);
    });

    it("leaves the box of another enquiry alone when a late answer arrives", async () => {
        let release;
        vi.spyOn(service, "replyToEnquiry").mockImplementationOnce(
            (ref, message) =>
                new Promise((resolve) => {
                    release = () =>
                        api
                            .post(`/admin/enquiries/${ref}/replies`, { message })
                            .then((res) => resolve(res.data.enquiry));
                }),
        );
        const { wrapper, router } = await open();
        const first = await openAna(wrapper);
        const dialog = wrapper.find("[role=dialog]");
        await dialog.find("textarea").setValue("Slow reply");
        await dialog.find("form").trigger("submit");
        await settle();

        // The drawer moves to another enquiry and its box gets text.
        const other = await refOf("Andrea Santos", "new");
        router.push(`/admin/enquiries/${other}`);
        await settle();
        const next = wrapper.find("[role=dialog]");
        await next.find("textarea").setValue("For Andrea");

        release();
        await settle();
        expect(wrapper.find("[role=dialog]").text()).toContain(other);
        expect(wrapper.find("[role=dialog] textarea").element.value).toBe("For Andrea");
        expect(wrapper.find("[role=dialog]").text()).not.toContain("Slow reply");
        // The reply is saved on the first enquiry, and the list knows it.
        expect(rowFor(wrapper, first).find("[data-test=row-status]").text()).toBe("Replied");
    });

    it("says the enquiry was not found for an unknown reference", async () => {
        const { wrapper } = await open("/admin/enquiries/HHE-000000-0000");
        expect(wrapper.find("[role=dialog]").text()).toContain("Enquiry not found");
        expect(rows(wrapper).length).toBeGreaterThan(0);
    });
});

describe("Admin enquiries when the server says no", () => {
    it("shows the error without a retry button for a 403 on the list", async () => {
        vi.spyOn(service, "listAdminEnquiries").mockRejectedValue({
            response: { status: 403, data: { message: "Administrators only." } },
        });
        const { wrapper } = await open();
        expect(wrapper.text()).toContain("We could not load the enquiries");
        expect(wrapper.text()).toContain("Administrators only.");
        expect(wrapper.find("[role=alert] button").exists()).toBe(false);
        expect(rows(wrapper)).toHaveLength(0);
    });

    it("still offers Try again for another failure", async () => {
        vi.spyOn(service, "listAdminEnquiries").mockRejectedValue({ response: { status: 500 } });
        const { wrapper } = await open();
        expect(wrapper.find("[role=alert] button").text()).toBe("Try again");
    });

    it("shows the error without a retry button for a 403 on the details", async () => {
        vi.spyOn(service, "fetchAdminEnquiry").mockRejectedValue({ response: { status: 403 } });
        const { wrapper } = await open("/admin/enquiries/HHE-261202-0079");
        const dialog = wrapper.find("[role=dialog]");
        expect(dialog.text()).toContain("We could not load this enquiry");
        expect(dialog.find("button.btn-outline").exists()).toBe(false);
    });
});

describe("Admin enquiry details on a narrow screen", () => {
    it("shows the details full screen with a link back to the list", async () => {
        const { wrapper, router } = await open("/admin/enquiries?status=new", { narrow: true });
        const ref = await refOf("Ana Reyes", "new");
        await rowFor(wrapper, ref).find("a").trigger("click");
        await settle();

        expect(wrapper.find("[role=dialog]").exists()).toBe(false);
        expect(rows(wrapper)).toHaveLength(0);
        const screen = wrapper.find("[data-test=enquiry-screen]");
        expect(screen.find("h1").text()).toBe(ref);
        expect(screen.find("[data-test=details-buyer]").text()).toBe("Ana Reyes");
        expect(screen.find("textarea").exists()).toBe(true);

        const back = screen.findAll("a").find((a) => a.text() === "← Enquiries");
        expect(back.attributes("href")).toBe("/admin/enquiries?status=new");
        await back.trigger("click");
        await settle();
        expect(router.currentRoute.value.name).toBe("AdminEnquiries");
        expect(rows(wrapper).length).toBeGreaterThan(0);
    });

    it("sends a reply on the full screen", async () => {
        const ref = await refOf("Ana Reyes", "new");
        const { wrapper } = await open(`/admin/enquiries/${ref}`, { narrow: true });
        const screen = wrapper.find("[data-test=enquiry-screen]");
        await screen.find("textarea").setValue("Yes, we can.");
        await screen.find("form").trigger("submit");
        await settle();
        expect(wrapper.find("[data-test=details-status]").text()).toBe("Replied");
        expect(toasts.success).toHaveBeenCalledTimes(1);
    });

    it("says the enquiry was not found for an unknown reference", async () => {
        const { wrapper } = await open("/admin/enquiries/HHE-000000-0000", { narrow: true });
        expect(wrapper.find("[data-test=enquiry-screen]").text()).toContain("Enquiry not found");
    });
});
