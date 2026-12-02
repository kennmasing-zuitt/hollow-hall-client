// Mock "server" side of bookings (EBS-11). The browser never decides a booking's status:
// it only reads what is made here, like the real API will do. A pending booking is
// "verified" by the mock server after `confirmAt`, and then reads as confirmed.
//
// Bookings live in this module's memory and are mirrored to sessionStorage
// ("hh-mock-bookings"), so a page reload in dev finds the same booking. This is mock server
// memory only: app code stores nothing. resetBookings() clears both.
//
// TODO(EBS-11): paths, field names and the booking shape are guesses until the backend exists.
import { mockEvents } from "./events.js";
import { inclusionsOf } from "./holds.js";
import { mockUsers } from "./users.js";

const STORAGE_KEY = "hh-mock-bookings";
const PENDING_CONFIRM_MS = 6000;

let bookings = null; // loaded on first use

// What a seeded booking is made from: [ref, event id, tier id, qty, status, payment ref].
const SEEDS = [
    ["HB-260418-0731", "1", "ga", 1, "confirmed", "7731 0418"],
    ["HB-260418-0802", "1", "vip", 2, "confirmed", "7802 0418"],
    ["HB-260418-0915", "2", "ga", 1, "pending", "7915 0418"],
    ["HB-260418-0644", "3", "ga", 1, "failed", "7644 0418"],
];

function paymentRef() {
    const digits = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
    return `${digits.slice(0, 4)} ${digits.slice(4)}`;
}

function build({
    ref,
    userId,
    event,
    tier,
    qty,
    status,
    confirmAt,
    createdAt,
    payRef = paymentRef(),
}) {
    const confirmed = status === "confirmed";
    return {
        ref,
        userId,
        status,
        event: {
            id: event.id,
            title: event.title,
            startsAt: event.startsAt,
            doorsAt: event.doorsAt ?? null,
            venue: event.venue,
        },
        tier: {
            id: tier.id,
            name: tier.name,
            vip: Boolean(tier.vip),
            inclusions: inclusionsOf(tier),
        },
        qty,
        total: tier.price * qty,
        payment: {
            method: "GCash",
            ref: payRef,
            verifiedAt: confirmed ? createdAt : null,
        },
        email: mockUsers.find((u) => u.id === userId)?.email ?? "",
        createdAt,
        confirmAt,
    };
}

function seed() {
    const now = Date.now();
    return SEEDS.map(([ref, eventId, tierId, qty, status, payRef]) => {
        const event = mockEvents.find((e) => e.id === eventId);
        const tier = event.tiers.find((t) => t.id === tierId);
        return build({
            ref,
            userId: mockUsers[0].id,
            event,
            tier,
            qty,
            status,
            payRef,
            // A pending seed starts its clock on the first read (see present()).
            confirmAt: null,
            createdAt: new Date(now - 60 * 1000).toISOString(),
        });
    });
}

function load() {
    if (bookings) return bookings;
    try {
        const stored = sessionStorage.getItem(STORAGE_KEY);
        bookings = stored ? JSON.parse(stored) : seed();
    } catch {
        bookings = seed();
    }
    return bookings;
}

function save() {
    try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(bookings));
    } catch {
        // Memory is enough when web storage is not there.
    }
}

export function resetBookings() {
    bookings = null;
    try {
        sessionStorage.removeItem(STORAGE_KEY);
    } catch {
        // nothing to clear
    }
}

// Forget the in-memory copy only, so the next read comes from sessionStorage.
// A page reload does the same thing. Used by tests.
export function reloadBookingsFromStorage() {
    bookings = null;
}

// The booking as the client sees it: no owner and no server timer. A pending booking is
// confirmed here once its time has passed: this is the mock "server verifies the payment".
function present(booking) {
    if (booking.status === "pending") {
        if (booking.confirmAt === null) {
            booking.confirmAt = Date.now() + PENDING_CONFIRM_MS;
            save();
        } else if (Date.now() >= booking.confirmAt) {
            booking.status = "confirmed";
            booking.payment = { ...booking.payment, verifiedAt: new Date().toISOString() };
            save();
        }
    }
    const rest = { ...booking };
    delete rest.userId;
    delete rest.confirmAt;
    return rest;
}

// GET /bookings/:ref
export function getBooking(ref, user) {
    const booking = load().find((b) => b.ref === ref && b.userId === user.id);
    return booking
        ? [200, { booking: present(booking) }]
        : [404, { message: "Booking not found." }];
}

// Not an endpoint: for tests now and for the payment step (EBS-20) later. Makes a booking
// from a hold. `confirmInMs` is how long a pending booking waits before it reads as confirmed.
// TODO(EBS-20): the payment step creates the booking on the server; this helper goes away.
export function createBooking({
    hold,
    userId,
    status = "pending",
    confirmInMs = PENDING_CONFIRM_MS,
}) {
    const event = mockEvents.find((e) => e.id === hold.event.id);
    const tier = event.tiers.find((t) => t.id === hold.tier.id);
    const now = Date.now();
    const day = new Date(now).toISOString().slice(2, 10).replaceAll("-", "");
    const booking = build({
        ref: `HB-${day}-${String(load().length + 1).padStart(4, "0")}`,
        userId,
        event,
        tier,
        qty: hold.qty,
        status,
        confirmAt: status === "pending" ? now + confirmInMs : null,
        createdAt: new Date(now).toISOString(),
    });
    load().push(booking);
    save();
    return booking;
}
