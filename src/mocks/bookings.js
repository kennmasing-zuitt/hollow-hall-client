// Mock "server" side of bookings (EBS-11). The browser never decides a booking's status:
// it only reads what is made here, like the real API will do. A pending booking is
// "verified" by the mock server after `confirmAt`, and then reads as confirmed.
//
// Bookings live in this module's memory and are mirrored to sessionStorage
// ("hh-mock-bookings"), so a page reload in dev finds the same booking. This is mock server
// memory only: app code stores nothing. resetBookings() clears both.
//
// TODO(EBS-11): paths, field names and the booking shape are guesses until the backend exists.
import { daysFromNow, mockEvents } from "./events.js";
import { inclusionsOf } from "./holds.js";
import { mockUsers } from "./users.js";

const STORAGE_KEY = "hh-mock-bookings";
const PENDING_CONFIRM_MS = 6000;

let bookings = null; // loaded on first use

const guest = (name, email) => ({ name, email });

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

// What a seeded booking is made from:
// [ref, event id, tier id, qty, status, payment ref, buyer, days ago].
// `buyer` is a mock user index, or { name, email } for a guest buyer (EBS-15): a guest gets the
// user id "guest-<n>", which never matches a real account, so My bookings does not change.
// `days ago` (optional) sets when the booking was made, for the organiser list and its filters.
const SEEDS = [
    ["HB-260418-0731", "1", "ga", 1, "confirmed", "7731 0418", 0],
    ["HB-260418-0802", "1", "vip", 2, "confirmed", "7802 0418", 0],
    ["HB-260418-0915", "2", "ga", 1, "pending", "7915 0418", 0],
    ["HB-260418-0644", "3", "ga", 1, "failed", "7644 0418", 0],
    // Past, cancelled, and one that belongs to the admin (must never show for the first user).
    ["HB-251120-0210", "past-1", "ga", 2, "confirmed", "7210 1120", 0],
    ["HB-251023-0377", "past-2", "vip", 1, "confirmed", "7377 1023", 0],
    ["HB-260418-0520", "4", "ga", 1, "cancelled", "7520 0418", 0],
    ["HB-260418-0999", "6", "ga", 1, "confirmed", "7999 0418", 1],
    // Guest buyers for the organiser Bookings page (EBS-15). Booked from today to 45 days ago.
    [
        "HB-261202-1204",
        "1",
        "vip",
        2,
        "confirmed",
        "1204 1202",
        guest("Andrea Santos", "andrea.s@example.com"),
        0.04,
    ],
    [
        "HB-261202-1189",
        "2",
        "ga",
        4,
        "confirmed",
        "1189 1202",
        guest("Miguel Reyes", "mreyes@example.com"),
        0.1,
    ],
    [
        "HB-261202-1177",
        "1",
        "ga",
        1,
        "pending",
        "1177 1202",
        guest("Paolo Lim", "paolo.lim@example.com"),
        0.15,
    ],
    [
        "HB-261201-1102",
        "4",
        "ga",
        2,
        "confirmed",
        "1102 1201",
        guest("Bea Cruz", "bea.cruz@example.com"),
        1.2,
    ],
    [
        "HB-261201-1096",
        "3",
        "vip",
        1,
        "failed",
        "1096 1201",
        guest("Carlo Dizon", "carlo.dizon@example.com"),
        1.5,
    ],
    [
        "HB-261130-1051",
        "5",
        "ga",
        3,
        "confirmed",
        "1051 1130",
        guest("Lea Navarro", "lea.navarro@example.com"),
        2.3,
    ],
    [
        "HB-261129-1020",
        "2",
        "vip",
        2,
        "cancelled",
        "1020 1129",
        guest("Joel Tan", "joel.tan@example.com"),
        3.4,
    ],
    [
        "HB-261128-0987",
        "6",
        "vip",
        1,
        "confirmed",
        "0987 1128",
        guest("Mika Villanueva", "mika.v@example.com"),
        4.5,
    ],
    [
        "HB-261126-0944",
        "1",
        "ga",
        2,
        "confirmed",
        "0944 1126",
        guest("Rico Bautista", "rico.b@example.com"),
        6.1,
    ],
    [
        "HB-261124-0902",
        "3",
        "ga",
        2,
        "pending",
        "0902 1124",
        guest("Tina Garcia", "tina.garcia@example.com"),
        8.2,
    ],
    [
        "HB-261121-0855",
        "4",
        "ga",
        1,
        "failed",
        "0855 1121",
        guest("Noel Aquino", "noel.aquino@example.com"),
        11.4,
    ],
    [
        "HB-261117-0801",
        "2",
        "ga",
        2,
        "confirmed",
        "0801 1117",
        guest("Grace Ong", "grace.ong@example.com"),
        15.3,
    ],
    [
        "HB-261112-0766",
        "past-1",
        "ga",
        1,
        "confirmed",
        "0766 1112",
        guest("Dan Mercado", "dan.mercado@example.com"),
        20.5,
    ],
    [
        "HB-261106-0712",
        "5",
        "ga",
        2,
        "cancelled",
        "0712 1106",
        guest("Faye Castillo", "faye.c@example.com"),
        26.2,
    ],
    [
        "HB-261029-0650",
        "1",
        "vip",
        1,
        "confirmed",
        "0650 1029",
        guest("Ivan Salazar", "ivan.salazar@example.com"),
        33.6,
    ],
    [
        "HB-261018-0603",
        "past-2",
        "vip",
        2,
        "confirmed",
        "0603 1018",
        guest("Hanna Lopez", "hanna.lopez@example.com"),
        45,
    ],
];

function paymentRef() {
    const digits = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
    return `${digits.slice(0, 4)} ${digits.slice(4)}`;
}

function build({
    ref,
    userId,
    name,
    email,
    event,
    tier,
    qty,
    status,
    confirmAt,
    createdAt,
    payRef = paymentRef(),
}) {
    const user = mockUsers.find((u) => u.id === userId);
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
        name: name ?? user?.name ?? "",
        email: email ?? user?.email ?? "",
        createdAt,
        confirmAt,
    };
}

function seed() {
    const now = Date.now();
    return SEEDS.map(([ref, eventId, tierId, qty, status, payRef, buyer, daysAgo], index) => {
        const event = [...mockEvents, ...PAST_EVENTS].find((e) => e.id === eventId);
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
            save();
        }
    }
    const rest = { ...booking };
    delete rest.userId;
    delete rest.confirmAt;
    // The QR payload is made from the reference only: no token, name, email or payment data.
    // Computed on every read, so bookings kept in sessionStorage get it too.
    // TODO(EBS-13): the field name and the format are guesses until the backend issues the code.
    rest.qrCode = `HHB1:${booking.ref}`;
    return rest;
}

// Every booking of every buyer, for the organiser pages (EBS-15). Read-only copies.
export function allBookings() {
    return load().map((booking) => present(booking, false));
}

// GET /bookings: only the bookings of the signed-in user.
export function listBookings(user) {
    const own = load().filter((b) => b.userId === user.id);
    return [200, { bookings: own.map(present) }];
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
