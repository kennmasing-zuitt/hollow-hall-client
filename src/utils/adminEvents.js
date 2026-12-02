// Pure helpers for the organiser pages (EBS-14): forms, checks and labels.
// The mock "server" uses them today; the real API will do the same checks later.
// All times are Manila time (PHT, UTC+8, no daylight saving) and stored as +08:00 ISO strings.
import { formatPrice } from "./format.js";

export const STEPS = [
    { key: "details", number: "01", label: "Details" },
    { key: "tickets", number: "02", label: "Tickets and VIP tiers" },
    { key: "publish", number: "03", label: "Publish" },
];

export const STATUS_FILTERS = [
    { key: "", label: "All" },
    { key: "on_sale", label: "On sale" },
    { key: "draft", label: "Draft" },
    { key: "past", label: "Past" },
];

const STATUS_LABELS = {
    draft: "Draft",
    on_sale: "On sale",
    past: "Past",
    cancelled: "Cancelled",
};
const STATUS_KEYS = new Set(Object.keys(STATUS_LABELS));

export const AGE_LIMITS = [
    "All ages",
    "7 and up",
    "13 and up",
    "16 and up",
    "18 and up",
    "21 and up",
];
export const TIER_TYPES = [
    { value: "ga", label: "General admission" },
    { value: "vip", label: "VIP" },
];

// Pick of the week (EBS-19): only a published event that is not past can have the highlight.
export const canBePicked = (status) => status === "on_sale";

// One source for the copy, so the component and the tests agree.
export const PICK_COPY = {
    label: "Pick of the week",
    switchLabel: "Highlight this event",
    help: "Shows in faded colour as Pick of the week on Home and first in listings. One event at a time. Chosen by the team, not paid.",
    isPick: "This event is the Pick of the week.",
    draft: "Publish the event first.",
    closed: "Past and cancelled events cannot have the highlight.",
    unknownReplace: "When you save, the current pick loses the highlight.",
    preview: "Preview · faded colour",
    replace: (title) => `When you save, ${title || "the current pick"} loses the highlight.`,
};

// Who can find the event (EBS-21). Unlisted: not in listings, search or Home; the link works.
export const VISIBILITY_OPTIONS = [
    { value: "public", label: "Public" },
    { value: "unlisted", label: "Unlisted (link only)" },
];

export const VISIBILITY_COPY = {
    label: "Visibility",
    help: "Unlisted events do not show in listings, search or Home. Anyone with the link can book.",
    linkLabel: "Link",
    noPick: "Unlisted events cannot be the Pick of the week.",
    unlisted: "Unlisted",
};

const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;

export function statusLabel(status) {
    return STATUS_LABELS[status] ?? "";
}

// ---- Numbers ---------------------------------------------------------------------------

const countFormatter = new Intl.NumberFormat("en-US");

// "18,420 / 25,000"
export function soldLabel(sold, capacity) {
    return `${countFormatter.format(sold ?? 0)} / ${countFormatter.format(capacity ?? 0)}`;
}

// Short money for the list: 52440000 -> "₱52.4M", 253600 -> "₱254K", 900 -> "₱900".
export function formatGross(amount) {
    const number = Number(amount);
    if (!Number.isFinite(number)) return "";
    const million = (value) => `₱${value.toFixed(1).replace(/\.0$/, "")}M`;
    if (number >= 1_000_000) return million(number / 1_000_000);
    if (number >= 1_000) {
        const thousands = Math.round(number / 1_000);
        return thousands >= 1_000 ? million(1) : `₱${thousands}K`;
    }
    return formatPrice(number);
}

// ---- PHT date and time <-> ISO ---------------------------------------------------------

// The Manila wall clock of an instant as "YYYY-MM-DDTHH:MM", or "" when there is none.
function phtLocal(iso) {
    const time = Date.parse(iso ?? "");
    if (Number.isNaN(time)) return "";
    return new Date(time + PHT_OFFSET_MS).toISOString().slice(0, 16);
}

// "2026-04-18" for <input type="date">
export const toDateInput = (iso) => phtLocal(iso).slice(0, 10);
// "18:00" for <input type="time">
export const toTimeInput = (iso) => phtLocal(iso).slice(11, 16);
// "2026-04-18T18:00" for <input type="datetime-local">
export const toDateTimeInput = (iso) => phtLocal(iso);

// ("2026-04-18", "18:00") -> "2026-04-18T18:00:00+08:00"; "" when either is missing.
export function fromPht(date, time) {
    return date && time ? `${date}T${time}:00+08:00` : "";
}

// "2026-04-18T18:00" -> "2026-04-18T18:00:00+08:00"; null when empty.
export function fromDateTimeInput(value) {
    return value ? `${value}:00+08:00` : null;
}

// ---- Forms -----------------------------------------------------------------------------

let tierCounter = 0;

// A blank tier for "+ Add tier". The id is made here and kept by the server.
export function newTier() {
    tierCounter += 1;
    const random = globalThis.crypto?.randomUUID?.().slice(0, 8) ?? String(Date.now());
    return {
        id: `tier_${random}_${tierCounter}`,
        name: "",
        type: "ga",
        price: null,
        quantity: null,
        sold: 0,
        salesStartAt: null,
        salesEndAt: null,
        benefits: [],
        waitlist: false,
    };
}

// The details fields as the form shows them (date and times are separate inputs).
export function detailsOf(event) {
    return {
        title: event.title ?? "",
        acts: [...(event.acts ?? [])],
        date: toDateInput(event.startsAt),
        gatesTime: toTimeInput(event.gatesAt),
        showTime: toTimeInput(event.startsAt),
        venue: event.venue ?? "",
        ageLimit: event.ageLimit ?? "",
        photoId: event.photoId ?? "",
    };
}

