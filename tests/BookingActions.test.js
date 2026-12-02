import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import BookingActions from "../src/components/bookings/BookingActions.vue";
import { downloadText } from "../src/utils/download.js";
import { createTestApp } from "./helpers.js";

vi.mock("../src/utils/download.js", () => ({ downloadText: vi.fn() }));
const notifyOpen = vi.hoisted(() => vi.fn());
vi.mock("../src/notify.js", () => ({ notify: () => ({ open: notifyOpen }) }));

const booking = {
    ref: "HB-260418-0731",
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
    it("has a full-width red Download ticket (PDF) button that says PDFs are coming soon", async () => {
        const wrapper = await mountActions();
        const button = wrapper.get("[data-test=download-ticket]");
        expect(button.text()).toBe("Download ticket (PDF)");
        expect(button.classes()).toEqual(expect.arrayContaining(["btn", "btn-primary"]));
        await button.trigger("click");
        expect(notifyOpen).toHaveBeenCalledWith({
            type: "info",
            message: "PDF tickets are coming soon",
        });
    });

    it("saves a calendar file for ADD TO CALENDAR", async () => {
        const wrapper = await mountActions();
        const add = wrapper.findAll(".text-link").find((l) => l.text() === "Add to calendar");
        await add.trigger("click");
        expect(downloadText).toHaveBeenCalledTimes(1);
        const [filename, body, type] = downloadText.mock.calls[0];
        expect(filename).toBe("HB-260418-0731.ics");
        expect(body).toContain("BEGIN:VCALENDAR");
        expect(type).toMatch(/^text\/calendar/);
    });

    it("links GETTING THERE to the event page, at the Getting here band", async () => {
        const wrapper = await mountActions();
        const there = wrapper.findAll("a.text-link").find((l) => l.text() === "Getting there");
        expect(there.attributes("href")).toBe("/events/1#getting-here");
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
