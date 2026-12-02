import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import ConfirmationLinks from "../src/components/confirmation/ConfirmationLinks.vue";
import { downloadText } from "../src/utils/download.js";
import { createTestApp } from "./helpers.js";

vi.mock("../src/utils/download.js", () => ({ downloadText: vi.fn() }));

const booking = {
    ref: "HB-260418-0731",
    event: {
        id: "1",
        title: "WAKAS AT SIMULA",
        acts: ["SB19"],
        startsAt: "2026-04-18T19:00:00+08:00",
        venue: "SMDC Festival Grounds",
    },
};

async function mountLinks() {
    const { pinia, router } = await createTestApp();
    return mount(ConfirmationLinks, {
        props: { booking },
        global: { plugins: [pinia, router] },
    });
}

afterEach(() => vi.clearAllMocks());

describe("ConfirmationLinks", () => {
    it("saves a calendar file for ADD TO CALENDAR", async () => {
        const wrapper = await mountLinks();
        const add = wrapper.findAll(".text-link").find((l) => l.text() === "Add to calendar");
        await add.trigger("click");
        expect(downloadText).toHaveBeenCalledTimes(1);
        const [filename, body, type] = downloadText.mock.calls[0];
        expect(filename).toBe("HB-260418-0731.ics");
        expect(body).toContain("BEGIN:VCALENDAR");
        expect(type).toMatch(/^text\/calendar/);
    });

    it("links GETTING THERE to the event page, at the Getting here band", async () => {
        const wrapper = await mountLinks();
        const there = wrapper.findAll("a.text-link").find((l) => l.text() === "Getting there");
        expect(there.attributes("href")).toBe("/events/1#getting-here");
    });
});
