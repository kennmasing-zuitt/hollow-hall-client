import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import BookingRow from "../src/mods/bookings/components/BookingRow.vue";
import BookingStatus from "../src/mods/bookings/components/BookingStatus.vue";
import { bookingHeadline, bookingTitle } from "../src/mods/bookings/lib/myBookings.js";
import { createTestApp } from "./helpers.js";

const booking = {
    ref: "HB-260418-0731",
    status: "confirmed",
    event: {
        id: "1",
        title: "WAKAS AT SIMULA",
        acts: ["SB19", "Gloc-9"],
        venue: "SMDC Festival Grounds, Parañaque",
        startsAt: "2026-04-18T18:00:00+08:00",
        doorsAt: "2026-04-18T15:00:00+08:00",
        doorsLabel: "Gates",
    },
    tier: { id: "ga", name: "General admission" },
    qty: 1,
    total: 2500,
};

async function render(props = booking) {
    const { pinia, router } = await createTestApp();
    return mount(BookingRow, {
        props: { booking: props },
        global: { plugins: [pinia, router] },
    });
}

describe("BookingRow", () => {
    it("shows the date block, the title and the two meta lines of the frame", async () => {
        const wrapper = await render();
        expect(wrapper.get(".booking-row-date").text()).toBe("APR18SAT");
        expect(wrapper.get(".booking-row-title").text()).toBe("SB19 · Wakas at Simula");
        const lines = wrapper.findAll(".booking-row-line");
        expect(lines).toHaveLength(2);
        expect(lines[0].text()).toContain("SMDC Festival Grounds, Parañaque · Gates 15:00 PHT");
        expect(lines[1].text()).toBe("1 × General admission");
    });

    it("does not show the order reference, only to screen readers", async () => {
        const wrapper = await render();
        expect(wrapper.findAll(".booking-row-line").some((l) => /HB-/.test(l.text()))).toBe(false);
        const hidden = wrapper.findAll(".visually-hidden").map((e) => e.text());
        expect(hidden.some((t) => t.includes("HB-260418-0731"))).toBe(true);
    });

    it("says Doors unless the event says Gates, and falls back to the start time", async () => {
        const doors = await render({
            ...booking,
            event: { ...booking.event, doorsLabel: undefined },
        });
        expect(doors.text()).toContain("Doors 15:00 PHT");
        const none = await render({ ...booking, event: { ...booking.event, doorsAt: null } });
        expect(none.text()).toContain("Gates 18:00 PHT");
    });

    it("shows the short status, the price at 16px weight 400 and VIEW →", async () => {
        const wrapper = await render();
        expect(wrapper.get(".booking-status").text()).toBe("Confirmed");
        expect(wrapper.get(".booking-row-price").text()).toBe("₱2,500");
        expect(wrapper.get(".booking-row-view").text()).toBe("View →");
        // The status comes before the price, so the 390px footer reads status left, price right.
        const html = wrapper.html();
        expect(html.indexOf("booking-status")).toBeLessThan(html.indexOf("booking-row-price"));
    });

    it("shows Free for a booking of nothing", async () => {
        const wrapper = await render({ ...booking, total: 0 });
        expect(wrapper.get(".booking-row-price").text()).toBe("Free");
    });

    it("links to the booking details", async () => {
        const wrapper = await render();
        expect(wrapper.find("a").attributes("href")).toBe("/bookings/HB-260418-0731");
    });

    it("does not make the status a live region", async () => {
        const wrapper = await render();
        expect(wrapper.find("[role=status]").exists()).toBe(false);
    });
});

describe("bookingTitle", () => {
    it("joins the first act and the title, and sets an all-capitals title in mixed case", () => {
        expect(bookingTitle({ title: "WAKAS AT SIMULA", acts: ["SB19"] })).toBe(
            "SB19 · Wakas at Simula",
        );
        expect(bookingHeadline({ title: "WAKAS AT SIMULA", acts: ["SB19"] })).toBe(
            "SB19 · WAKAS AT SIMULA",
        );
    });

    it("leaves alone a title that has the act in it, mixed case, or a code like SB19", () => {
        expect(bookingTitle({ title: "SB19 · Wakas at Simula", acts: ["SB19"] })).toBe(
            "SB19 · Wakas at Simula",
        );
        expect(bookingTitle({ title: "Hollow Sessions: Open Mic", acts: [] })).toBe(
            "Hollow Sessions: Open Mic",
        );
        expect(bookingTitle({ title: "SB19", acts: [] })).toBe("SB19");
    });
});

describe("BookingStatus", () => {
    it("has a Cancelled label", () => {
        expect(mount(BookingStatus, { props: { status: "cancelled" } }).text()).toBe("Cancelled");
    });

    it("has the long label by default and the short one with `short`", () => {
        const labels = (short) =>
            ["confirmed", "pending", "failed", "cancelled"].map((status) =>
                mount(BookingStatus, { props: { status, short } }).text(),
            );
        expect(labels(false)).toEqual([
            "Booking confirmed",
            "Processing",
            "Payment not completed",
            "Cancelled",
        ]);
        expect(labels(true)).toEqual(["Confirmed", "Processing", "Not completed", "Cancelled"]);
    });

    it("is a live region by default and not with live=false", () => {
        expect(mount(BookingStatus, { props: { status: "pending" } }).attributes("role")).toBe(
            "status",
        );
        const quiet = mount(BookingStatus, { props: { status: "pending", live: false } });
        expect(quiet.attributes("role")).toBeUndefined();
        expect(quiet.attributes("aria-live")).toBeUndefined();
    });
});
