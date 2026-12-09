// Mock "server" side of the checkout holds (EBS-10, contract of hollow-hall-server v1.3.0). The
// browser never works out the deadline or the total: they are made here, like the real API does.
//
// Holds live in this module's memory and are mirrored to sessionStorage ("hh-mock-holds"),
// so a page reload in dev still finds them, like a real server would. This is mock server
// memory only: app code stores nothing. resetHolds() clears both.
import { isSelectable, MIN_QTY, ORDER_MAX, tierType } from "../mods/bookings/lib/booking.js";
import { holdMinutesFor } from "../mods/checkout/lib/hold.js";
import { mockEvents } from "./events.js";

const STORAGE_KEY = "hh-mock-holds";
const MINUTE_MS = 60 * 1000;

let holds = null; // loaded on first use

function load() {
    if (holds) return holds;
    try {
        holds = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]");
    } catch {
        holds = [];
    }
    return holds;
}

function save() {
    try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(holds));
    } catch {
        // Memory is enough when web storage is not there.
    }
}

export function resetHolds() {
    holds = [];
    try {
        sessionStorage.removeItem(STORAGE_KEY);
    } catch {
        // nothing to clear
    }
}

const newId = () =>
    `hold_${(globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36)).slice(0, 8)}`;

// What a tier gives you. VIP: its benefits plus general admission.
export function inclusionsOf(tier) {
    if (tier.inclusions) return tier.inclusions;
    if (tierType(tier) !== "vip") return [];
    return [
        ...(tier.benefits ?? []),
        ...(tier.includesAdmission === false ? [] : ["General admission included"]),
    ];
}

// The event as the checkout page needs it: the tiers (with what is left now), the acts and the
// gates time, so the page can show the ticket rows without a second request.
function eventOf(hold) {
    const live = mockEvents.find((e) => e.id === hold.eventId);
    return {
        ...hold.event,
        acts: live?.acts ?? [],
        doorsAt: live?.doorsAt ?? null,
        tiers: (live?.tiers ?? []).map((tier) => ({ ...tier })),
    };
}

// The hold as the client sees it: no owner, no idempotency key, and "expired" once the deadline
// has passed.
function present(hold) {
    const rest = { ...hold };
    delete rest.userId;
    delete rest.idempotencyKey;
    const expired = hold.status === "active" && Date.now() >= new Date(hold.expiresAt).getTime();
    return {
        ...rest,
        event: eventOf(hold),
        status: expired ? "expired" : hold.status,
        serverNow: new Date().toISOString(),
    };
}

const find = (id, user) => load().find((h) => h.id === id && h.userId === user.id) ?? null;

// For the payment mock (EBS-20). A "paid" hold never reads as expired: only an active one does.
export const findHold = find;

// "active", "expired", "released" or "paid", as the client sees it now.
export const holdStatus = (hold) => present(hold).status;

// The payment mock says whether a payment of a hold is in flight. Registered by mocks/payments.js
// (it imports this file, never the other way round).
let paymentLease = () => false;
export function setPaymentLease(check) {
    paymentLease = check;
}

export function markHoldPaid(hold) {
    hold.status = "paid";
    save();
}

// The lines of a request: `lines: [{ tierId, qty }]`, or the older `tierId` and `qty`.
function linesOf(body) {
    if (Array.isArray(body?.lines)) return body.lines;
    return [{ tierId: body?.tierId, qty: body?.qty }];
}

// The server sends the same sentence as the message and as `errors.qty`.
const tooMany = (most) => {
    const message = `Choose between ${MIN_QTY} and ${most} tickets.`;
    return { message, errors: { qty: message } };
};

// Checks the lines against the event and works out the hold's items and total. The same tier
// twice is added together. Quantity 0 drops a line, but at least one ticket must stay (the
// server answers 422 and the client DELETEs the hold to give everything back).
// Returns [status, body] on a problem, else { items, total, tiers }.
function priceLines(event, rawLines) {
    const wanted = new Map();
    for (const raw of rawLines) {
        const tierId = String(raw?.tierId ?? "");
        const qty = Number(raw?.qty);
        if (!Number.isInteger(qty) || qty < 0) return [422, tooMany(ORDER_MAX)];
        if (qty > 0 || !wanted.has(tierId)) wanted.set(tierId, (wanted.get(tierId) ?? 0) + qty);
    }

    const tiers = [];
    const items = [];
    let count = 0;
    let total = 0;
    for (const [tierId, qty] of wanted) {
        const tier = event.tiers.find((t) => t.id === tierId);
        if (!tier || event.soldOut || event.status === "cancelled" || !isSelectable(tier)) {
            return [409, { message: "Those tickets are not available any more." }];
        }
        if (qty === 0) continue;
        const most = Number.isFinite(tier.remaining)
            ? Math.min(ORDER_MAX, tier.remaining)
            : ORDER_MAX;
        if (qty > most) return [422, tooMany(most)];
        count += qty;
        total += tier.price * qty;
        tiers.push(tier);
        items.push({ tierId: tier.id, name: tier.name, qty });
    }
    if (count > ORDER_MAX) return [422, tooMany(ORDER_MAX)];
    if (count === 0) return [422, tooMany(ORDER_MAX)];
    return { items, total, tiers, count };
}

