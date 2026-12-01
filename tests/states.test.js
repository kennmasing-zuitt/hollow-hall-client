import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import EmptyState from "../src/components/state/EmptyState.vue";
import ErrorState from "../src/components/state/ErrorState.vue";
import LoadingState from "../src/components/state/LoadingState.vue";

describe("LoadingState", () => {
    it("is a polite status region with a default label", () => {
        const wrapper = mount(LoadingState);
        expect(wrapper.attributes("role")).toBe("status");
        expect(wrapper.attributes("aria-live")).toBe("polite");
        expect(wrapper.text()).toBe("Loading");
    });

    it("accepts a custom label", () => {
        expect(mount(LoadingState, { props: { label: "Loading events" } }).text()).toBe(
            "Loading events",
        );
    });
});

describe("ErrorState", () => {
    it("is an alert and emits retry", async () => {
        const wrapper = mount(ErrorState, {
            props: { title: "Could not load", message: "Try again later.", onRetry: () => {} },
        });
        expect(wrapper.attributes("role")).toBe("alert");
        expect(wrapper.text()).toContain("Could not load");
        const button = wrapper.get("button");
        expect(button.classes()).toContain("btn-outline");
        await button.trigger("click");
        expect(wrapper.emitted("retry")).toHaveLength(1);
    });

    it("hides the retry button when nobody listens", () => {
        const wrapper = mount(ErrorState, { props: { title: "Oops" } });
        expect(wrapper.find("button").exists()).toBe(false);
    });
});

describe("EmptyState", () => {
    it("renders title, message and the action slot", () => {
        const wrapper = mount(EmptyState, {
            props: { title: "No events", message: "Check back soon." },
            slots: { default: '<a href="/">Browse</a>' },
        });
        expect(wrapper.text()).toContain("No events");
        expect(wrapper.text()).toContain("Check back soon.");
        expect(wrapper.get("a").text()).toBe("Browse");
    });

    it("has no action area without a slot", () => {
        const wrapper = mount(EmptyState, { props: { title: "No events" } });
        expect(wrapper.find(".state-action").exists()).toBe(false);
    });
});
