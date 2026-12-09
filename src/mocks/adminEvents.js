// Mock "server" side of the organiser pages (EBS-14): the events an administrator manages.
// Capacity, tickets sold and gross are worked out here from the tiers, like the real API
// will do; the browser never computes them.
//
// Events live in this module's memory and are mirrored to sessionStorage
// ("hh-mock-admin-events"), so a page reload in dev finds the same events. This is mock server
// memory only: app code stores nothing. resetAdminEvents() clears both.
//
// The paths, shapes, limits, messages and status codes follow hollow-hall-server v1.3.0 (EBS-97):
// 422 { message, errors: { field: text } }, publish 422 { message, problems: [text] }, 409 { message }.
// The limits below are written out again on purpose: the mock must not borrow the client's own
// rules, or a wrong client rule would pass against it.
// TODO(EBS-14): this store is separate from the public mock events (mocks/events.js):
// publishing here does not add the event to the public listing yet.
// TODO(EBS-19): the `pick` field and the /admin/events/pick path are guesses until the backend
// exists. Admin events link to public mock events through `publicId`; new drafts have none, so
// they cannot reach the public listing until the two stores merge (the EBS-14 gap above).
import { matchesQuery, paginate } from "../mods/events/lib/eventSearch.js";
import { GOOD_TO_KNOW, VISIBILITY_OPTIONS } from "../mods/admin-events/lib/adminEvents.js";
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
            city: "Parañaque",
            category: "P-Pop",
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
            city: "Bocaue",
            category: "P-Pop",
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
            city: "Manila",
            category: "Comedy",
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
            city: "Manila",
            category: "Bands",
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
            city: "Taguig",
            category: "Festivals",
            ageLimit: "All ages",
            photoId: "crowd",
            status: "cancelled",
            bookingCount: 0,
            // Its refunds were started and the provider confirmed them all.
            refundedCount: 40,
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
        city: event.city ?? "",
        category: event.category ?? "",
        // Like the server: true only when no refund of the cancel is still open.
        refunded: event.status === "cancelled" && !(event.refundsOpen > 0),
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

// ---- The server's rules (hollow-hall-server v1.3.0), written out again ----
const MAX_TIERS = 5;
const MAX_QUANTITY = 100000;
const CATEGORIES = ["P-Pop", "OPM", "Bands", "Comedy", "Festivals"];
const TEXT_LIMITS = {
    title: 120,
    headliner: 80,
    presentedBy: 120,
    description: 200,
    venue: 120,
    city: 60,
    category: 60,
    ageLimit: 40,
    weather: 120,
    photoId: 80,
    photoCredit: 120,
};
const TOO_LONG = (max) => `Use ${max} characters or fewer.`;
const invalid = (errors) => [422, { message: "Check the highlighted fields.", errors }];
const validInstant = (value) =>
    value === undefined ||
    value === "" ||
    value === null ||
    Number.isFinite(Date.parse(String(value)));
const atTime = (value) => (value ? Date.parse(value) : NaN);

// What the request validator refuses before the service runs (eventPatch.dto.ts, tierInput.dto.ts).
function checkShape(input) {
    const errors = {};
    for (const [key, max] of Object.entries(TEXT_LIMITS)) {
        if (typeof input[key] === "string" && input[key].trim().length > max) {
            errors[key] = TOO_LONG(max);
        }
    }
    if ("visibility" in input && !VISIBILITY_OPTIONS.some((o) => o.value === input.visibility)) {
        errors.visibility = "Choose public or unlisted.";
    }
    for (const key of ["startsAt", "gatesAt", "salesStartAt"]) {
        if (key in input && !validInstant(input[key])) errors[key] = "Enter a valid date and time.";
    }
    if (Array.isArray(input.acts)) {
        if (input.acts.length > 12) errors.acts = "Use 12 items or fewer.";
        input.acts.forEach((act, index) => {
            if (text(act).length > 60) errors[`acts.${index}`] = TOO_LONG(60);
        });
    }
    if (Array.isArray(input.tiers)) {
        if (input.tiers.length > MAX_TIERS) errors.tiers = `Use ${MAX_TIERS} tiers or fewer.`;
        input.tiers.forEach((tier, index) => {
            const at = (field, message) => (errors[`tiers.${index}.${field}`] = message);
            if (!text(tier.name)) at("name", "Enter a tier name.");
            else if (text(tier.name).length > 60) at("name", TOO_LONG(60));
            if (!["ga", "vip", "enquire"].includes(tier.type)) at("type", "Choose a tier type.");
            if (tier.type === "enquire") {
                if (tier.price != null) at("price", "An enquiry tier has no price.");
            } else {
                if (tier.price == null) at("price", "Enter a price.");
                else if (!(tier.price > 0)) at("price", "Price must be above 0.");
                else if (Math.abs(Math.round(tier.price * 100) - tier.price * 100) > 1e-6) {
                    at(
                        "price",
                        "Price can have at most 2 decimals and must be a reasonable amount.",
                    );
                }
                if (tier.quantity == null) at("quantity", "Enter a quantity.");
                else if (!Number.isInteger(tier.quantity)) {
                    at("quantity", "Quantity must be a whole number.");
                } else if (tier.quantity < 1) at("quantity", "Quantity must be at least 1.");
                else if (tier.quantity > MAX_QUANTITY) {
                    at("quantity", "Quantity must be 100,000 or fewer.");
                }
            }
            for (const key of ["salesStartAt", "salesEndAt"]) {
                if (!validInstant(tier[key])) at(key, "Enter a valid date and time.");
            }
        });
    }
    return errors;
}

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

