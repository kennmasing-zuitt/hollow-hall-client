import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.js";
import { createBooking } from "../src/mocks/bookings.js";
import { MOCK_PASSWORD, mockUsers } from "../src/mocks/users.js";
import MyBookingsPage from "../src/pages/account/MyBookingsPage.vue";
import * as bookingsService from "../src/mods/bookings/bookings.api.js";
import { bookFor, createTestApp, resetEnvironment } from "./helpers.js";

// Only confirmed and cancelled bookings are listed: the processing one (0915) and the one that
// was not paid (0644) are not tickets yet.
// The first user has the Figma sample: two upcoming, one past, none cancelled.
const UPCOMING = ["HB-260418-0731", "HB-260509-0214"];
const PAST = ["HB-251120-0210"];
// Cancelled seeds belong to other buyers; a test hands them to the first user.
const CANCELLED = ["HB-260418-0520", "HB-260418-0611", "HB-260418-0612"];
const OTHER_USER = "HB-260418-0999";

const signIn = (user = mockUsers[0]) =>
    api.post("/auth/sign-in", { email: user.email, password: MOCK_PASSWORD });
const refsOn = (wrapper) =>
    wrapper.findAll("[data-test=booking-row]").map((row) => row.text().match(/HB-\d{6}-\d{4}/)[0]);

async function open(path = "/my-bookings") {
    const { pinia, router } = await createTestApp({ guard: true });
    router.push(path);
    await router.isReady();
    const wrapper = mount(MyBookingsPage, { global: { plugins: [pinia, router] } });
    await flushPromises();
    return { wrapper, router };
}

beforeEach(resetEnvironment);
afterEach(() => vi.restoreAllMocks());

