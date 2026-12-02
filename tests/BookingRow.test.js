import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import BookingRow from "../src/components/bookings/BookingRow.vue";
import BookingStatus from "../src/components/confirmation/BookingStatus.vue";
import { createTestApp } from "./helpers.js";

const booking = {
    ref: "HB-260418-0731",
    status: "confirmed",
    event: {
        id: "1",
        title: "SB19",
        venue: "Hollow Hall Main Stage",
        startsAt: "2026-04-18T07:00:00Z",
        doorsAt: "2026-04-18T05:30:00Z",
    },
    tier: { id: "vip", name: "VIP" },
    qty: 2,
    total: 8400,
};

async function render(props = booking) {
    const { pinia, router } = await createTestApp();
    return mount(BookingRow, {
        props: { booking: props },
        global: { plugins: [pinia, router] },
    });
}

describe("BookingRow", () => {
    it("shows event, date in PHT, tier, quantity, reference, status and total", async () => {
        const wrapper = await render();
        const text = wrapper.text();
        expect(text).toContain("SB19");
        expect(text).toContain("APR");
        expect(text).toContain("18");
        expect(text).toContain("SAT");
        expect(text).toContain("Hollow Hall Main Stage");
        expect(text).toContain("13:30 PHT");
        expect(text).toContain("2 × VIP");
        expect(text).toContain("HB-260418-0731");
        expect(text).toContain("Booking confirmed");
        expect(text).toContain("₱8,400");
    });

    it("links to the booking details", async () => {
        const wrapper = await render();
        expect(wrapper.find("a").attributes("href")).toBe("/bookings/HB-260418-0731");
    });

    it("does not make the status a live region", async () => {
        const wrapper = await render();
        expect(wrapper.find("[role=status]").exists()).toBe(false);
    });

    it("falls back to the start time when there is no doors time", async () => {
        const wrapper = await render({ ...booking, event: { ...booking.event, doorsAt: null } });
        expect(wrapper.text()).toContain("15:00 PHT");
    });
});

describe("BookingStatus", () => {
    it("has a Cancelled label", () => {
        expect(mount(BookingStatus, { props: { status: "cancelled" } }).text()).toBe("Cancelled");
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
