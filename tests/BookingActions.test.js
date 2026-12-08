import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import BookingActions from "../src/mods/bookings/components/BookingActions.vue";
import EventDetailPage from "../src/pages/public/EventDetailPage.vue";
import { downloadText } from "../src/lib/download.js";
import { createTestApp, mountAt, resetEnvironment } from "./helpers.js";

vi.mock("../src/lib/download.js", () => ({ downloadText: vi.fn() }));
const notifyOpen = vi.hoisted(() => vi.fn());
vi.mock("../src/lib/notify.js", () => ({ notify: () => ({ open: notifyOpen }) }));

const booking = {
    ref: "HHB-260418-0731",
    event: {
        id: "1",
        title: "WAKAS AT SIMULA",
        acts: ["SB19"],
        startsAt: "2026-04-18T18:00:00+08:00",
        venue: "SMDC Festival Grounds",
    },
};

async function mountActions() {
    const { pinia, router } = await createTestApp();
    return mount(BookingActions, {
        props: { booking },
        global: { plugins: [pinia, router] },
    });
}

afterEach(() => vi.clearAllMocks());

describe("BookingActions", () => {
    it("has a full-width red Download ticket (PDF) button that is disabled: no PDF contract yet", async () => {
        const wrapper = await mountActions();
        const button = wrapper.get("[data-test=download-ticket]");
        expect(button.text()).toBe("Download ticket (PDF)");
        expect(button.classes()).toEqual(expect.arrayContaining(["btn", "btn-primary"]));
        expect(button.attributes("disabled")).toBeDefined();
        expect(button.attributes("aria-disabled")).toBe("true");
        await button.trigger("click");
        expect(notifyOpen).not.toHaveBeenCalled();
    });

    it("saves a calendar file for ADD TO CALENDAR", async () => {
        const wrapper = await mountActions();
        const add = wrapper.findAll(".text-link").find((l) => l.text() === "Add to calendar");
        await add.trigger("click");
        expect(downloadText).toHaveBeenCalledTimes(1);
        const [filename, body, type] = downloadText.mock.calls[0];
        expect(filename).toBe("HHB-260418-0731.ics");
        expect(body).toContain("BEGIN:VCALENDAR");
        expect(type).toMatch(/^text\/calendar/);
    });

    it("links GETTING THERE to the event page, at the Getting here band", async () => {
        const wrapper = await mountActions();
        const there = wrapper.findAll("a.text-link").find((l) => l.text() === "Getting there");
        expect(there.attributes("href")).toBe("/events/1#getting-here");
    });

    it("links GETTING THERE to an event page that opens, for a listed event and a past booking", async () => {
        for (const id of ["1", "past-1"]) {
            resetEnvironment();
            const { pinia, router } = await createTestApp();
            const wrapper = mount(BookingActions, {
                props: { booking: { ...booking, event: { ...booking.event, id } } },
                global: { plugins: [pinia, router] },
            });
            const there = wrapper.findAll("a.text-link").find((l) => l.text() === "Getting there");
            expect(there.attributes("href")).toBe(`/events/${id}#getting-here`);

            // The page behind the link is not "Event not found".
            const page = await mountAt(EventDetailPage, there.attributes("href"));
            await flushPromises();
            expect(page.wrapper.text()).not.toContain("Event not found");
            expect(page.wrapper.find("#getting-here").exists()).toBe(true);
            page.wrapper.unmount();
        }
    });

    it("has CHANGE NAME as the third link, to the account page for now", async () => {
        const wrapper = await mountActions();
        const links = wrapper.findAll(".text-link");
        expect(links.map((l) => l.text())).toEqual([
            "Add to calendar",
            "Getting there",
            "Change name",
        ]);
        expect(links[2].attributes("href")).toBe("/account/profile");
    });
});
