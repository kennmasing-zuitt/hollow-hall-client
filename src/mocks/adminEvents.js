// Mock "server" side of the organiser pages (EBS-14): the events an administrator manages.
// Capacity, tickets sold and gross are worked out here from the tiers, like the real API
// will do; the browser never computes them.
//
// Events live in this module's memory and are mirrored to sessionStorage
// ("hh-mock-admin-events"), so a page reload in dev finds the same events. This is mock server
// memory only: app code stores nothing. resetAdminEvents() clears both.
//
// TODO(EBS-14): paths, field names and shapes are guesses until the backend exists.
// TODO(EBS-14): this store is separate from the public mock events (mocks/events.js):
// publishing here does not add the event to the public listing yet.
// TODO(EBS-19): the `pick` field and the /admin/events/pick path are guesses until the backend
// exists. Admin events link to public mock events through `publicId`; new drafts have none, so
// they cannot reach the public listing until the two stores merge (the EBS-14 gap above).
import { matchesQuery, paginate } from "../mods/events/lib/eventSearch.js";
import {
    GOOD_TO_KNOW,
    isReady,
    readyCheck,
    VISIBILITY_OPTIONS,
} from "../mods/admin-events/lib/adminEvents.js";
import { daysFromNow } from "./events.js";
import { getPhoto } from "./photos.js";

const STORAGE_KEY = "hh-mock-admin-events";

let events = null; // loaded on first use

const tier = (id, name, type, price, quantity, sold, showDay, benefits = []) => ({
    id,
    name,
    type,
    price,
    quantity,
    sold,
    salesStartAt: daysFromNow(-10, "10:00"),
    salesEndAt: daysFromNow(showDay, "12:00"),
    benefits,
    // TODO(EBS-21): the waitlist has no buyer side yet; this only saves the admin's choice.
    waitlist: false,
    // TODO(EBS-45): `ageRule`, `releaseLabel`, `boxes` and `enquiries` are guesses until the backend
    // exists. `benefits` is shown as PERKS in the editor.
    ageRule: "",
    releaseLabel: "",
    boxes: null,
    enquiries: 0,
});

// The a1 tiers as the Figma editor frame shows them (sales dates are relative to today).
const figmaTiers = () => [
    {
        ...tier("ga", "General admission", "ga", 2500, 20000, 14212, 19, [
            "Festival grounds",
            "All stages",
            "Food village",
        ]),
        salesStartAt: daysFromNow(-10, "10:00"),
        salesEndAt: daysFromNow(19, "23:59"),
    },
    {
        ...tier("vip", "VIP standing", "vip", 12500, 1500, 1462, 19, [
            "Front pit",
            "Gate 1 lane",
            "VIP bar",
            "Soundcheck",
            "Merch pack",
        ]),
        salesStartAt: daysFromNow(-10, "10:00"),
        salesEndAt: daysFromNow(19, "23:59"),
        ageRule: "7 and up · Under 12 with adult",
        releaseLabel: "Tier 1",
        // The editor frame shows the waitlist switch on for this tier.
        waitlist: true,
    },
    {
        ...tier("gold", "Gold", "vip", 7800, 3494, 3494, 19, ["Reserved seating", "Express entry"]),
        salesStartAt: daysFromNow(-40, "10:00"),
        salesEndAt: daysFromNow(-11, "23:59"),
    },
    {
        ...tier("skybox", "Skybox", "enquire", null, null, 0, 19, [
            "Private box",
            "Table service",
            "Own lounge",
            "Host",
            "Parking pass",
        ]),
        salesStartAt: null,
        salesEndAt: null,
        boxes: 6,
        // 4 boxes are booked and 3 enquiries wait for a reply (mock numbers).
        booked: 4,
        enquiries: 3,
    },
];