// The rules of the model and of the write itself, on the event as it would be after the save.
function checkChange(event, input, next) {
    const errors = {};
    const now = Date.now();
    for (const key of ["startsAt", "gatesAt"]) {
        if (key in input && input[key] && Date.parse(input[key]) !== atTime(event[key])) {
            if (Date.parse(input[key]) <= now) errors[key] = "Pick a time in the future.";
        }
    }
    const touched = ["startsAt", "gatesAt", "tiers"].some((key) => key in input);
    if (
        ("gatesAt" in input || "startsAt" in input || (touched && event.status !== "draft")) &&
        atTime(next.gatesAt) >= atTime(next.startsAt)
    ) {
        errors.gatesAt = "Gates must open before the event starts.";
    }
    if ("category" in input && input.category && !CATEGORIES.includes(text(input.category))) {
        errors.category = `Choose one of: ${CATEGORIES.join(", ")}.`;
    }
    if (event.status !== "draft") {
        if ("venue" in input && !text(input.venue)) errors.venue = "Enter the venue.";
        if ("city" in input && !text(input.city)) errors.city = "Enter the city.";
    }
    if (Array.isArray(input.tiers)) {
        if (event.status !== "draft" && input.tiers.length < 1) {
            errors.tiers = "Add at least one ticket tier.";
        }
        input.tiers.forEach((tier, index) => {
            const before = event.tiers.find((x) => x.id === tier.id);
            const start = atTime(tier.salesStartAt);
            const end = atTime(tier.salesEndAt);
            if (start && end && end <= start) {
                errors[`tiers.${index}.salesEndAt`] = "Sales must end after they start.";
            } else if (end > atTime(next.startsAt)) {
                errors[`tiers.${index}.salesEndAt`] = "Sales must end before the event starts.";
            }
            if (tier.type !== "enquire" && before && tier.quantity < (before.sold ?? 0)) {
                errors[`tiers.${index}.quantity`] = "Quantity cannot be below the tickets sold.";
            }
        });
    }
    const visibility = "visibility" in input ? input.visibility : (event.visibility ?? "public");
    const startsAt = "startsAt" in input ? atTime(input.startsAt) : atTime(event.startsAt);
    if (
        input.pick === true &&
        !(event.status === "on_sale" && visibility === "public" && startsAt >= now)
    ) {
        errors.pick = "Only a published, listed event that has not started can be the pick.";
    }
    return errors;
}

