// Mock "server" side of the checkout holds (EBS-10). The browser never works out the
// deadline or the total: they are made here, like the real API will do.
//
// Holds live in this module's memory and are mirrored to sessionStorage ("hh-mock-holds"),
// so a page reload in dev still finds them, like a real server would. This is mock server
// memory only: app code stores nothing. resetHolds() clears both.
//
// TODO(EBS-10): paths, field names and the hold shape are guesses until the backend exists.
import { isSelectable, MAX_QTY, MIN_QTY, tierType } from "../utils/booking.js";
import { holdMinutesFor } from "../utils/hold.js";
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

// The hold as the client sees it: no owner, and "expired" once the deadline has passed.
function present(hold) {
    const rest = { ...hold };
    delete rest.userId;
    const expired = hold.status === "active" && Date.now() >= new Date(hold.expiresAt).getTime();
    return {
        ...rest,
        status: expired ? "expired" : hold.status,
        serverNow: new Date().toISOString(),
    };
}

const find = (id, user) => load().find((h) => h.id === id && h.userId === user.id) ?? null;

// For the payment mock (EBS-20). A "paid" hold never reads as expired: only an active one does.
export const findHold = find;

// "active", "expired", "released" or "paid", as the client sees it now.
export const holdStatus = (hold) => present(hold).status;

export function markHoldPaid(hold) {
    hold.status = "paid";
    save();
}

// POST /holds { eventId, tierId, qty }
export function createHold(body, user) {
    const event = mockEvents.find((e) => e.id === String(body?.eventId ?? ""));
    if (!event) return [404, { message: "Event not found." }];

    const tier = event.tiers.find((t) => t.id === String(body?.tierId ?? ""));
    if (!tier || event.soldOut || event.status === "cancelled" || !isSelectable(tier)) {
        return [409, { message: "Those tickets are not available any more." }];
    }

    const qty = Number(body?.qty);
    const most = Number.isFinite(tier.remaining) ? Math.min(MAX_QTY, tier.remaining) : MAX_QTY;
    if (!Number.isInteger(qty) || qty < MIN_QTY || qty > most) {
        return [
            422,
            {
                message: `Choose between ${MIN_QTY} and ${most} tickets.`,
                errors: { qty: "Invalid quantity." },
            },
        ];
    }

    const holdMinutes = holdMinutesFor(tier);
    const total = tier.price * qty;
    const hold = {
        id: newId(),
        userId: user.id,
        eventId: event.id,
        tierId: tier.id,
        qty,
        status: "active",
        expiresAt: new Date(Date.now() + holdMinutes * MINUTE_MS).toISOString(),
        holdMinutes,
        event: { id: event.id, title: event.title, startsAt: event.startsAt, venue: event.venue },
        tier: {
            id: tier.id,
            name: tier.name,
            type: tierType(tier),
            vip: tierType(tier) === "vip",
            inclusions: inclusionsOf(tier),
        },
        lines: [
            { label: `${qty} × ${tier.name}`, amount: total },
            { label: "Delivery · e-ticket", amount: 0 },
        ],
        total,
        purchaser: { name: user.name, email: user.email, mobile: user.mobile ?? "" },
    };
    load().push(hold);
    save();
    return [201, { hold: present(hold) }];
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
    if (present(hold).status === "active") {
        hold.status = "released";
        save();
    }
    return [204, null];
}
