import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import AdminEventRow from "../src/mods/admin-events/components/AdminEventRow.vue";
import { routes } from "../src/router/index.js";

const mounted = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

const event = (extra = {}) => ({
    id: "e1",
    title: "Gone",
    venue: "Main Hall",
    startsAt: "2026-12-30T20:00:00+08:00",
    status: "cancelled",
    visibility: "public",
    capacity: 100,
    sold: 0,
    gross: 0,
    bookingCount: 0,
    refundedCount: 0,
    refunded: false,
    ...extra,
});

async function show(props) {
    const router = createRouter({ history: createMemoryHistory(), routes });
    router.push("/admin/events");
    await router.isReady();
    const wrapper = mount(AdminEventRow, {
        props: { event: event(props) },
        global: { plugins: [router] },
    });
    mounted.push(wrapper);
    return wrapper;
}

describe("AdminEventRow: a cancelled event (EBS-97)", () => {
    it("says Refunded only when the server says the refunds are done", async () => {
        const wrapper = await show({ refunded: true, refundedCount: 40 });
        expect(wrapper.text()).toContain("Refunded");
        expect(wrapper.text()).not.toContain("Refunds started");
    });

    it("says Refunds started while the refunds are not confirmed", async () => {
        const wrapper = await show({ refunded: false, refundedCount: 12, bookingCount: 12 });
        expect(wrapper.text()).toContain("Refunds started");
        expect(wrapper.text()).not.toMatch(/Refunded/);
    });

    it("shows a dash, and never Refunded, when there were no bookings", async () => {
        const wrapper = await show({ refunded: true, refundedCount: 0 });
        expect(wrapper.text()).not.toMatch(/Refund/);
        expect(wrapper.text()).toContain("—");
    });

    it("an event that is not cancelled shows its gross, never a refund word", async () => {
        const wrapper = await show({ status: "on_sale", gross: 253600, refundedCount: 5 });
        expect(wrapper.text()).toContain("₱254K");
        expect(wrapper.text()).not.toMatch(/Refund/);
    });
});
