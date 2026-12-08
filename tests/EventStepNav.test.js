import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import EventStepNav from "../src/mods/admin-events/components/EventStepNav.vue";

const mounted = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

async function show(props = {}) {
    const stub = { template: "<div />" };
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: "/admin/events", name: "AdminEvents", component: stub },
            { path: "/admin/events/:id/:step", name: "AdminEventEdit", component: stub },
            { path: "/events/:id", name: "EventDetail", component: stub },
        ],
    });
    router.push("/admin/events/a1/tickets");
    await router.isReady();
    const wrapper = mount(EventStepNav, {
        props: {
            eventId: "a1",
            step: "tickets",
            title: "SB19 · Wakas at Simula",
            startsAt: "2026-04-18T18:00:00+08:00",
            status: "on_sale",
            publicId: "1",
            done: { details: true, tickets: false, publish: false },
            ...props,
        },
        global: { plugins: [router] },
    });
    mounted.push(wrapper);
    return wrapper;
}

describe("EventStepNav", () => {
    it("shows the back link, the card, the date line, the green status and PREVIEW", async () => {
        const wrapper = await show();
        expect(wrapper.get(".step-back").text()).toBe("← All events");
        expect(wrapper.get(".step-card-title").text()).toBe("SB19 · Wakas at Simula");
        expect(wrapper.get(".step-card-line").text()).toBe("SAT, APR 18 · 18:00 PHT");
        expect(wrapper.get(".step-card-status").text()).toBe("On sale");
        expect(wrapper.get(".step-card-status").classes()).toContain("is-on_sale");
        const preview = wrapper.get("a.step-preview");
        expect(preview.text()).toBe("Preview →");
        expect(preview.attributes("href")).toBe("/events/1");
    });

    it("a draft without a public page shows PREVIEW as off, not a link", async () => {
        const wrapper = await show({ publicId: "", status: "draft" });
        expect(wrapper.find("a.step-preview").exists()).toBe(false);
        expect(wrapper.get(".step-preview").attributes("aria-disabled")).toBe("true");
    });

    it("lists the three steps and marks the open one", async () => {
        const wrapper = await show();
        const links = wrapper.findAll(".step-link");
        expect(links.map((l) => l.get(".step-label").text())).toEqual([
            "Details",
            "Tickets and VIP tiers",
            "Publish",
        ]);
        expect(links.map((l) => l.attributes("aria-current"))).toEqual([
            undefined,
            "step",
            undefined,
        ]);
        expect(links[1].classes()).toContain("is-active");
    });

    it("shows a tick only on finished steps, in place of the number", async () => {
        const wrapper = await show();
        const links = wrapper.findAll(".step-link");
        expect(links[0].find(".bi-check2").exists()).toBe(true);
        expect(links[0].get(".step-number").text()).toBe("");
        expect(links[1].find(".bi-check2").exists()).toBe(false);
        expect(links[1].get(".step-number").text()).toBe("02");
        expect(links[2].get(".step-number").text()).toBe("03");
        expect(wrapper.findAll(".bi-check2")).toHaveLength(1);
    });

    it("the open step keeps its number even when it is finished", async () => {
        const wrapper = await show({ done: { details: true, tickets: true, publish: false } });
        const links = wrapper.findAll(".step-link");
        expect(links[1].find(".bi-check2").exists()).toBe(false);
        expect(links[1].get(".step-number").text()).toBe("02");
        expect(wrapper.findAll(".bi-check2")).toHaveLength(1);
    });

    it("a finished step after the open one keeps its number, not a tick", async () => {
        const all = { details: true, tickets: true, publish: true };
        const onDetails = await show({ step: "details", done: all });
        expect(onDetails.findAll(".bi-check2")).toHaveLength(0);
        expect(onDetails.findAll(".step-number").map((e) => e.text())).toEqual(["01", "02", "03"]);

        const onTickets = await show({ step: "tickets", done: all });
        expect(onTickets.findAll(".step-link").map((l) => l.find(".bi-check2").exists())).toEqual([
            true,
            false,
            false,
        ]);
        expect(onTickets.findAll(".step-number").map((e) => e.text())).toEqual(["", "02", "03"]);

        const onPublish = await show({ step: "publish", done: all });
        expect(onPublish.findAll(".step-link").map((l) => l.find(".bi-check2").exists())).toEqual([
            true,
            true,
            false,
        ]);
    });

    it("has the short words for the small-screen tick strip and no Cancel event button", async () => {
        const wrapper = await show({ step: "publish", done: { details: true, tickets: true } });
        expect(wrapper.findAll(".step-short").map((e) => e.text())).toEqual([
            "Details",
            "Tickets",
            "Publish",
        ]);
        expect(wrapper.findAll(".bi-check2")).toHaveLength(2);
        expect(wrapper.findAll("button")).toHaveLength(0);
        expect(wrapper.text()).not.toMatch(/cancel event/i);
    });
});
