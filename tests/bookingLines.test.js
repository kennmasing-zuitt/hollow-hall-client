import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import BookingLines from "../src/mods/bookings/components/BookingLines.vue";
import BookingOrder from "../src/mods/bookings/components/BookingOrder.vue";
import BookingFacts from "../src/mods/bookings/components/BookingFacts.vue";
import BookingRow from "../src/mods/bookings/components/BookingRow.vue";
import BookingTicket from "../src/mods/bookings/components/BookingTicket.vue";
import CancelBookingDialog from "../src/mods/bookings/components/CancelBookingDialog.vue";
import {
    bookingLines,
    hasVip,
    lineInclusions,
    linesText,
    vipLines,
} from "../src/mods/bookings/lib/lines.js";
import { bookingLine, createTestApp } from "./helpers.js";

const GA = bookingLine({ tierId: "t-ga", name: "General admission", qty: 2, unitPrice: 2500 });
const GOLD = bookingLine({
    tierId: "t-gold",
    name: "Gold",
    type: "vip",
    qty: 1,
    unitPrice: 9000,
    inclusions: ["Front pit", "Lounge"],
});
const SKY = bookingLine({ tierId: "t-sky", name: "Skybox", type: "vip", qty: 3, unitPrice: 4000 });

const base = {
    ref: "HHB-261209-0007",
    status: "confirmed",
    event: {
        id: "e1",
        title: "WAKAS AT SIMULA",
        acts: ["SB19"],
        venue: "Main Hall",
        startsAt: "2026-12-20T19:00:00+08:00",
        doorsAt: "2026-12-20T17:00:00+08:00",
    },
    qty: 6,
    total: 2 * 2500 + 9000 + 3 * 4000,
    payment: { method: "GCash", ref: "HHP-261209-0003", verifiedAt: "2026-12-09T10:00:00+08:00" },
    name: "Kenneth Masing",
    refund: null,
};
// No `tier` alias at all: the pages must work from `items` alone.
const three = { ...base, items: [GA, GOLD, SKY] };
const one = { ...base, qty: 2, total: 5000, items: [GA] };

const mountWith = async (component, props) => {
    const { pinia, router } = await createTestApp();
    return mount(component, { props, global: { plugins: [pinia, router] } });
};

describe("lines helpers", () => {
    it("reads one line or three from items, in the order sent, and never from `tier`", () => {
        expect(bookingLines(one)).toEqual([GA]);
        expect(bookingLines(three).map((l) => l.tierId)).toEqual(["t-ga", "t-gold", "t-sky"]);
        expect(bookingLines({ tier: { name: "Old" }, qty: 1 })).toEqual([]);
        expect(bookingLines(null)).toEqual([]);
        expect(bookingLines(three)).not.toBe(three.items);
    });

    it("finds VIP lines for the brass style and the inclusions blocks", () => {
        expect(hasVip(one)).toBe(false);
        expect(hasVip(three)).toBe(true);
        expect(vipLines(three).map((l) => l.name)).toEqual(["Gold", "Skybox"]);
        expect(vipLines(one)).toEqual([]);
    });

    it("gives the inclusions of a line as an array, always", () => {
        expect(lineInclusions(GOLD)).toEqual(["Front pit", "Lounge"]);
        expect(lineInclusions({})).toEqual([]);
        expect(lineInclusions(undefined)).toEqual([]);
    });

    it("writes the lines as one sentence part and a short name for the stat block", () => {
        expect(linesText(one)).toBe("2 × General admission");
        expect(linesText(three)).toBe("2 × General admission, 1 × Gold, 3 × Skybox");
    });
});

describe("BookingLines", () => {
    it("shows one row per tier with type, quantity, unit price and line total", async () => {
        const wrapper = await mountWith(BookingLines, { booking: three });
        const rows = wrapper.findAll("[data-test=booking-line]");
        expect(rows).toHaveLength(3);
        expect(rows.map((row) => row.text())).toEqual([
            "GA2 × General admission₱2,500 each₱5,000",
            "VIP1 × Gold₱9,000 each₱9,000",
            "VIP3 × Skybox₱4,000 each₱12,000",
        ]);
        // The booking total belongs to the page, once: not to the lines.
        expect(wrapper.text()).not.toContain("₱26,000");
    });

    it("shows the same facts when compact (a layout change only)", async () => {
        const wrapper = await mountWith(BookingLines, { booking: three, compact: true });
        expect(wrapper.findAll("[data-test=booking-line]").map((row) => row.text())).toEqual([
            "GA2 × General admission₱2,500 each₱5,000",
            "VIP1 × Gold₱9,000 each₱9,000",
            "VIP3 × Skybox₱4,000 each₱12,000",
        ]);
    });
});

