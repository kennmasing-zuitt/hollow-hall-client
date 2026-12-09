// Mock "server" side of bookings (EBS-11). The browser never decides a booking's status:
// it only reads what is made here, like the real API will do. A pending booking is
// "verified" by the mock server after `confirmAt`, and then reads as confirmed.
//
// Bookings live in this module's memory and are mirrored to sessionStorage
// ("hh-mock-bookings"), so a page reload in dev finds the same booking. This is mock server
// memory only: app code stores nothing. resetBookings() clears both.
//
// Shape and rules follow hollow-hall-server v1.3.0 (src/mods/bookings/rest/v1): `items` has one line
// per tier bought, references are HHB-<Manila YYMMDD>-<NNNN>, `qrCode` (HHB1:<ref>.<secret>) is on
// the detail of a confirmed booking for its owner only, and the list is paged.
import { tierType } from "../mods/bookings/lib/booking.js";
import { daysFromNow, mockEvents } from "./events.js";
import { inclusionsOf } from "./holds.js";
import { nextRef } from "./refs.js";
import { mockUsers } from "./users.js";

const STORAGE_KEY = "hh-mock-bookings";
const PENDING_CONFIRM_MS = 6000;
const REFUND_MS = 5000; // a pending refund settles on a read after this long
const CANCEL_CUTOFF_MS = 24 * 3600000; // whole-booking cancel closes 24 h before the start
const EMAIL_MS = 2000; // a queued confirmation email reads as sent after this long
const REF_PATTERN = /^HHB-\d{6}-\d{4,}$/;
// The server's private code characters: six of these (no 0, 1, I, L, O, U).
const SECRET_CHARS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const LIST_DEFAULT_LIMIT = 50;
const LIST_MAX_LIMIT = 100;

let bookings = null; // loaded on first use

const guest = (name, email) => ({ name, email });

// Mock server only: the private part of a booking's QR code, made when it becomes confirmed.
function makeSecret() {
    const bytes = new Uint8Array(6);
    if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
    else bytes.forEach((_, i) => (bytes[i] = Math.floor(Math.random() * 256)));
    return Array.from(bytes, (byte) => SECRET_CHARS[byte % SECRET_CHARS.length]).join("");
}