// What the hold holds, in the shape the client reads: `items`, the summary `lines`, `total`,
// and `tier` / `qty` (the first tier and all the tickets) for the pages that read one tier.
function fill(hold, priced, event) {
    const first = priced.tiers[0];
    hold.items = priced.items;
    hold.qty = priced.count;
    hold.total = priced.total;
    hold.lines = [
        ...priced.items.map((item) => ({
            label: `${item.qty} × ${item.name}`,
            amount: item.qty * event.tiers.find((t) => t.id === item.tierId).price,
        })),
        ...(priced.items.length ? [{ label: "Delivery · e-ticket", amount: 0 }] : []),
    ];
    if (first) {
        hold.tierId = first.id;
        hold.tier = {
            id: first.id,
            name: first.name,
            type: tierType(first),
            vip: tierType(first) === "vip",
            inclusions: inclusionsOf(first),
        };
    }
}

// The Idempotency-Key header is optional; a blank or over-long one is 422 (not ignored).
const KEY_MESSAGE = "Use 1 to 100 characters.";

// POST /holds { eventId, lines: [{ tierId, qty }] }  (or { eventId, tierId, qty })
// A repeated Idempotency-Key from the same user answers 200 with the hold made the first time.
export function createHold(body, user, key) {
    if (key !== undefined && key !== null) {
        const text = String(key).trim();
        if (!text || text.length > 100) {
            return [
                422,
                {
                    message: "Check the highlighted fields.",
                    errors: { "Idempotency-Key": KEY_MESSAGE },
                },
            ];
        }
        const same = load().find((h) => h.userId === user.id && h.idempotencyKey === text);
        if (same) return [200, { hold: present(same) }];
        key = text;
    }
    const event = mockEvents.find((e) => e.id === String(body?.eventId ?? ""));
    if (!event) return [404, { message: "Event not found." }];

    const priced = priceLines(event, linesOf(body));
    if (Array.isArray(priced)) return priced;

    // The hold runs for the longest time any chosen tier needs (VIP 30 minutes).
    const holdMinutes = Math.max(...priced.tiers.map(holdMinutesFor));
    const hold = {
        id: newId(),
        userId: user.id,
        eventId: event.id,
        status: "active",
        expiresAt: new Date(Date.now() + holdMinutes * MINUTE_MS).toISOString(),
        holdMinutes,
        event: { id: event.id, title: event.title, startsAt: event.startsAt, venue: event.venue },
        // The mobile is the profile's, as stored (+639XXXXXXXXX); left out when there is none.
        purchaser: {
            name: user.name,
            email: user.email,
            ...(user.mobile ? { mobile: user.mobile } : {}),
        },
        ...(key ? { idempotencyKey: key } : {}),
    };
    fill(hold, priced, event);
    load().push(hold);
    save();
    return [201, { hold: present(hold) }];
}

// PUT /holds/:id { lines: [{ tierId, qty }] }
// Changes the tickets and works out the total again. The deadline stays: changing the number of
// tickets does not give more time. At least one ticket must stay (422 otherwise, as the server).
export function updateHold(id, body, user) {
    const hold = find(id, user);
    if (!hold) return [404, { message: "Hold not found." }];
    if (present(hold).status !== "active") {
        return [410, { message: "This hold has ended." }];
    }
    // The amount of a payment in flight is fixed: the tickets cannot change under it (3A lease).
    if (paymentLease(hold.id)) {
        return [409, { message: "A payment for this hold is in progress." }];
    }
    const event = mockEvents.find((e) => e.id === hold.eventId);
    const priced = priceLines(event, linesOf(body));
    if (Array.isArray(priced)) return priced;
    fill(hold, priced, event);
    save();
    return [200, { hold: present(hold) }];
}

// GET /holds/:id
export function getHold(id, user) {
    const hold = find(id, user);
    return hold ? [200, { hold: present(hold) }] : [404, { message: "Hold not found." }];
}

// DELETE /holds/:id
export function releaseHold(id, user) {
    const hold = find(id, user);
    if (!hold) return [404, { message: "Hold not found." }];
    // As the server: an overdue hold ends as "expired" (not "released"), and deleting twice is safe.
    if (hold.status === "active") {
        hold.status = present(hold).status === "expired" ? "expired" : "released";
        save();
    }
    return [204, null];
}
