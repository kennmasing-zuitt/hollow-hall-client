import { describe, expect, it } from "vitest";
import {
    clockOffset,
    formatCountdown,
    HOLD_MINUTES,
    holdMinutesFor,
    isExpired,
    remainingMs,
} from "../src/mods/checkout/lib/hold.js";

describe("holdMinutesFor", () => {
    it("is 20 minutes for general admission and 30 for VIP", () => {
        expect(HOLD_MINUTES).toEqual({ ga: 20, vip: 30 });
        expect(holdMinutesFor({ id: "ga", vip: false })).toBe(20);
        expect(holdMinutesFor({ id: "ga" })).toBe(20);
        expect(holdMinutesFor({ id: "vip", vip: true })).toBe(30);
        expect(holdMinutesFor(null)).toBe(20);
    });

    it("also reads the admin tier type", () => {
        expect(holdMinutesFor({ type: "vip" })).toBe(30);
        expect(holdMinutesFor({ type: "ga" })).toBe(20);
    });
});

describe("formatCountdown", () => {
    it("shows minutes and seconds", () => {
        expect(formatCountdown(19 * 60000 + 45000)).toBe("19:45");
        expect(formatCountdown(20 * 60000)).toBe("20:00");
        expect(formatCountdown(9000)).toBe("00:09");
    });

    it("counts a part second as a whole one, so 00:00 means time is up", () => {
        expect(formatCountdown(1)).toBe("00:01");
        expect(formatCountdown(0)).toBe("00:00");
    });

    it("never shows a negative or bad value", () => {
        expect(formatCountdown(-5000)).toBe("00:00");
        expect(formatCountdown(Number.NaN)).toBe("00:00");
        expect(formatCountdown(undefined)).toBe("00:00");
    });
});

describe("remainingMs and the server clock", () => {
    const expiresAt = "2026-12-01T10:20:00.000Z";
    const at = (iso) => new Date(iso).getTime();

    it("counts to the deadline", () => {
        expect(remainingMs(expiresAt, at("2026-12-01T10:00:00.000Z"))).toBe(20 * 60000);
        expect(remainingMs(expiresAt, at("2026-12-01T10:19:59.000Z"))).toBe(1000);
    });

    it("stops at 0 after the deadline", () => {
        expect(remainingMs(expiresAt, at("2026-12-01T10:30:00.000Z"))).toBe(0);
        expect(isExpired(expiresAt, at("2026-12-01T10:20:00.000Z"))).toBe(true);
        expect(isExpired(expiresAt, at("2026-12-01T10:19:00.000Z"))).toBe(false);
        expect(remainingMs("not a date", 0)).toBe(0);
    });

    it("uses the server clock offset when the browser clock is wrong", () => {
        // The browser is 5 minutes behind the server.
        const browserNow = at("2026-12-01T09:55:00.000Z");
        const offset = clockOffset("2026-12-01T10:00:00.000Z", browserNow);
        expect(offset).toBe(5 * 60000);
        expect(remainingMs(expiresAt, browserNow, offset)).toBe(20 * 60000);
        // Without the offset the countdown would be wrong by 5 minutes.
        expect(remainingMs(expiresAt, browserNow)).toBe(25 * 60000);
    });

    it("has no offset when the server time is missing", () => {
        expect(clockOffset(undefined)).toBe(0);
    });
});
