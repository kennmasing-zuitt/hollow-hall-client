import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import TextLink from "../src/components/ui/TextLink.vue";

describe("TextLink", () => {
    it("renders an anchor with the text and the arrow after it", () => {
        const wrapper = mount(TextLink, {
            props: { href: "/events" },
            slots: { default: "See event" },
        });
        const a = wrapper.get("a.text-link");
        expect(a.attributes("href")).toBe("/events");
        expect(a.text()).toBe("See event");
        expect(a.html().indexOf("See event")).toBeLessThan(a.html().indexOf("text-link__arrow"));
    });

    it("back puts the arrow first", () => {
        const wrapper = mount(TextLink, {
            props: { href: "/my-bookings", back: true },
            slots: { default: "My bookings" },
        });
        const a = wrapper.get("a");
        expect(a.classes()).toContain("text-link--back");
        expect(a.html().indexOf("text-link__arrow")).toBeLessThan(a.html().indexOf("My bookings"));
    });

    it("is a button with no href or route", () => {
        const wrapper = mount(TextLink, { slots: { default: "Edit" } });
        expect(wrapper.get("button.text-link").attributes("type")).toBe("button");
    });

    it("uses a router link when `to` is given", () => {
        const wrapper = mount(TextLink, {
            props: { to: "/events" },
            slots: { default: "Events" },
            global: {
                stubs: { RouterLink: { props: ["to"], template: "<a :href='to'><slot /></a>" } },
            },
        });
        expect(wrapper.get("a").attributes("href")).toBe("/events");
    });
});