// Five events like the Figma list: three on sale, one draft, one cancelled.
function seed() {
    const now = new Date().toISOString();
    const base = (fields) => ({
        refundedCount: 0,
        visibility: "public",
        createdAt: now,
        updatedAt: now,
        ...fields,
    });
    return [
        base({
            id: "a1",
            publicId: "1",
            title: "SB19 · Wakas at Simula",
            headliner: "SB19",
            presentedBy: "Live Nation PH × 1Z Entertainment",
            description: "SB19 close the Simula at Wakas era where it began…",
            acts: ["Pablo", "Josh", "Stell", "Ken", "Justin"],
            startsAt: daysFromNow(20, "18:00"),
            gatesAt: daysFromNow(20, "15:00"),
            venue: "SMDC Festival Grounds, Aseana City, Parañaque",
            ageLimit: "7 and up",
            weather: "Open-air",
            goodToKnow: { idRequired: false, filmed: true, parking: true, pwd: true },
            photoId: "sb19-crimzone",
            photoCredit: "Aprienne JC · CC BY 2.0",
            goLive: "now",
            salesStartAt: daysFromNow(-10, "10:00"),
            status: "on_sale",
            bookingCount: 9800,
            // TODO(EBS-45): the Figma tier numbers do not add up to the Events list (18,420 / 25,000),
            // so the mock carries the list totals itself and present() prefers them.
            totals: { capacity: 25000, sold: 18420, gross: 17000 * 2500 + 1420 * 7000 },
            // The editor frame shows "Autosaved 14:32 PHT".
            updatedAt: daysFromNow(0, "14:32"),
            tiers: figmaTiers(),
        }),
        base({
            id: "a2",
            publicId: "2",
            pick: true,
            title: "BINI",
            acts: ["BINI"],
            startsAt: daysFromNow(21, "18:00"),
            gatesAt: daysFromNow(21, "16:30"),
            venue: "Philippine Arena",
            ageLimit: "All ages",
            photoId: "bini",
            status: "on_sale",
            bookingCount: 16400,
            tiers: [
                tier("ga", "General admission", "ga", 3000, 35000, 28000, 21),
                tier("vip", "VIP lane", "vip", 3960, 5000, 3200, 21, ["Own VIP entrance"]),
            ],
        }),
        base({
            id: "a3",
            publicId: "10",
            title: "Comedy Manila: Big Room",
            acts: [],
            startsAt: daysFromNow(30, "19:30"),
            gatesAt: daysFromNow(30, "18:30"),
            venue: "Hollow Hall · Main Hall",
            ageLimit: "18 and up",
            photoId: "comedy",
            status: "on_sale",
            bookingCount: 150,
            tiers: [
                tier("ga", "General admission", "ga", 1000, 500, 180, 30),
                tier("vip", "Front row", "vip", 2300, 100, 32, 30, ["Front row seat"]),
            ],
        }),
        base({
            id: "a4",
            publicId: null,
            title: "Hollow Sessions 05",
            acts: [],
            startsAt: daysFromNow(28, "20:00"),
            gatesAt: daysFromNow(28, "19:00"),
            venue: "The Basement",
            ageLimit: "18 and up",
            photoId: "band",
            status: "draft",
            bookingCount: 0,
            tiers: [
                {
                    ...tier("ga", "General admission", "ga", 800, 180, 0, 28),
                    salesStartAt: daysFromNow(1, "10:00"),
                },
            ],
        }),
        base({
            id: "a5",
            publicId: "9",
            title: "Manila Music Fest",
            acts: [],
            startsAt: daysFromNow(27, "14:00"),
            gatesAt: daysFromNow(27, "12:00"),
            venue: "BGC, Taguig",
            ageLimit: "All ages",
            photoId: "crowd",
            status: "cancelled",
            bookingCount: 0,
            tiers: [tier("ga", "General admission", "ga", 1500, 8000, 0, 27)],
        }),
    ];
}

function load() {
    if (events) return events;
    try {
        const stored = sessionStorage.getItem(STORAGE_KEY);
        events = stored ? JSON.parse(stored) : seed();
    } catch {
        events = seed();
    }
    return events;
}

function save() {
    try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(events));
    } catch {
        // Memory is enough when web storage is not there.
    }
}

export function resetAdminEvents() {
    events = null;
    try {
        sessionStorage.removeItem(STORAGE_KEY);
    } catch {
        // nothing to clear
    }
}

// An on-sale event whose show has started reads as "past".
function statusOf(event) {
    if (event.status === "on_sale" && Date.parse(event.startsAt) < Date.now()) return "past";
    return event.status;
}

const sum = (tiers, pick) => tiers.reduce((total, item) => total + pick(item), 0);

// The event as the client sees it, with the numbers the server works out.
function present(event) {
    return {
        ...event,
        status: statusOf(event),
        // Only a published event that is not past keeps the highlight.
        pick: Boolean(event.pick) && statusOf(event) === "on_sale",
        capacity: event.totals?.capacity ?? sum(event.tiers, (t) => t.quantity ?? 0),
        sold: event.totals?.sold ?? sum(event.tiers, (t) => t.sold),
        gross: event.totals?.gross ?? sum(event.tiers, (t) => (t.price ?? 0) * t.sold),
        refunded: event.status === "cancelled",
        photo: event.photoId ? getPhoto(event.photoId) : null,
    };
}

const find = (id) => load().find((event) => event.id === id);
const notFound = () => [404, { message: "Event not found." }];

