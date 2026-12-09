// Pure helpers for the checkout hold (the time-limited reservation).
// The server decides the deadline (`expiresAt`); the browser only counts down to it.

import { tierType } from "../../bookings/lib/booking.js";

// Minutes a hold lasts. General admission 20, VIP 30.
export const HOLD_MINUTES = { ga: 20, vip: 30 };

export function holdMinutesFor(tier) {
    return tierType(tier) === "vip" ? HOLD_MINUTES.vip : HOLD_MINUTES.ga;
}

// True when the answer to a write may have been lost: the request got no response (network
// error, timeout) or the server failed (5xx). The write may or may not have happened, so read
// the hold before sending it again. A 4xx is a real answer: the write did not happen.
export function isAmbiguous(error) {
    const status = error?.response?.status;
    if (status === undefined) return true;
    return status >= 500;
}

// The lines of a hold as `[{ tierId, qty }]`, the shape the server takes.
export function linesOfHold(hold) {
    return (hold?.items ?? []).map((item) => ({ tierId: item.tierId, qty: item.qty }));
}

// Same tickets? Order and tiers at 0 do not matter.
export function sameLines(a, b) {
    const total = (lines) => {
        const sums = new Map();
        for (const line of lines ?? []) {
            const qty = Number(line.qty) || 0;
            if (qty > 0) sums.set(line.tierId, (sums.get(line.tierId) ?? 0) + qty);
        }
        return sums;
    };
    const left = total(a);
    const right = total(b);
    return (
        left.size === right.size && [...left].every(([tierId, qty]) => right.get(tierId) === qty)
    );
}

// How far the browser clock is from the server clock, in ms (server minus browser).
// Add it to Date.now() to get server time. 0 when `serverNow` is missing or bad.
export function clockOffset(serverNow, now = Date.now()) {
    const server = new Date(serverNow).getTime();
    return Number.isFinite(server) ? server - now : 0;
}

// Milliseconds left until `expiresAt`, never below 0. `offset` is from clockOffset().
export function remainingMs(expiresAt, now = Date.now(), offset = 0) {
    const end = new Date(expiresAt).getTime();
    if (!Number.isFinite(end)) return 0;
    return Math.max(0, end - (now + offset));
}

export function isExpired(expiresAt, now = Date.now(), offset = 0) {
    return remainingMs(expiresAt, now, offset) <= 0;
}

// 1185000 -> "19:45". Part seconds count as a whole second, so "00:00" means time is up.
export function formatCountdown(ms) {
    const seconds = Math.ceil(Math.max(0, Number(ms) || 0) / 1000);
    const minutes = Math.floor(seconds / 60);
    return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
