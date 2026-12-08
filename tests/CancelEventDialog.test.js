import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import CancelEventDialog from "../src/mods/admin-events/components/CancelEventDialog.vue";

// The editor no longer opens this dialog (Figma has no Cancel event button; TODO(EBS-45) to
// re-home it), but the dialog itself stays and keeps its behaviour.
const mounted = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

function show(props = {}) {
    const wrapper = mount(CancelEventDialog, { props: { bookingCount: 9800, ...props } });
    mounted.push(wrapper);
    return wrapper;
}
const button = (wrapper, text) => wrapper.findAll("button").find((b) => b.text() === text);

describe("CancelEventDialog", () => {
    it("asks first, says the refunds and that it cannot be undone", () => {
        const wrapper = show();
        expect(wrapper.text()).toContain("Cancel this event?");
        expect(wrapper.text()).toContain("The system refunds all 9,800 bookings.");
        expect(wrapper.text()).toContain("You cannot undo this.");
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