// The whole edit form: details plus tiers. A copy, so editing never touches the saved event.
export function toDraft(event) {
    return {
        ...detailsOf(event),
        pick: Boolean(event.pick),
        visibility: event.visibility === "unlisted" ? "unlisted" : "public",
        tiers: (event.tiers ?? []).map((tier) => ({
            ...tier,
            benefits: [...tier.benefits],
            waitlist: tier.waitlist === true,
        })),
    };
}

// The draft as the API takes it (PATCH /admin/events/:id).
export function toPayload(draft) {
    return {
        title: draft.title.trim(),
        acts: draft.acts,
        startsAt: fromPht(draft.date, draft.showTime),
        gatesAt: fromPht(draft.date, draft.gatesTime),
        venue: draft.venue.trim(),
        ageLimit: draft.ageLimit,
        photoId: draft.photoId,
        pick: Boolean(draft.pick),
        visibility: draft.visibility,
        tiers: draft.tiers,
    };
}

const blank = (value) => !String(value ?? "").trim();

// Errors by field name; {} when the details are complete.
export function validateDetails(details) {
    const errors = {};
    if (blank(details.title)) errors.title = "Enter the event title.";
    else if (details.title.trim().length > 120)
        errors.title = "Keep the title under 120 characters.";
    if (blank(details.date)) errors.date = "Choose the event date.";
    if (blank(details.gatesTime)) errors.gatesTime = "Enter the time gates open.";
    if (blank(details.showTime)) errors.showTime = "Enter the time the show starts.";
    if (!errors.gatesTime && !errors.showTime && details.gatesTime > details.showTime) {
        errors.gatesTime = "Gates must open before the show starts.";
    }
    if (blank(details.venue)) errors.venue = "Enter the venue.";
    if (blank(details.ageLimit)) errors.ageLimit = "Choose an age limit.";
    return errors;
}

// Errors by field name; {} when the tier is complete. `sold` is what the server counted.
export function validateTier(tier) {
    const errors = {};
    if (blank(tier.name)) errors.name = "Enter a tier name.";
    else if (tier.name.trim().length > 60) errors.name = "Keep the name under 60 characters.";
    if (!["ga", "vip"].includes(tier.type)) errors.type = "Choose General admission or VIP.";
    if (!Number.isFinite(tier.price) || tier.price <= 0) {
        errors.price = "Enter a price above ₱0.";
    }
    if (!Number.isInteger(tier.quantity) || tier.quantity < 1) {
        errors.quantity = "Enter a whole number of tickets, 1 or more.";
    } else if (tier.quantity < (tier.sold ?? 0)) {
        errors.quantity = `${tier.sold} tickets are already sold. Enter at least that many.`;
    }
    const start = Date.parse(tier.salesStartAt ?? "");
    const end = Date.parse(tier.salesEndAt ?? "");
    if (Number.isNaN(start)) errors.salesStartAt = "Choose when sales start.";
    if (Number.isNaN(end)) errors.salesEndAt = "Choose when sales end.";
    else if (!Number.isNaN(start) && end <= start) {
        errors.salesEndAt = "Sales must end after they start.";
    }
    return errors;
}

// ---- Publish check ---------------------------------------------------------------------

// What must be true before an event goes on sale. Takes the event as the API shapes it.
// Returns [{ key, label, ok }]. The server repeats this check.
export function readyCheck(event) {
    const tiers = event.tiers ?? [];
    const showAt = Date.parse(event.startsAt ?? "");
    const tiersValid = tiers.length > 0 && tiers.every((tier) => !hasErrors(validateTier(tier)));
    const windowOk =
        tiers.length > 0 &&
        !Number.isNaN(showAt) &&
        tiers.every((tier) => Date.parse(tier.salesEndAt ?? "") <= showAt);
    return [
        { key: "cover", label: "Cover photo chosen", ok: Boolean(event.photoId) },
        {
            key: "details",
            label: "Title, date, times, venue and age limit",
            ok: !hasErrors(validateDetails(detailsOf(event))),
        },
        { key: "tiers", label: "At least 1 ticket tier", ok: tiers.length > 0 },
        {
            key: "tiers-valid",
            label: "Every tier has a name, price, quantity and sales window",
            ok: tiersValid,
        },
        { key: "window", label: "Ticket sales end before the show", ok: windowOk },
    ];
}

export const isReady = (items) => items.every((item) => item.ok);

export function hasErrors(errors) {
    return Object.keys(errors).length > 0;
}

// ---- List address ----------------------------------------------------------------------

const first = (value) => (Array.isArray(value) ? value[0] : value);

// ?q=&status=&page= for the organiser Events list. Junk values fall back to defaults.
export function parseAdminQuery(query = {}) {
    const q = typeof first(query.q) === "string" ? first(query.q).trim().slice(0, 100) : "";
    const status = String(first(query.status) ?? "");
    const page = Number(first(query.page));
    return {
        q,
        status: STATUS_KEYS.has(status) ? status : "",
        page: Number.isInteger(page) && page > 1 ? page : 1,
    };
}

export function toAdminQuery(state = {}) {
    const clean = parseAdminQuery(state);
    const query = {};
    if (clean.q) query.q = clean.q;
    if (clean.status) query.status = clean.status;
    if (clean.page > 1) query.page = String(clean.page);
    return query;
}
