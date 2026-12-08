import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import BookingFacts from "../src/mods/bookings/components/BookingFacts.vue";
import { createBooking } from "../src/mocks/bookings.js";
import { mockUsers } from "../src/mocks/users.js";
import { bookingLine } from "./helpers.js";

const booking = {
    qty: 1,
    items: [bookingLine()],
    event: {
        title: "WAKAS AT SIMULA",
        acts: ["SB19", "Gloc-9"],
        startsAt: "2026-04-18T19:00:00+08:00",
        doorsAt: "2026-04-18T15:00:00+08:00",
    },
};

const values = (props) =>
    mount(BookingFacts, { props: { booking: { ...booking, ...props } } })
        .findAll(".stat-value")
        .map((v) => v.text());

describe("BookingFacts", () => {
    it("shows the Figma sample exactly", () => {
        expect(values({})).toEqual([
            "SB19 · WAKAS AT SIMULA",
            "SAT. APR. 18",
            "15:00 PHT",
            "GA1 × General admission₱2,500 each₱2,500",
        ]);
    });

    it("falls back to the title without acts, and shows type, price and line total", () => {
        const event = { ...booking.event, acts: [] };
        const items = [bookingLine({ tierId: "gold", name: "Gold", qty: 3 })];
        expect(values({ event, items, qty: 3 })).toEqual([
            "WAKAS AT SIMULA",
            "SAT. APR. 18",
            "15:00 PHT",
            "GA3 × Gold₱2,500 each₱7,500",
        ]);
    });
});

describe("mock booking descriptor", () => {
    it("is LN* plus the first act and the first word of the title", () => {
        const made = createBooking({
            hold: { event: { id: "1" }, tier: { id: "ga" }, qty: 1 },
            userId: mockUsers[0].id,
            status: "confirmed",
        });
        expect(made.payment.statementDescriptor).toBe("LN*SB19 WAKAS");
        expect(made.event.acts[0]).toBe("SB19");
    });
});