describe("My bookings page", () => {
    it("lists the upcoming bookings of the signed-in user, and nobody else's", async () => {
        await signIn();
        const { wrapper } = await open();
        expect(refsOn(wrapper).sort()).toEqual([...UPCOMING].sort());
        expect(wrapper.text()).not.toContain(OTHER_USER);
        const tabs = wrapper.findAll("[role=tab]").map((t) => t.text());
        expect(tabs).toEqual(["Upcoming · 2", "Past · 1", "Cancelled · 0"]);
    });

    it("lists confirmed bookings only: no Processing and no Payment not completed", async () => {
        await signIn();
        const { wrapper } = await open();
        expect(wrapper.text()).not.toMatch(/processing/i);
        expect(wrapper.text()).not.toMatch(/payment not completed|not completed/i);
        expect(refsOn(wrapper)).not.toContain("HB-260418-0915");
        expect(refsOn(wrapper)).not.toContain("HB-260418-0644");
    });

    it("shows the Figma footnote and marks the open tab", async () => {
        await signIn();
        const { wrapper } = await open();
        expect(wrapper.get(".my-bookings-note").text()).toBe(
            "Tickets are also in your email. Lost one? Open the booking to show the QR at the gate.",
        );
        expect(wrapper.get("#bookings-tab-upcoming").classes()).toContain("is-active");
        expect(wrapper.get("#bookings-tab-past").classes()).not.toContain("is-active");
    });

    it("shows the free booking as Free, with the doors time", async () => {
        await signIn();
        const { wrapper } = await open();
        const row = wrapper
            .findAll("[data-test=booking-row]")
            .find((r) => r.text().includes("Open Mic"));
        expect(row.text()).toContain("Hollow Sessions: Open Mic");
        expect(row.text()).toContain("Free");
        expect(row.text()).toContain("2 × Free admission");
        expect(row.text()).toContain("Doors 19:00 PHT");
    });

    it("shows only its own bookings for the other user", async () => {
        await signIn(mockUsers[1]);
        const { wrapper } = await open();
        expect(refsOn(wrapper)).toEqual([OTHER_USER]);
    });

    it("shows past bookings on the Past tab", async () => {
        await signIn();
        const { wrapper, router } = await open();
        await wrapper.find("#bookings-tab-past").trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query.tab).toBe("past");
        expect(refsOn(wrapper)).toEqual(PAST);
        expect(wrapper.find("#bookings-tab-past").attributes("aria-selected")).toBe("true");
    });

    it("opens the tab named in the address", async () => {
        bookFor(CANCELLED);
        await signIn();
        const { wrapper } = await open("/my-bookings?tab=cancelled");
        expect(refsOn(wrapper).sort()).toEqual(CANCELLED);
        expect(wrapper.text()).toContain("Cancelled");
    });

    it("moves between tabs with the arrow keys", async () => {
        await signIn();
        const { wrapper, router } = await open();
        await wrapper.find("#bookings-tab-upcoming").trigger("keydown", { key: "ArrowRight" });
        await flushPromises();
        expect(router.currentRoute.value.query.tab).toBe("past");
    });

    it("shows the empty state with a link to events for a user with no bookings", async () => {
        await api.post("/auth/register", {
            firstName: "New",
            lastName: "Person",
            email: "new.person@example.com",
            password: "longenough1",
        });
        const { wrapper } = await open();
        expect(wrapper.text()).toContain("No bookings yet");
        expect(wrapper.find("a.btn-primary").attributes("href")).toBe("/events");
        expect(wrapper.findAll("[data-test=booking-row]")).toHaveLength(0);
    });

    it("offers 'See past' on an empty Upcoming tab when there are past bookings", async () => {
        await signIn();
        vi.spyOn(bookingsService, "fetchMyBookings").mockResolvedValue(
            (await api.get("/bookings")).data.bookings.filter((b) => PAST.includes(b.ref)),
        );
        const { wrapper } = await open();
        expect(wrapper.text()).toContain("No upcoming bookings");
        const hrefs = wrapper.findAll("a").map((a) => a.attributes("href"));
        expect(hrefs).toContain("/events");
        expect(hrefs).toContain("/my-bookings?tab=past");
        expect(wrapper.text()).toContain("See past");
    });

    it("opens the booking details when a row is clicked", async () => {
        await signIn();
        const { wrapper, router } = await open();
        const first = refsOn(wrapper)[0];
        await wrapper.findAll("[data-test=booking-row]")[0].trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.name).toBe("BookingDetail");
        expect(router.currentRoute.value.params.ref).toBe(first);
    });

    it("shows a loading state, then an error with Try again that reloads", async () => {
        await signIn();
        let rejectFirst;
        const spy = vi
            .spyOn(bookingsService, "fetchMyBookings")
            .mockImplementationOnce(() => new Promise((_, reject) => (rejectFirst = reject)));
        const { pinia, router } = await createTestApp({ guard: true });
        router.push("/my-bookings");
        await router.isReady();
        const wrapper = mount(MyBookingsPage, { global: { plugins: [pinia, router] } });
        expect(wrapper.text()).toContain("Loading your bookings");

        rejectFirst(new Error("offline"));
        await flushPromises();
        expect(wrapper.text()).toContain("We could not load your bookings");

        spy.mockRestore();
        await wrapper.find("button.btn-outline").trigger("click");
        await flushPromises();
        expect(refsOn(wrapper)).toHaveLength(UPCOMING.length);
    });

    it("lists a booking made after the seed", async () => {
        await signIn();
        const made = createBooking({
            hold: { event: { id: "2" }, tier: { id: "ga" }, qty: 1 },
            userId: mockUsers[0].id,
            status: "confirmed",
        });
        const { wrapper } = await open();
        expect(refsOn(wrapper)).toContain(made.ref);
    });
});

describe("My bookings route", () => {
    it("sends a signed-out visitor to sign in", async () => {
        const { router } = await createTestApp({ guard: true });
        await router.push("/my-bookings");
        expect(router.currentRoute.value.name).toBe("SignIn");
    });
});