// PATCH /admin/events/:id: saves details and/or tiers. It never changes the status.
// A draft may be incomplete; the checks run on what the request changes.
export function updateAdminEvent(id, body) {
    const event = find(id);
    if (!event) return notFound();
    const input = body ?? {};
    const shape = checkShape(input);
    if (Object.keys(shape).length) return invalid(shape);
    if (event.status === "cancelled") {
        return [409, { message: "A cancelled event cannot be changed." }];
    }
    const visibility = "visibility" in input ? input.visibility : (event.visibility ?? "public");

    let tiers = event.tiers;
    if (Array.isArray(input.tiers)) {
        const kept = new Set(input.tiers.map((t) => t.id));
        if (event.tiers.some((t) => (t.sold > 0 || t.booked > 0) && !kept.has(t.id))) {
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
    const fields = {
        ...("title" in input ? { title: text(input.title) } : {}),
        ...(Array.isArray(input.acts) ? { acts: input.acts.map(text).filter(Boolean) } : {}),
        ...("startsAt" in input ? { startsAt: input.startsAt || "" } : {}),
        ...("gatesAt" in input ? { gatesAt: input.gatesAt || "" } : {}),
        ...("venue" in input ? { venue: text(input.venue) } : {}),
        ...("city" in input ? { city: text(input.city) } : {}),
        ...("category" in input ? { category: text(input.category) } : {}),
        ...("ageLimit" in input ? { ageLimit: text(input.ageLimit) } : {}),
        ...("headliner" in input ? { headliner: text(input.headliner) } : {}),
        ...("presentedBy" in input ? { presentedBy: text(input.presentedBy) } : {}),
        ...("description" in input ? { description: text(input.description) } : {}),
        ...("weather" in input ? { weather: text(input.weather) } : {}),
        ...(input.goodToKnow && typeof input.goodToKnow === "object"
            ? { goodToKnow: { ...event.goodToKnow, ...cleanGoodToKnow(input.goodToKnow) } }
            : {}),
        ...("photoId" in input ? { photoId: text(input.photoId) } : {}),
        ...("photoCredit" in input ? { photoCredit: text(input.photoCredit) } : {}),
        ...("goLive" in input ? { goLive: input.goLive || "now" } : {}),
        ...("salesStartAt" in input ? { salesStartAt: input.salesStartAt || null } : {}),
    };
    const problems = checkChange(event, input, { ...event, ...fields });
    // The title is required once the event is published (a draft may be blank).
    if ("title" in input && !text(input.title) && event.status !== "draft") {
        problems.title = "Path `title` is required.";
    }
    if (Object.keys(problems).length) return invalid(problems);

    // One pick at a time: choosing this event takes the highlight from every other one.
    if (visibility === "unlisted") {
        event.pick = false;
    } else if (input.pick === true) {
        for (const other of load()) other.pick = other.id === event.id;
    } else if (input.pick === false) {
        event.pick = false;
    }

    Object.assign(event, {
        ...fields,
        visibility,
        tiers,
        updatedAt: new Date().toISOString(),
    });
    save();
    return [200, { event: present(event) }];
}

// What stops a draft going on sale, in the server's words (readiness.ts).
function publishProblems(event) {
    const problems = [];
    const startsAt = atTime(event.startsAt);
    if (!text(event.title)) problems.push("Add a title.");
    if (!text(event.venue)) problems.push("Add the venue.");
    if (!text(event.city)) problems.push("Add the city.");
    if (!startsAt) problems.push("Set the start time.");
    else if (startsAt <= Date.now()) problems.push("The start time must be in the future.");
    if (atTime(event.gatesAt) >= startsAt)
        problems.push("Gates must open before the event starts.");
    const tiers = event.tiers ?? [];
    if (tiers.length < 1) problems.push("Add at least one ticket tier.");
    if (tiers.length > MAX_TIERS) problems.push(`Use ${MAX_TIERS} tiers or fewer.`);
    for (const tier of tiers) {
        const label = `Tier "${tier.name}"`;
        if (tier.type !== "enquire") {
            if (!(tier.price > 0)) problems.push(`${label}: set a price above 0.`);
            if (!(tier.quantity >= 1 && tier.quantity <= MAX_QUANTITY)) {
                problems.push(`${label}: set a quantity from 1 to 100,000.`);
            }
        }
        const start = atTime(tier.salesStartAt);
        const end = atTime(tier.salesEndAt);
        if (start && end && end <= start)
            problems.push(`${label}: sales must end after they start.`);
        if (end && startsAt && end > startsAt) {
            problems.push(`${label}: sales must end before the event starts.`);
        }
    }
    return problems;
}

// POST /admin/events/:id/publish. An event that is already on sale answers 200 as it is
// ("Publish changes" sends the edits first with PATCH).
export function publishAdminEvent(id) {
    const event = find(id);
    if (!event) return notFound();
    if (event.status === "cancelled") {
        return [409, { message: "A cancelled event cannot be published." }];
    }
    if (event.status === "on_sale") return [200, { event: present(event) }];
    const problems = publishProblems(event);
    if (problems.length) {
        return [422, { message: "This event is not ready to publish.", problems }];
    }
    event.status = "on_sale";
    event.updatedAt = new Date().toISOString();
    save();
    return [200, { event: present(event) }];
}

// POST /admin/events/:id/cancel: the system STARTS a refund for each booking. `refundedCount`
// counts started refunds; `refunded` stays false while any is open (the mock never settles them).
export function cancelAdminEvent(id) {
    const event = find(id);
    if (!event) return notFound();
    if (event.status === "cancelled") {
        return [409, { message: "This event is already cancelled." }];
    }
    event.status = "cancelled";
    event.pick = false;
    event.refundedCount = event.bookingCount;
    event.refundsOpen = event.bookingCount;
    event.updatedAt = new Date().toISOString();
    save();
    return [200, { event: present(event), refundedCount: event.refundedCount }];
}