describe("the booking pages with three tiers and no `tier` alias", () => {
    it("Order: one row per tier, the total once, a VIP block per VIP line", async () => {
        const wrapper = await mountWith(BookingOrder, { booking: three });
        expect(wrapper.findAll("[data-test=booking-line]")).toHaveLength(3);
        expect(wrapper.findAll("[data-test=booking-amount]")).toHaveLength(1);
        expect(wrapper.get("[data-test=booking-amount]").text()).toMatch(/^₱26,000 · GCash/);
        expect(wrapper.text().split("₱26,000")).toHaveLength(2);
        const blocks = wrapper.findAll("[data-test=vip-inclusions]");
        expect(blocks.map((b) => b.get(".vip-label").text())).toEqual([
            "VIP · Gold",
            "VIP · Skybox",
        ]);
        expect(blocks[0].text()).toContain("Front pit");
    });

    it("Order: no VIP block for general admission only", async () => {
        const wrapper = await mountWith(BookingOrder, { booking: one });
        expect(wrapper.findAll("[data-test=booking-line]")).toHaveLength(1);
        expect(wrapper.find("[data-test=vip-inclusions]").exists()).toBe(false);
    });

    it("Facts: every tier in the Tickets block with type, unit price and line total", async () => {
        const wrapper = await mountWith(BookingFacts, { booking: three });
        const tickets = wrapper.findAll(".stat-block").find((b) => b.text().startsWith("Tickets"));
        expect(tickets.findAll("[data-test=booking-line]")).toHaveLength(3);
        expect(tickets.findAll("[data-test=booking-line-unit]")).toHaveLength(3);
        expect(tickets.findAll("[data-test=booking-line-total]").map((t) => t.text())).toEqual([
            "₱5,000",
            "₱9,000",
            "₱12,000",
        ]);
        expect(tickets.text()).toContain("VIP");
    });

    it("Row: one line per tier under the venue, the total once", async () => {
        const wrapper = await mountWith(BookingRow, { booking: three });
        expect(wrapper.findAll("[data-test=booking-line]").map((p) => p.text())).toEqual([
            "GA2 × General admission₱2,500 each₱5,000",
            "VIP1 × Gold₱9,000 each₱9,000",
            "VIP3 × Skybox₱4,000 each₱12,000",
        ]);
        expect(wrapper.text().split("₱26,000")).toHaveLength(2);
    });

    it("Ticket: brass for any VIP line, none for general admission", async () => {
        expect((await mountWith(BookingTicket, { booking: three })).classes()).toContain(
            "vip-line",
        );
        expect((await mountWith(BookingTicket, { booking: one })).classes()).not.toContain(
            "vip-line",
        );
    });

    it("Cancel dialog: names every tier", async () => {
        const wrapper = await mountWith(CancelBookingDialog, { booking: three });
        expect(wrapper.get("#cancel-booking-copy").text()).toContain(
            "2 × General admission, 1 × Gold, 3 × Skybox.",
        );
    });
});

describe("the QR code on the ticket", () => {
    const code = "HHB1:HHB-261209-0007.K7M2QX";

    it("draws the payload as the server sent it, only for a confirmed booking", async () => {
        const shown = await mountWith(BookingTicket, { booking: { ...one, qrCode: code } });
        expect(shown.get("[data-test=booking-qr]").attributes("data-payload")).toBe(code);
    });

    it("shows no code when it is missing, pending, failed or cancelled", async () => {
        for (const booking of [
            one,
            { ...one, status: "pending", qrCode: code },
            { ...one, status: "failed", qrCode: code },
            { ...one, status: "cancelled", qrCode: code },
        ]) {
            const wrapper = await mountWith(BookingTicket, { booking });
            expect(wrapper.find("[data-test=booking-qr]").exists()).toBe(false);
        }
    });
});
