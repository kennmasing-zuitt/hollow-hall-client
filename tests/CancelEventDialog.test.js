import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import CancelEventDialog from "../src/mods/admin-events/components/CancelEventDialog.vue";

// The editor's "Cancel event" button opens this dialog (EBS-97).
const mounted = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

function show(props = {}) {
    const wrapper = mount(CancelEventDialog, { props: { bookingCount: 9800, ...props } });
    mounted.push(wrapper);
    return wrapper;
}
const button = (wrapper, text) => wrapper.findAll("button").find((b) => b.text() === text);

describe("CancelEventDialog", () => {
    it("asks first, says refunds are started and that it cannot be undone", () => {
        const wrapper = show();
        expect(wrapper.text()).toContain("Cancel this event?");
        expect(wrapper.text()).toContain(
            "The system starts a refund for each of 9,800 bookings. You cannot undo this.",
        );
    });

    it("never says the bookings are refunded", () => {
        for (const bookingCount of [0, 1, 9800]) {
            const text = show({ bookingCount }).text();
            expect(text).not.toMatch(/refunds all|refunded|all \d/i);
        }
    });

    it("says it for one booking", () => {
        expect(show({ bookingCount: 1 }).text()).toContain(
            "The system starts a refund for the 1 booking.",
        );
    });

    it("shows the reason a try failed", () => {
        const wrapper = show({ error: "This event is already cancelled." });
        expect(wrapper.get("[role=alert]").text()).toBe("This event is already cancelled.");
        expect(show().find("[role=alert]").exists()).toBe(false);
    });

    it("disables both buttons while it is cancelling", () => {
        const wrapper = show({ busy: true });
        expect(wrapper.findAll("button").every((b) => b.attributes("disabled") !== undefined)).toBe(
            true,
        );
    });

    it("says so when there is nothing to refund", () => {
        expect(show({ bookingCount: 0 }).text()).toContain("There are no bookings to refund.");
    });

    it("Back closes and Cancel event confirms", async () => {
        const wrapper = show();
        await button(wrapper, "Back").trigger("click");
        expect(wrapper.emitted("close")).toHaveLength(1);
        await button(wrapper, "Cancel event").trigger("click");
        expect(wrapper.emitted("confirm")).toHaveLength(1);
    });
});