// A seeded booking's code, made from its reference so a page reload shows the same one.
function seedSecret(ref) {
    let hash = 2166136261;
    let out = "";
    for (let i = 0; i < 6; i += 1) {
        for (const char of `${ref}:${i}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
        out += SECRET_CHARS[(hash >>> 0) % SECRET_CHARS.length];
    }
    return out;
}

// One tier line of a booking, as the server sends it (prices in pesos).
function lineOf(tier, qty) {
    return {
        tierId: tier.id,
        name: tier.name,
        type: tierType(tier),
        qty,
        unitPrice: tier.price,
        lineTotal: tier.price * qty,
        inclusions: inclusionsOf(tier),
    };
}

// Past shows for the My bookings seed (EBS-12). They are not in mockEvents, so the Events
// list and Home do not change.
const PAST_EVENTS = [
    {
        id: "past-1",
        title: "Midnight Static",
        venue: "Hollow Hall Main Stage",
        startsAt: daysFromNow(-12, "20:00"),
        doorsAt: daysFromNow(-12, "18:30"),
        tiers: [{ id: "ga", name: "General admission", price: 1800, inclusions: [] }],
    },
    {
        id: "past-2",
        title: "Glass Choir",
        venue: "Hollow Hall Club Room",
        startsAt: daysFromNow(-40, "19:00"),
        doorsAt: daysFromNow(-40, "18:00"),
        tiers: [{ id: "vip", name: "VIP", vip: true, price: 4200, inclusions: [] }],
    },
];

// Events that only exist for a booking (not listed in Events or Home). GET /events/:id still
// opens them, so Getting there on a booking works for these too.
export const bookingOnlyEvents = [...PAST_EVENTS];

// What a seeded booking is made from:
// [ref, event id, tier id, qty, status, payment ref, buyer, days ago].
// `buyer` is a mock user index, or { name, email } for a guest buyer (EBS-15): a guest gets the
// user id "guest-<n>", which never matches a real account, so My bookings does not change.
// `days ago` (optional) sets when the booking was made, for the organiser list and its filters.
const SEEDS = [
    ["HHB-260418-0731", "1", "ga", 1, "confirmed", "7731 0418", 0],
    [
        "HHB-260418-0802",
        "1",
        "vip",
        2,
        "confirmed",
        "7802 0418",
        guest("Rico Mendoza", "rico.mendoza@example.com"),
    ],
    ["HHB-260418-0915", "2", "ga", 1, "pending", "7915 0418", 0],
    ["HHB-260418-0644", "3", "ga", 1, "failed", "7644 0418", 0],
    // Past, cancelled, and one that belongs to the admin (must never show for the first user).
    ["HHB-251120-0210", "past-1", "ga", 2, "confirmed", "7210 1120", 0],
    // Glass Choir belongs to a guest buyer, so the first user has one past show (Figma 51-1211).
    [
        "HHB-251023-0377",
        "past-2",
        "vip",
        1,
        "confirmed",
        "7377 1023",
        guest("Mia Roque", "mia.roque@example.com"),
        0,
    ],
    [
        "HHB-260418-0520",
        "4",
        "ga",
        1,
        "cancelled",
        "7520 0418",
        guest("Tina Aquino", "tina.aquino@example.com"),
    ],
    ["HHB-260418-0999", "6", "ga", 1, "confirmed", "7999 0418", 1],
    // Cancel and refund seeds (EBS-22), now for guest buyers so the first user keeps the Figma sample;
    // tests hand them over with bookFor() in tests/helpers.js. Event 2 starts in 3 days, so the
    // first one can still be cancelled; event 1 (the first seeds above) starts today, so it cannot.
    // The second and third are cancelled with a refund that failed and one still pending.
    [
        "HHB-260418-0610",
        "2",
        "ga",
        2,
        "confirmed",
        "7610 0418",
        guest("Nina Bautista", "nina.bautista@example.com"),
        0.01,
    ],
    [
        "HHB-260418-0611",
        "4",
        "ga",
        1,
        "cancelled",
        "7611 0418",
        guest("Gabe Flores", "gabe.flores@example.com"),
        0.02,
    ],
    [
        "HHB-260418-0612",
        "5",
        "ga",
        1,
        "cancelled",
        "7612 0418",
        guest("Lia Ocampo", "lia.ocampo@example.com"),
        0.03,
    ],
    // Guest buyers for the organiser Bookings page (EBS-15). Booked from today to 45 days ago.
    [
        "HHB-261202-1204",
        "1",
        "vip",
        2,
        "confirmed",
        "1204 1202",
        guest("Andrea Santos", "andrea.s@example.com"),
        0.04,
    ],
    [
        "HHB-261202-1189",
        "2",
        "ga",
        4,
        "confirmed",
        "1189 1202",
        guest("Miguel Reyes", "mreyes@example.com"),
        0.1,
    ],
    [
        "HHB-261202-1177",
        "1",
        "ga",
        1,
        "pending",
        "1177 1202",
        guest("Paolo Lim", "paolo.lim@example.com"),
        0.15,
    ],
    [
        "HHB-261201-1102",
        "4",
        "ga",
        2,
        "confirmed",
        "1102 1201",
        guest("Bea Cruz", "bea.cruz@example.com"),
        1.2,
    ],
    [
        "HHB-261201-1096",
        "3",
        "vip",
        1,
        "failed",
        "1096 1201",
        guest("Carlo Dizon", "carlo.dizon@example.com"),
        1.5,
    ],
    [
        "HHB-261130-1051",
        "5",
        "ga",
        3,
        "confirmed",
        "1051 1130",
        guest("Lea Navarro", "lea.navarro@example.com"),
        2.3,
    ],
    [
        "HHB-261129-1020",
        "2",
        "vip",
        2,
        "cancelled",
        "1020 1129",
        guest("Joel Tan", "joel.tan@example.com"),
        3.4,
    ],
    [
        "HHB-261128-0987",
        "6",
        "vip",
        1,
        "confirmed",
        "0987 1128",
        guest("Mika Villanueva", "mika.v@example.com"),
        4.5,
    ],
    [
        "HHB-261126-0944",
        "1",
        "ga",
        2,
        "confirmed",
        "0944 1126",
        guest("Rico Bautista", "rico.b@example.com"),
        6.1,
    ],
    [
        "HHB-261124-0902",
        "3",
        "ga",
        2,
        "pending",
        "0902 1124",
        guest("Tina Garcia", "tina.garcia@example.com"),
        8.2,
    ],
    [
        "HHB-261121-0855",
        "4",
        "ga",
        1,
        "failed",
        "0855 1121",
        guest("Noel Aquino", "noel.aquino@example.com"),
        11.4,
    ],
    [
        "HHB-261117-0801",
        "2",
        "ga",
        2,
        "confirmed",
        "0801 1117",
        guest("Grace Ong", "grace.ong@example.com"),
        15.3,
    ],
    [
        "HHB-261112-0766",
        "past-1",
        "ga",
        1,
        "confirmed",
        "0766 1112",
        guest("Dan Mercado", "dan.mercado@example.com"),
        20.5,
    ],
    [
        "HHB-261106-0712",
        "5",
        "ga",
        2,
        "cancelled",
        "0712 1106",
        guest("Faye Castillo", "faye.c@example.com"),
        26.2,
    ],
    [
        "HHB-261029-0650",
        "1",
        "vip",
        1,
        "confirmed",
        "0650 1029",
        guest("Ivan Salazar", "ivan.salazar@example.com"),
        33.6,
    ],
    [
        "HHB-261018-0603",
        "past-2",
        "vip",
        2,
        "confirmed",
        "0603 1018",
        guest("Hanna Lopez", "hanna.lopez@example.com"),
        45,
    ],
    // Cancelled bookings for the organiser Refunds page (EBS-23): the other refund reasons.
    // See SEED_REFUNDS for how each refund reads.
    [
        "HHB-261127-1033",
        "4",
        "ga",
        2,
        "cancelled",
        "1033 1127",
        guest("Rhea Bondoc", "rhea.bondoc@example.com"),
        5,
    ],
    [
        "HHB-261123-0921",
        "5",
        "ga",
        1,
        "cancelled",
        "0921 1123",
        guest("Ken Ramos", "ken.ramos@example.com"),
        9,
    ],
    [
        "HHB-261120-0868",
        "3",
        "ga",
        2,
        "cancelled",
        "0868 1120",
        guest("Sofia Lacson", "sofia.lacson@example.com"),
        12,
    ],
    [
        "HHB-261114-0779",
        "6",
        "ga",
        1,
        "cancelled",
        "0779 1114",
        guest("Luis Pangilinan", "luis.p@example.com"),
        18,
    ],
];

// How a cancelled seed's refund reads: { status, reason }. Any cancelled seed not listed here is
// refunded, and the reason is buyer_cancel. A pending seed starts its clock on the first read,
// like a pending booking does. The event_cancelled and late_payment ones (EBS-23) stand in for
// flows that are not built yet.
const SEED_REFUNDS = {
    "HHB-260418-0611": { status: "failed" },
    "HHB-260418-0612": { status: "pending" },
    "HHB-261127-1033": { status: "refunded", reason: "event_cancelled" },
    "HHB-261123-0921": { status: "failed", reason: "event_cancelled" },
    "HHB-261120-0868": { status: "pending", reason: "late_payment" },
    "HHB-261114-0779": { status: "failed", reason: "late_payment" },
};

// A seeded booking that was paid on a set day (month-day), in the year of its event: the Figma
// sample reads "Apr 1" on the details page. Only the payment date; `createdAt` is not touched.
const SEED_PAID_ON = { "HHB-260418-0731": "04-01" };

// The confirmation email of a seed that is not "sent" (every other confirmed or cancelled seed
// has one that was sent). The first user's Glass Choir show stands for a mail that failed.
const SEED_EMAIL = { "HHB-251120-0210": "failed" };

function paymentRef() {
    const digits = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
    return `${digits.slice(0, 4)} ${digits.slice(4)}`;
}

// What the card statement would read: "LN*" + first act + first word of the title, in capitals.
function statementDescriptor(event) {
    const words = [event.acts?.[0], String(event.title ?? "").split(/\s+/)[0]].filter(Boolean);
    return `LN*${words.join(" ")}`.toUpperCase();
}

function build({
    ref,
    userId,
    name,
    email,
    event,
    tier,
    qty,
    total = tier.price * qty, // a booking made from a hold takes the hold's total
    items = null, // a booking made from a hold keeps the tiers it was paid for (full lines)
    status,
    confirmAt,
    createdAt,
    paidAt = null, // seeds only: when the payment was verified, when it is not `createdAt`
    payRef = paymentRef(),
    refundStatus = null, // seeds only: how a cancelled booking's refund reads
    refundReason = "buyer_cancel", // buyer_cancel | event_cancelled | late_payment (EBS-23)
    failRefund = false,
    emailStatus = null, // sent | queued | failed; null: the default for the status
    qrSecret = null, // seeds only: a fixed code, so it survives a reload
}) {
    const user = mockUsers.find((u) => u.id === userId);
    const confirmed = status === "confirmed";
    const cancelled = status === "cancelled";
    const toEmail = email ?? user?.email ?? "";
    const mailStatus = emailStatus ?? (confirmed || cancelled ? "sent" : null);
    return {
        ref,
        userId,
        status,
        event: {
            id: event.id,
            title: event.title,
            acts: event.acts ?? [],
            startsAt: event.startsAt,
            doorsAt: event.doorsAt ?? null,
            venue: event.venue,
            // "Gates" or "Doors" in front of the doors time. TODO(EBS-42): guess until the API has it.
            doorsLabel: event.doorsLabel ?? "Doors",
            // The organiser named in the paid-ticket help. TODO(EBS-42): guess until the API has it.
            organiserName: event.organiserName ?? null,
        },
        // The first line, like the server's `tier` alias. The client pages read `items`.
        tier: {
            id: tier.id,
            name: tier.name,
            vip: tierType(tier) === "vip",
            inclusions: inclusionsOf(tier),
        },
        items: items ?? [lineOf(tier, qty)],
        qty,
        total,
        currency: "PHP",
        payment: {
            method: "GCash",
            ref: payRef,
            // TODO(EBS-41): the real descriptor comes from the payment provider.
            statementDescriptor: statementDescriptor(event),
            verifiedAt: confirmed ? (paidAt ?? createdAt) : null,
        },
        name: name ?? user?.name ?? "",
        email: toEmail,
        createdAt,
        confirmAt,
        // Server only: the private part of the QR code, and the clock of a queued email.
        qrSecret: confirmed || cancelled ? (qrSecret ?? makeSecret()) : null,
        emailAt: mailStatus === "queued" ? Date.now() + EMAIL_MS : null,
        // The server reports this with the booking from FEATURE-BE-011/014/023; v1.3.0 does not yet.
        ...(mailStatus
            ? {
                  confirmationEmail: {
                      status: mailStatus,
                      sentAt: mailStatus === "sent" ? (paidAt ?? createdAt) : null,
                      toEmail,
                  },
              }
            : {}),
        // Cancel and refund (EBS-22). `refundAt` and `failRefund` are server-only.
        cancelledAt: cancelled ? createdAt : null,
        // A booking with nothing paid has nothing to refund, so it has no refund record.
        refund:
            cancelled && total > 0
                ? {
                      status: refundStatus ?? "refunded",
                      amount: total,
                      reason: refundReason,
                      updatedAt: createdAt,
                      attempts: 1,
                  }
                : null,
        refundAt: null,
        failRefund,
    };
}

function seed() {
    const now = Date.now();
    return SEEDS.map(([ref, eventId, tierId, qty, status, payRef, buyer, daysAgo], index) => {
        const event = [...mockEvents, ...bookingOnlyEvents].find((e) => e.id === eventId);
        const tier = event.tiers.find((t) => t.id === tierId);
        return build({
            ref,
            userId: typeof buyer === "number" ? mockUsers[buyer].id : `guest-${index}`,
            ...(typeof buyer === "number" ? {} : buyer),
            event,
            tier,
            qty,
            status,
            payRef,
            paidAt: SEED_PAID_ON[ref]
                ? `${event.startsAt.slice(0, 4)}-${SEED_PAID_ON[ref]}T10:00:00+08:00`
                : null,
            refundStatus: SEED_REFUNDS[ref]?.status,
            refundReason: SEED_REFUNDS[ref]?.reason,
            emailStatus: SEED_EMAIL[ref],
            qrSecret: seedSecret(ref),
            // A pending seed starts its clock on the first read (see present()).
            confirmAt: null,
            createdAt: new Date(
                daysAgo !== undefined
                    ? now - daysAgo * 86400000
                    : eventId.startsWith("past-")
                      ? Date.parse(event.startsAt) - 14 * 86400000
                      : now - 60000,
            ).toISOString(),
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

// A pending refund settles on a read after REFUND_MS: refunded, or failed when the booking was
// marked to fail. Only the refund changes: the booking stays "cancelled" either way.
function settleRefund(booking, startClock) {
    if (booking.refund?.status !== "pending") return;
    if (booking.refundAt === null || booking.refundAt === undefined) {
        if (!startClock) return;
        booking.refundAt = Date.now() + REFUND_MS;
        save();
    } else if (Date.now() >= booking.refundAt) {
        booking.refund = {
            ...booking.refund,
            status: booking.failRefund ? "failed" : "refunded",
            updatedAt: new Date().toISOString(),
        };
        save();
    }
}

// The booking as the client sees it: no owner and no server timer. A pending booking is
// confirmed here once its time has passed: this is the mock "server verifies the payment".
// `startClock: false` (the organiser list) never starts the timer of a pending booking: it
// only applies a confirmation that is already due.
function present(booking, startClock = true) {
    if (booking.status === "pending") {
        if (booking.confirmAt === null) {
            if (startClock) {
                booking.confirmAt = Date.now() + PENDING_CONFIRM_MS;
                save();
            }
        } else if (Date.now() >= booking.confirmAt) {
            booking.status = "confirmed";
            booking.payment = { ...booking.payment, verifiedAt: new Date().toISOString() };
            // The private code is made once, when the booking becomes confirmed; the email is
            // queued and then accepted by the provider a little later.
            booking.qrSecret = makeSecret();
            booking.confirmationEmail = { status: "queued", sentAt: null, toEmail: booking.email };
            booking.emailAt = Date.now() + EMAIL_MS;
            save();
        }
    }
    if (
        booking.confirmationEmail?.status === "queued" &&
        booking.emailAt !== null &&
        Date.now() >= booking.emailAt
    ) {
        booking.confirmationEmail = {
            ...booking.confirmationEmail,
            status: "sent",
            sentAt: new Date().toISOString(),
        };
        save();
    }
    settleRefund(booking, startClock);
    const rest = { ...booking };
    delete rest.userId;
    delete rest.confirmAt;
    delete rest.refundAt;
    delete rest.failRefund;
    delete rest.qrSecret; // never leaves the server, and `qrCode` is added by getBooking only
    delete rest.emailAt;
    // Worked out here, on every read, so the browser never has to guess (EBS-22).
    const cancelUntilMs = Date.parse(booking.event.startsAt) - CANCEL_CUTOFF_MS;
    rest.cancelUntil = new Date(cancelUntilMs).toISOString();
    rest.cancellable = booking.status === "confirmed" && Date.now() < cancelUntilMs;
    rest.serverNow = new Date().toISOString();
    return rest;
}

// Every booking of every buyer, for the organiser pages (EBS-15). Read-only copies.
export function allBookings() {
    return load().map((booking) => present(booking, false));
}

// A whole number between `min` and `max` from a query value, or null when it is not one.
function wholeNumber(value, min, max) {
    const number = Number(value);
    return Number.isInteger(number) && number >= min && number <= max ? number : null;
}

// GET /bookings?page&limit: only the bookings of the signed-in user, confirmed and cancelled ones,
// newest first, in pages (default 50, at most 100). A booking that is still processing or whose
// payment failed is not a ticket yet, so it is not listed; it can still be opened by its
// reference. A row never has `qrCode`. A bad `page` or `limit` is a 422 like the server's.
export function listBookings(user, query = {}) {
    const empty = (value) => value === undefined || value === "";
    const errors = {};
    const page = empty(query.page) ? 1 : wholeNumber(query.page, 1, 100000);
    const limit = empty(query.limit)
        ? LIST_DEFAULT_LIMIT
        : wholeNumber(query.limit, 1, LIST_MAX_LIMIT);
    if (page === null) errors.page = "Page must be 1 or more.";
    if (limit === null) errors.limit = `Limit must be 1 to ${LIST_MAX_LIMIT}.`;
    if (Object.keys(errors).length) {
        return [422, { message: "Check the highlighted fields.", errors }];
    }
    const own = load()
        .filter((b) => b.userId === user.id && ["confirmed", "cancelled"].includes(b.status))
        .sort(
            (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.ref < b.ref ? 1 : -1),
        );
    return [
        200,
        {
            bookings: own.slice((page - 1) * limit, page * limit).map((b) => present(b)),
            page,
            pageSize: limit,
            total: own.length,
            totalPages: Math.max(1, Math.ceil(own.length / limit)),
        },
    ];
}

// GET /bookings/:ref: the owner's booking in any status. Someone else's booking and a malformed
// reference are both 404. `qrCode` (HHB1:<ref>.<secret>) only for a confirmed booking.
export function getBooking(ref, user) {
    const booking = REF_PATTERN.test(ref)
        ? load().find((b) => b.ref === ref && b.userId === user.id)
        : null;
    if (!booking) return [404, { message: "Booking not found." }];
    const view = present(booking);
    if (view.status === "confirmed" && booking.qrSecret) {
        view.qrCode = `HHB1:${booking.ref}.${booking.qrSecret}`;
    }
    return [200, { booking: view }];
}

// POST /bookings/:ref/cancel: cancels the whole booking (any body is ignored) and starts the
// refund of everything paid. Like hollow-hall-server v1.3.0: 404 when it is not this user's (or
// the reference is malformed), 409 { code: "not_cancellable" | "cancel_closed" } when it cannot
// be cancelled, 200 { booking } with a pending refund (null when nothing was paid), never a
// refund that is already settled.
export function cancelBooking(ref, user) {
    const booking = REF_PATTERN.test(ref)
        ? load().find((b) => b.ref === ref && b.userId === user.id)
        : null;
    if (!booking) return [404, { message: "Booking not found." }];
    present(booking); // applies a confirmation that is already due
    if (booking.status !== "confirmed") {
        return [409, { code: "not_cancellable", message: "This booking cannot be cancelled." }];
    }
    const now = Date.now();
    if (now >= Date.parse(booking.event.startsAt) - CANCEL_CUTOFF_MS) {
        return [
            409,
            {
                code: "cancel_closed",
                message: "Cancel is not available. The event starts in 24 hours or less.",
            },
        ];
    }
    const at = new Date(now).toISOString();
    booking.status = "cancelled";
    booking.cancelledAt = at;
    // A booking with nothing paid has nothing to refund.
    booking.refund =
        booking.total > 0
            ? {
                  status: "pending",
                  amount: booking.total,
                  reason: "buyer_cancel",
                  updatedAt: at,
                  attempts: 1,
              }
            : null;
    booking.refundAt = booking.refund ? now + REFUND_MS : null;
    save();
    return [200, { booking: present(booking) }];
}

// Retries a failed refund (EBS-23, organiser). Any body is ignored by the caller: the server
// always retries exactly `refund.amount`, and never more than was paid. The refund goes back to
// pending and settles on the provider clock (settleRefund), like the first try.
// 404 unknown booking or no refund, 409 not_failed, 409 over_paid.
// TODO(EBS-23): path, field names and error codes are guesses until the backend exists.
export function retryRefund(ref) {
    const booking = load().find((b) => b.ref === ref);
    if (!booking?.refund) return [404, { message: "Refund not found." }];
    settleRefund(booking, false); // applies a result that is already due
    if (booking.refund.status !== "failed") {
        return [409, { code: "not_failed", message: "Only a failed refund can be retried." }];
    }
    if (booking.refund.amount > booking.total) {
        return [
            409,
            {
                code: "over_paid",
                message: "This refund is more than the amount paid, so it cannot be retried.",
            },
        ];
    }
    booking.refund = {
        ...booking.refund,
        status: "pending",
        attempts: (booking.refund.attempts ?? 1) + 1,
        updatedAt: new Date().toISOString(),
    };
    booking.refundAt = Date.now() + REFUND_MS;
    booking.failRefund = false; // failNextRefund() can set it again
    save();
    return [200, { booking: present(booking, false) }];
}

// Not an endpoint. Test hook: the refund of this booking will fail when it settles.
export function failNextRefund(ref) {
    const booking = load().find((b) => b.ref === ref);
    if (booking) {
        booking.failRefund = true;
        save();
    }
}

// Not an endpoint. Test hook: hands a seeded booking to a user, so a test can set up its own
// bookings for the first user (the seeds of that user are only the Figma sample).
export function giveBooking(ref, userId) {
    const booking = load().find((b) => b.ref === ref);
    if (booking) {
        booking.userId = userId;
        save();
    }
}

// Not an endpoint. Makes a booking from a hold: the mock payment server (mocks/payments.js)
// calls it when a payment succeeds, and tests use it to seed bookings. `confirmInMs` is how
// long a pending booking waits before it reads as confirmed.
export function createBooking({
    hold,
    userId,
    status = "pending",
    confirmInMs = PENDING_CONFIRM_MS,
    failRefund = false,
    paymentRef: payRef, // the payment's own reference, when a payment made this booking
}) {
    const event = mockEvents.find((e) => e.id === hold.event.id);
    const tier = event.tiers.find((t) => t.id === hold.tier.id);
    const now = Date.now();
    const booking = build({
        ref: nextRef(
            "HHB",
            load().map((b) => b.ref),
            new Date(now),
        ),
        userId,
        event,
        tier,
        qty: hold.qty,
        // The amount paid, the booking total and any refund are the same number, also when the
        // hold has several tiers: `items` keeps every tier with the price it was bought at.
        total: hold.total,
        items: hold.items?.length
            ? hold.items.map((item) =>
                  lineOf(event.tiers.find((t) => t.id === item.tierId) ?? tier, item.qty),
              )
            : null,
        status,
        confirmAt: status === "pending" ? now + confirmInMs : null,
        createdAt: new Date(now).toISOString(),
        failRefund,
        ...(payRef ? { payRef } : {}),
        // A booking made already confirmed (tests) has its email queued, like one that confirms later.
        ...(status === "confirmed" ? { emailStatus: "queued" } : {}),
    });
    load().push(booking);
    save();
    return booking;
}
