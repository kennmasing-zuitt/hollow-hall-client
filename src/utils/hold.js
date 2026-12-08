// Pure helpers for the checkout hold (the time-limited reservation).
// The server decides the deadline (`expiresAt`); the browser only counts down to it.

import { tierType } from "../mods/bookings/lib/booking.js";

// Minutes a hold lasts. General admission 20, VIP 30.
export const HOLD_MINUTES = { ga: 20, vip: 30 };

export function holdMinutesFor(tier) {
    return tierType(tier) === "vip" ? HOLD_MINUTES.vip : HOLD_MINUTES.ga;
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
