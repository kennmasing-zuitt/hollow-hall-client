import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import AdminBookingRow from "../src/mods/admin-bookings/components/AdminBookingRow.vue";
import BookingStatusLabel from "../src/mods/admin-bookings/components/BookingStatusLabel.vue";

const mounted = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

const booking = (extra = {}) => ({
    ref: "HB-260418-0730",
    status: "confirmed",
    name: "Andrea Santos",
    email: "andrea.s@example.com",
    event: { id: "7", title: "SB19 · Wakas at Simula" },
    tier: { name: "VIP", vip: true },
    qty: 2,
    total: 25000,
    createdAt: "2026-04-01T20:58:00+08:00",
    ...extra,
});

async function show(item, props = {}) {
    const stub = { template: "<div />" };
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: "/admin/bookings/:ref", name: "AdminBookingDetail", component: stub },
            { path: "/admin/enquiries/:ref", name: "AdminEnquiryDetail", component: stub },
        ],
    });
    router.push("/admin/bookings/x");
    await router.isReady();
    const wrapper = mount(AdminBookingRow, {
        props: { booking: item, ...props },
        global: { plugins: [router] },
    });
    mounted.push(wrapper);
    return wrapper;
}
const text = (wrapper, name) => wrapper.get(`[data-test=row-${name}]`).text();

describe("AdminBookingRow", () => {
    it("shows the full event name, the booked time as APR 1 · 20:58, tickets and total", async () => {
        const wrapper = await show(booking());
        expect(text(wrapper, "ref")).toBe("HB-260418-0730");
        expect(text(wrapper, "name")).toBe("Andrea Santos");
        expect(text(wrapper, "email")).toBe("andrea.s@example.com");
        expect(text(wrapper, "event")).toBe("SB19 · Wakas at Simula");
        expect(text(wrapper, "booked")).toBe("APR 1 · 20:58");
        expect(text(wrapper, "tickets")).toBe("2 × VIP");
        expect(text(wrapper, "total")).toBe("₱25,000");
        expect(text(wrapper, "status")).toBe("Confirmed");
    });

    it("links to the booking and keeps the list address", async () => {
        const wrapper = await show(booking(), { query: { status: "confirmed" } });
        const link = wrapper.get("a");
        expect(link.attributes("href")).toBe("/admin/bookings/HB-260418-0730?status=confirmed");
        expect(link.attributes("data-ref")).toBe("HB-260418-0730");
    });

    it("shows guests and On request for an enquiry, and links to the enquiry", async () => {
        const wrapper = await show(
            booking({
                ref: "ENQ-260418-0093",
                status: "enquiry",
                tier: { name: "Skybox", vip: true },
                qty: 6,
                total: 0,
            }),
            { query: { status: "enquiry" } },
        );
        expect(text(wrapper, "tickets")).toBe("6 guests");
        expect(text(wrapper, "total")).toBe("On request");
        expect(wrapper.get("a").attributes("href")).toBe("/admin/enquiries/ENQ-260418-0093");
    });

    it("says Free for a free booking, and one guest for a party of one", async () => {
        const free = await show(booking({ total: 0, tier: { name: "Free", vip: false } }));
        expect(text(free, "total")).toBe("Free");
        const one = await show(booking({ status: "enquiry", qty: 1 }));
        expect(text(one, "tickets")).toBe("1 guest");
    });

    it("gives each status its own class", async () => {
        for (const status of [
            "message",
            "confirmed",
            "enquiry",
            "pending",
            "failed",
            "cancelled",
        ]) {
            const wrapper = await show(booking({ status }));
            expect(wrapper.get("[data-test=row-status]").classes()).toContain(`is-${status}`);
        }
    });
});

describe("BookingStatusLabel", () => {
    const label = (status) => mount(BookingStatusLabel, { props: { status } });

    it("names every status and always has a dot", () => {
        const names = {
            message: "Message",
            confirmed: "Confirmed",
            enquiry: "Enquiry",
            pending: "Pending",
            failed: "Failed",
            cancelled: "Cancelled",
        };
        for (const [status, name] of Object.entries(names)) {
            const wrapper = label(status);
            expect(wrapper.text()).toBe(name);
            expect(wrapper.classes()).toContain(`is-${status}`);
            expect(wrapper.find(".booking-dot").exists()).toBe(true);
        }
    });

    it("falls back to the raw status for one it does not know", () => {
        expect(label("mystery").text()).toBe("mystery");
    });
});