// The list reads like the Figma frame: on sale first, then drafts, past, and cancelled last.
// Inside a group the earlier show comes first. Events without a date yet (new drafts) go last.
const STATUS_ORDER = { on_sale: 0, draft: 1, past: 2, cancelled: 3 };
const groupOf = (event) => STATUS_ORDER[event.status] ?? 2;
const startOf = (event) => Date.parse(event.startsAt) || Infinity;
const byStart = (a, b) => (startOf(a) === startOf(b) ? 0 : startOf(a) < startOf(b) ? -1 : 1);
const byGroupThenStart = (a, b) => groupOf(a) - groupOf(b) || byStart(a, b);

// GET /admin/events?q=&status=&page= (12 per page). `counts` follow the search text only,
// so the filter chips show how many events each one would list.
export function listAdminEvents(query = {}) {
    const matched = load()
        .filter((event) => matchesQuery(event, query.q))
        .map(present)
        .sort(byGroupThenStart);
    const counts = { all: matched.length, on_sale: 0, draft: 0, past: 0, cancelled: 0 };
    for (const event of matched) counts[event.status] += 1;
    const shown = query.status ? matched.filter((event) => event.status === query.status) : matched;
    return [200, { ...paginate(shown, query.page), counts }];
}

export function getAdminEvent(id) {
    const event = find(id);
    return event ? [200, { event: present(event) }] : notFound();
}

// The event that holds the highlight now, or undefined. Draft, past and cancelled never do.
const currentPick = () =>
    load().find(
        (event) => event.pick && statusOf(event) === "on_sale" && event.visibility !== "unlisted",
    );

// GET /admin/events/pick: { event: { id, title } | null }.
export function getAdminPick() {
    const event = currentPick();
    return [200, { event: event ? { id: event.id, title: event.title } : null }];
}

// The public event id of the current pick, for the public listing. null when nobody is picked.
export function pickedPublicId() {
    return currentPick()?.publicId ?? null;
}

// The public event ids the organiser set to Unlisted (EBS-21). The public listing hides them;
// their own link still works.
// TODO(EBS-21): `visibility` and its values are guesses until the backend exists.
export function unlistedPublicIds() {
    return new Set(
        load()
            .filter((event) => event.visibility === "unlisted" && event.publicId)
            .map((event) => event.publicId),
    );
}

// POST /admin/events: an empty draft, to be filled in step by step.
export function createAdminEvent() {
    const now = new Date().toISOString();
    const next = load().reduce((max, e) => Math.max(max, Number(e.id.slice(1)) || 0), 0) + 1;
    const event = {
        id: `a${next}`,
        title: "",
        headliner: "",
        presentedBy: "",
        description: "",
        acts: [],
        startsAt: "",
        gatesAt: "",
        venue: "",
        ageLimit: "",
        weather: "",
        goodToKnow: { idRequired: false, filmed: true, parking: true, pwd: true },
        photoId: "",
        photoCredit: "",
        goLive: "now",
        salesStartAt: null,
        status: "draft",
        publicId: null,
        pick: false,
        visibility: "public",
        bookingCount: 0,
        refundedCount: 0,
        tiers: [],
        createdAt: now,
        updatedAt: now,
    };
    load().push(event);
    save();
    return [201, { event: present(event) }];
}

const text = (value) => (typeof value === "string" ? value.trim() : "");
const finite = (value) => (Number.isFinite(value) ? value : null);

const cleanGoodToKnow = (input) =>
    Object.fromEntries(GOOD_TO_KNOW.map(({ key }) => [key, input[key] === true]));

function cleanTier(input, before) {
    return {
        id: text(input.id) || `tier_${Math.random().toString(36).slice(2, 10)}`,
        name: text(input.name),
        type: ["vip", "enquire"].includes(input.type) ? input.type : "ga",
        price: input.type === "enquire" ? null : finite(input.price),
        quantity: input.type === "enquire" ? null : finite(input.quantity),
        // Tickets sold are the server's number: the client cannot change them.
        sold: before?.sold ?? 0,
        salesStartAt: input.salesStartAt || null,
        salesEndAt: input.salesEndAt || null,
        benefits: Array.isArray(input.benefits) ? input.benefits.map(text).filter(Boolean) : [],
        // TODO(EBS-21): the waitlist has no buyer side yet; this only saves the admin's choice.
        waitlist: input.waitlist === true,
        ageRule: text(input.ageRule),
        releaseLabel: text(input.releaseLabel),
        boxes: finite(input.boxes),
        // Bookings and enquiries are the server's numbers, like `sold`.
        booked: before?.booked ?? 0,
        enquiries: before?.enquiries ?? 0,
    };
}

