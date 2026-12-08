import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import AdminBookingsNote from "../src/mods/admin-bookings/components/AdminBookingsNote.vue";

describe("AdminBookingsNote", () => {
    it("shows the reply note and the demo link", () => {
        const wrapper = mount(AdminBookingsNote, {
            props: { text: "NEEDS A REPLY: 1 MESSAGE · 1 SKYBOX ENQUIRY" },
        });
        expect(wrapper.get("[data-test=needs-reply]").text()).toBe(
            "NEEDS A REPLY: 1 MESSAGE · 1 SKYBOX ENQUIRY",
        );
        expect(wrapper.get("[data-test=demo-no-results]").text()).toBe(
            "Demo: search with no results →",
        );
    });

    it("leaves the note out when nothing needs a reply, but keeps the link", () => {
        const wrapper = mount(AdminBookingsNote);
        expect(wrapper.find("[data-test=needs-reply]").exists()).toBe(false);
        expect(wrapper.find("[data-test=demo-no-results]").exists()).toBe(true);
    });

    it("tells the page when the demo link is used", async () => {
        const wrapper = mount(AdminBookingsNote);
        await wrapper.get("[data-test=demo-no-results]").trigger("click");
        expect(wrapper.emitted("demo-no-results")).toHaveLength(1);
    });
});
