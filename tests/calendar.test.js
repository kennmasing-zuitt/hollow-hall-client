import { describe, expect, it } from "vitest";
import { buildIcs } from "../src/mods/bookings/lib/calendar.js";

const event = {
    id: "1",
    title: "WAKAS AT SIMULA",
    acts: ["SB19", "Gloc-9"],
    startsAt: "2026-04-18T19:00:00+08:00",
    venue: "SMDC Festival Grounds, Parañaque",
};

describe("buildIcs", () => {
    const ics = buildIcs(event, "HHB-260418-0731");

    it("is a calendar with one event", () => {
        expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
        expect(ics).toContain("BEGIN:VEVENT\r\n");
        expect(ics).toContain("END:VEVENT\r\nEND:VCALENDAR\r\n");
    });

    it("writes the start in UTC from the +08:00 time", () => {
        expect(ics).toContain("DTSTART:20260418T110000Z\r\n");
        expect(ics).toContain("DTEND:20260418T150000Z\r\n");
    });

    it("escapes commas and names the booking", () => {
        expect(ics).toContain("LOCATION:SMDC Festival Grounds\\, Parañaque\r\n");
        expect(ics).toContain("SUMMARY:SB19 · WAKAS AT SIMULA\r\n");
        expect(ics).toContain("UID:HHB-260418-0731@hollowhall\r\n");
    });

    it("ends with a CRLF and uses no bare line feeds", () => {
        expect(ics.endsWith("\r\n")).toBe(true);
        expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
    });
});