// PATCH /admin/events/:id: saves details and/or tiers. It never changes the status.
// A draft may be incomplete; only the title cannot be blank.
export function updateAdminEvent(id, body) {
    const event = find(id);
    if (!event) return notFound();
    const input = body ?? {};
    const visibility = "visibility" in input ? input.visibility : (event.visibility ?? "public");
    if ("visibility" in input && !VISIBILITY_OPTIONS.some((o) => o.value === input.visibility)) {
        return [422, { errors: { visibility: "Choose Public or Unlisted." } }];
    }
    if (input.pick === true && visibility === "unlisted") {
        return [409, { message: "An unlisted event cannot be the Pick of the week." }];
    }
    if (input.pick === true && statusOf(event) !== "on_sale") {
        return [
            409,
            { message: "Only a published event that is not past can be the Pick of the week." },
        ];
    }
    if (event.status === "cancelled") {
        return [409, { message: "A cancelled event cannot be changed." }];
    }
    if ("title" in input && !text(input.title)) {
        return [422, { errors: { title: "Enter the event title." } }];
    }

    let tiers = event.tiers;
    if (Array.isArray(input.tiers)) {
        const kept = new Set(input.tiers.map((t) => t.id));
        if (event.tiers.some((t) => t.sold > 0 && !kept.has(t.id))) {
            return [409, { message: "A tier with tickets sold cannot be removed." }];
        }
        // The list order is the admin's order, so it is saved as `sortOrder` 1..n.
        // TODO(EBS-16): the admin editor has no reorder control yet; the list order is the order.
        tiers = input.tiers.map((t, index) => ({
            ...cleanTier(
                t,
                event.tiers.find((x) => x.id === t.id),
            ),
            sortOrder: index + 1,
        }));
    }

    // One pick at a time: choosing this event takes the highlight from every other one.
    if (visibility === "unlisted") {
        event.pick = false;
    } else if (input.pick === true) {
        for (const other of load()) other.pick = other.id === event.id;
    } else if (input.pick === false) {
        event.pick = false;
    }

    Object.assign(event, {
        ...("title" in input ? { title: text(input.title) } : {}),
        ...(Array.isArray(input.acts) ? { acts: input.acts.map(text).filter(Boolean) } : {}),
        ...("startsAt" in input ? { startsAt: input.startsAt || "" } : {}),
        ...("gatesAt" in input ? { gatesAt: input.gatesAt || "" } : {}),
        ...("venue" in input ? { venue: text(input.venue) } : {}),
        ...("ageLimit" in input ? { ageLimit: text(input.ageLimit) } : {}),
        ...("headliner" in input ? { headliner: text(input.headliner) } : {}),
        ...("presentedBy" in input ? { presentedBy: text(input.presentedBy) } : {}),
        ...("description" in input ? { description: text(input.description) } : {}),
        ...("weather" in input ? { weather: text(input.weather) } : {}),
        ...(input.goodToKnow && typeof input.goodToKnow === "object"
            ? { goodToKnow: cleanGoodToKnow(input.goodToKnow) }
            : {}),
        ...("photoId" in input ? { photoId: text(input.photoId) } : {}),
        ...("photoCredit" in input ? { photoCredit: text(input.photoCredit) } : {}),
        ...("goLive" in input ? { goLive: input.goLive || "now" } : {}),
        ...("salesStartAt" in input ? { salesStartAt: input.salesStartAt || null } : {}),
        visibility,
        tiers,
        updatedAt: new Date().toISOString(),
    });
    save();
    return [200, { event: present(event) }];
}

// POST /admin/events/:id/publish: the server repeats the ready check.
// Publishing an event that is already on sale answers 200 again ("Publish changes").
export function publishAdminEvent(id) {
    const event = find(id);
    if (!event) return notFound();
    if (event.status === "cancelled") {
        return [409, { message: "A cancelled event cannot be published." }];
    }
    const checks = readyCheck(event);
    if (!isReady(checks)) {
        return [
            422,
            {
                message: "This event is not ready to publish.",
                problems: checks.filter((item) => !item.ok).map((item) => item.label),
            },
        ];
    }
    event.status = "on_sale";
    event.updatedAt = new Date().toISOString();
    save();
    return [200, { event: present(event) }];
}

// POST /admin/events/:id/cancel: the system refunds every booking.
export function cancelAdminEvent(id) {
    const event = find(id);
    if (!event) return notFound();
    if (event.status === "cancelled") {
        return [409, { message: "This event is already cancelled." }];
    }
    event.status = "cancelled";
    event.pick = false;
    event.refundedCount = event.bookingCount;
    event.updatedAt = new Date().toISOString();
    save();
    return [200, { event: present(event), refundedCount: event.refundedCount }];
}
