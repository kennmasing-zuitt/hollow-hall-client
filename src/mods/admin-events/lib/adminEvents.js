// Pure helpers for the organiser pages (EBS-14): forms, checks and labels.
// The checks here are early help only: every save and publish still goes to the server
// (hollow-hall-server v1.3.0), and its answer wins. The mock "server" keeps its own copy of the limits.
// All times are Manila time (PHT, UTC+8, no daylight saving) and stored as +08:00 ISO strings.
import { formatPrice } from "../../../lib/format.js";

// `short` is the word on the small-screen tick strip.
export const STEPS = [
    { key: "details", number: "01", label: "Details", short: "Details" },
    { key: "tickets", number: "02", label: "Tickets and VIP tiers", short: "Tickets" },
    { key: "publish", number: "03", label: "Publish", short: "Publish" },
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

// The server's limits (eventPatch.dto.ts, tierInput.dto.ts, event.model.ts).
export const EVENT_LIMITS = {
    title: 120,
    description: 200,
    headliner: 80,
    presentedBy: 120,
    venue: 120,
    city: 60,
    acts: 12,
    actLength: 60,
    tiers: 5,
    tierName: 60,
    quantity: 100000,
};
// TODO(EBS-97): mirrors the server's fixed list (EVENT_CATEGORIES in event.model.ts).
export const EVENT_CATEGORIES = ["P-Pop", "OPM", "Bands", "Comedy", "Festivals"];

export const AGE_LIMITS = [
    "All ages",
    "7 and up",
    "13 and up",
    "16 and up",
    "18 and up",
    "21 and up",
];
export const WEATHER_OPTIONS = ["Open-air", "Covered", "Indoor"];

export const TIER_TYPES = [
    { value: "ga", label: "General admission" },
    { value: "vip", label: "VIP" },
    { value: "enquire", label: "Skybox (on request)" },
];

// The four "Good to know" switches and where they start (Figma: ID off, the rest on).
export const GOOD_TO_KNOW = [
    { key: "idRequired", label: "Valid ID required at entry" },
    { key: "filmed", label: "Event is filmed or photographed" },
    { key: "parking", label: "Parking on site" },
    { key: "pwd", label: "PWD lane" },
];
export const GOOD_TO_KNOW_DEFAULTS = { idRequired: false, filmed: true, parking: true, pwd: true };

// Copy for the editor steps, in one place so the components and the tests agree.
export const EDITOR_COPY = {
    lineupHelp: "Shown as text on the event page, never as an image.",
    tiersIntro:
        "Perks you add here fill the Compare table on the VIP page. Prices are all-in (fees included).",
    bundlesNote:
        "Bundles (Buddy Pack, Supporter, VIP Pair) are set up in the next version of this screen.",
    uploadReplace: "Your upload · Replace",
    uploadEmpty: "Upload a photo",
    looksIntro: "The site makes three looks from your one photo.",
    creditLabel: "Photo credit (shown on the poster)",
};
export const COVER_LOOKS = [
    { place: "poster", caption: "Poster · Red" },
    { place: "card", caption: "Cards · Mono" },
    { place: "pick", caption: "Pick · Muted" },
];

// Pick of the week (EBS-19): only a published event that is not past can have the highlight.
export const canBePicked = (status) => status === "on_sale";

// One source for the copy, so the component and the tests agree.
export const PICK_COPY = {
    label: "Pick of the week",
    switchLabel: "Highlight this event",
    // The sentence in the Figma frame; `replaces` adds "this replaces BINI" when another event has it.
    help: (replaces = "") =>
        `Shows in muted colour as "Pick of the week" on Home and first in listings. One event at a time${
            replaces ? `; this replaces ${replaces}` : ""
        }. Picked by the team, not paid.`,
    // The shorter line under 768px.
    helpShort: (replaces = "") =>
        `Faded colour on Home and first in listings. One at a time${
            replaces ? `; replaces ${replaces}` : ""
        }. Team pick, not paid.`,
    isPick: "This event is the Pick of the week.",
    draft: "Publish the event first.",
    closed: "Past and cancelled events cannot have the highlight.",
    unknownReplace: "When you save, the current pick loses the highlight.",
    preview: "Preview · muted colour",
    replace: (title) => `When you save, ${title || "the current pick"} loses the highlight.`,
};

// Who can find the event (EBS-21). Unlisted: not in listings, search or Home; the link works.
export const VISIBILITY_OPTIONS = [
    { value: "public", label: "Public", short: "Public" },
    { value: "unlisted", label: "Unlisted (link only)", short: "Unlisted" },
];

export const VISIBILITY_COPY = {
    label: "Visibility",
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

// ---- Date and time as text (the editor shows them as plain mono text, no native pickers) ----

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pad2 = (value) => String(value).padStart(2, "0");

// The calendar date if it exists ("2026-02-31" does not), else "".
function realDate(year, month, day) {
    const date = new Date(Date.UTC(year, month - 1, day));
    const ok =
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day;
    return ok ? date : null;
}

// "2026-04-18" -> "Sat, Apr 18, 2026"; "" when it is not a date.
export function formatDateText(date) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? "");
    const found = match && realDate(Number(match[1]), Number(match[2]), Number(match[3]));
    if (!found) return "";
    return `${WEEKDAYS[found.getUTCDay()]}, ${MONTHS[found.getUTCMonth()]} ${found.getUTCDate()}, ${found.getUTCFullYear()}`;
}

const monthNumber = (word) =>
    MONTHS.findIndex((m) => m.toLowerCase() === word.slice(0, 3).toLowerCase()) + 1;

// "Sat, Apr 18, 2026" (weekday optional) or "2026-04-18" -> "2026-04-18"; "" when it is not a date.
export function parseDateText(text) {
    const value = String(text ?? "").trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (iso) {
        return realDate(Number(iso[1]), Number(iso[2]), Number(iso[3])) ? value : "";
    }
    const match = /^(?:[A-Za-z]{3,9},?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(value);
    const month = match ? monthNumber(match[1]) : 0;
    if (!match || !month) return "";
    const year = Number(match[3]);
    const day = Number(match[2]);
    return realDate(year, month, day) ? `${year}-${pad2(month)}-${pad2(day)}` : "";
}

// "9:00" or "09:00" -> "09:00" (24-hour); "" when it is not a time.
export function normalizeTime(text) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(text ?? "").trim());
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return "";
    return `${pad2(match[1])}:${match[2]}`;
}

// An error text for a time that is typed but not 24-hour; "" when it is fine or empty.
export function validateTime(text) {
    if (!String(text ?? "").trim()) return "";
    return normalizeTime(text) ? "" : "Use 24-hour time, like 18:00.";
}

// "Mar 3 · 10:00" (no year) or "Mar 3, 10:00 PHT", for the sales start and end fields.
export function formatDateTimeText(iso, { year = false, suffix = "", separator = " · " } = {}) {
    const local = phtLocal(iso);
    if (!local) return "";
    const [date, time] = local.split("T");
    const [y, m, d] = date.split("-").map(Number);
    return `${MONTHS[m - 1]} ${d}${year ? `, ${y}` : ""}${separator}${time}${suffix}`;
}

// The reverse. Accepts "Mar 3 · 10:00", "Mar 3, 10:00 PHT", "Mar 3, 2026 · 10:00" and a leading
// weekday. A missing year is the year of `fallbackIso`, else of today (Manila). null when invalid.
export function parseDateTimeText(text, fallbackIso = "") {
    const value = String(text ?? "")
        .trim()
        .replace(/\s*PHT$/i, "");
    const match =
        /^(?:[A-Za-z]{3,9},?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?\s*(?:[·,@-]|\s)\s*(\d{1,2}:\d{2})$/.exec(
            value,
        );
    const month = match ? monthNumber(match[1]) : 0;
    const time = match ? normalizeTime(match[4]) : "";
    if (!match || !month || !time) return null;
    const year =
        Number(match[3]) ||
        Number((phtLocal(fallbackIso) || phtLocal(new Date().toISOString())).slice(0, 4));
    const day = Number(match[2]);
    if (!realDate(year, month, day)) return null;
    return `${year}-${pad2(month)}-${pad2(day)}T${time}:00+08:00`;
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
        ageRule: "",
        releaseLabel: "",
        boxes: null,
        enquiries: 0,
    };
}

// The details fields as the form shows them (date and times are plain text).
export function detailsOf(event) {
    return {
        title: event.title ?? "",
        headliner: event.headliner ?? "",
        presentedBy: event.presentedBy ?? "",
        description: event.description ?? "",
        acts: [...(event.acts ?? [])],
        date: formatDateText(toDateInput(event.startsAt)),
        gatesTime: toTimeInput(event.gatesAt),
        showTime: toTimeInput(event.startsAt),
        venue: event.venue ?? "",
        city: event.city ?? "",
        category: event.category ?? "",
        ageLimit: event.ageLimit ?? "",
        weather: event.weather ?? "",
        goodToKnow: { ...GOOD_TO_KNOW_DEFAULTS, ...event.goodToKnow },
        photoId: event.photoId ?? "",
        photoCredit: event.photoCredit ?? "",
    };
}

// The earliest sales start over the tiers, for events that have no event-level one yet.
const earliestStart = (tiers) =>
    (tiers ?? [])
        .map((tier) => tier.salesStartAt)
        .filter((at) => !Number.isNaN(Date.parse(at ?? "")))
        .sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;

// The whole edit form: details plus tiers. A copy, so editing never touches the saved event.
export function toDraft(event) {
    return {
        ...detailsOf(event),
        pick: Boolean(event.pick),
        visibility: event.visibility === "unlisted" ? "unlisted" : "public",
        // "now" or an ISO time
        goLive: event.goLive ?? "now",
        salesStartAt: event.salesStartAt ?? earliestStart(event.tiers),
        tiers: (event.tiers ?? []).map((tier) => ({
            ...tier,
            benefits: [...tier.benefits],
            waitlist: tier.waitlist === true,
        })),
    };
}

// The draft as the API takes it (PATCH /admin/events/:id). The date and times stay ISO (+08:00).
export function toPayload(draft) {
    const date = parseDateText(draft.date);
    return {
        title: draft.title.trim(),
        headliner: (draft.headliner ?? "").trim(),
        presentedBy: (draft.presentedBy ?? "").trim(),
        description: (draft.description ?? "").trim(),
        acts: draft.acts,
        startsAt: fromPht(date, normalizeTime(draft.showTime)),
        gatesAt: fromPht(date, normalizeTime(draft.gatesTime)),
        // Flat venue fields, like the server: venueName/Address/Detail are not sent, so the
        // stored values stay.
        venue: draft.venue.trim(),
        city: (draft.city ?? "").trim(),
        category: draft.category ?? "",
        ageLimit: draft.ageLimit,
        weather: draft.weather ?? "",
        goodToKnow: { ...GOOD_TO_KNOW_DEFAULTS, ...draft.goodToKnow },
        photoId: draft.photoId,
        photoCredit: (draft.photoCredit ?? "").trim(),
        pick: Boolean(draft.pick),
        visibility: draft.visibility,
        goLive: draft.goLive ?? "now",
        salesStartAt: draft.salesStartAt ?? null,
        tiers: draft.tiers,
    };
}

const blank = (value) => !String(value ?? "").trim();

// The start of the show as an ISO time, or "" while the date or time is missing.
export const startsAtOf = (details) =>
    fromPht(parseDateText(details.date), normalizeTime(details.showTime));

// Errors by field name; {} when the details are complete. `saved` is the event as the server
// has it: like the server, only a start that CHANGED must be in the future.
export function validateDetails(details, { saved = null, now = Date.now() } = {}) {
    const errors = {};
    const over = (key, max, text) => {
        if (String(details[key] ?? "").trim().length > max) errors[key] = text;
    };
    if (blank(details.title)) errors.title = "Enter the event title.";
    else over("title", EVENT_LIMITS.title, "Keep the title under 120 characters.");
    over("headliner", EVENT_LIMITS.headliner, "Use 80 characters or fewer.");
    over("presentedBy", EVENT_LIMITS.presentedBy, "Use 120 characters or fewer.");
    over("description", EVENT_LIMITS.description, "Use 200 characters or fewer.");
    if (blank(details.date)) errors.date = "Choose the event date.";
    else if (!parseDateText(details.date)) errors.date = "Use a date like Sat, Apr 18, 2026.";
    if (blank(details.gatesTime)) errors.gatesTime = "Enter the time gates open.";
    else if (validateTime(details.gatesTime)) errors.gatesTime = validateTime(details.gatesTime);
    if (blank(details.showTime)) errors.showTime = "Enter the time the show starts.";
    else if (validateTime(details.showTime)) errors.showTime = validateTime(details.showTime);
    if (
        !errors.gatesTime &&
        !errors.showTime &&
        normalizeTime(details.gatesTime) >= normalizeTime(details.showTime)
    ) {
        errors.gatesTime = "Gates must open before the show starts.";
    }
    if (!errors.date && !errors.showTime) {
        const startsAt = startsAtOf(details);
        const changed = Date.parse(startsAt) !== Date.parse(saved?.startsAt ?? "");
        if (startsAt && changed && Date.parse(startsAt) <= now) {
            errors.showTime = "Pick a time in the future.";
        }
    }
    if (blank(details.venue)) errors.venue = "Enter the venue.";
    else over("venue", EVENT_LIMITS.venue, "Use 120 characters or fewer.");
    if (blank(details.city)) errors.city = "Enter the city.";
    else over("city", EVENT_LIMITS.city, "Use 60 characters or fewer.");
    if (details.category && !EVENT_CATEGORIES.includes(details.category)) {
        errors.category = `Choose one of: ${EVENT_CATEGORIES.join(", ")}.`;
    }
    if (blank(details.ageLimit)) errors.ageLimit = "Choose an age limit.";
    const acts = details.acts ?? [];
    if (acts.length > EVENT_LIMITS.acts) errors.acts = "Use 12 items or fewer.";
    else if (acts.some((act) => String(act).trim().length > EVENT_LIMITS.actLength)) {
        errors.acts = "Use 60 characters or fewer.";
    }
    return errors;
}

// Errors by field name; {} when the tier is complete. `sold` is what the server counted.
// A Skybox ("enquire") tier has no price or quantity: buyers send an enquiry instead.
// `startsAt` (ISO, optional) is the start of the show: sales cannot end after it.
export function validateTier(tier, startsAt = "") {
    const errors = {};
    const enquire = tier.type === "enquire";
    if (blank(tier.name)) errors.name = "Enter a tier name.";
    else if (tier.name.trim().length > EVENT_LIMITS.tierName) {
        errors.name = "Keep the name under 60 characters.";
    }
    if (!TIER_TYPES.some((type) => type.value === tier.type)) {
        errors.type = "Choose General admission, VIP or Skybox.";
    }
    if (!enquire) {
        if (!Number.isFinite(tier.price) || tier.price <= 0) {
            errors.price = "Enter a price above ₱0.";
        } else if (Math.abs(Math.round(tier.price * 100) - tier.price * 100) > 1e-6) {
            errors.price = "Price can have at most 2 decimals.";
        }
        if (!Number.isInteger(tier.quantity) || tier.quantity < 1) {
            errors.quantity = "Enter a whole number of tickets, 1 or more.";
        } else if (tier.quantity > EVENT_LIMITS.quantity) {
            errors.quantity = "Quantity must be 100,000 or fewer.";
        } else if (tier.quantity < (tier.sold ?? 0)) {
            errors.quantity = `${tier.sold} tickets are already sold. Enter at least that many.`;
        }
    }
    const start = Date.parse(tier.salesStartAt ?? "");
    const end = Date.parse(tier.salesEndAt ?? "");
    if (!enquire) {
        if (Number.isNaN(start)) errors.salesStartAt = "Choose when sales start.";
        if (Number.isNaN(end)) errors.salesEndAt = "Choose when sales end.";
    }
    if (!Number.isNaN(start) && !Number.isNaN(end) && end <= start) {
        errors.salesEndAt = "Sales must end after they start.";
    } else if (!Number.isNaN(end) && end > Date.parse(startsAt)) {
        errors.salesEndAt = "Sales must end before the event starts.";
    }
    return errors;
}

// Errors by tier id for the tiers that have a problem: { [id]: { price: "..." } }.
export function validateTiers(tiers, startsAt = "") {
    return Object.fromEntries(
        tiers
            .map((tier) => [tier.id, validateTier(tier, startsAt)])
            .filter(([, errors]) => hasErrors(errors)),
    );
}

// The server's text for too many tiers; "" while the count is fine.
export const tierCountError = (tiers) =>
    tiers.length > EVENT_LIMITS.tiers ? `Use ${EVENT_LIMITS.tiers} tiers or fewer.` : "";

// A tier with every ticket sold (a Skybox is not counted in tickets).
export const isSoldOut = (tier) =>
    tier.type !== "enquire" && tier.quantity > 0 && (tier.sold ?? 0) >= tier.quantity;

// ---- Publish check ---------------------------------------------------------------------

// What must be true before an event goes on sale. Takes the event as the API shapes it.
// Returns [{ key, label, ok, neutral? }]. The server repeats this check and its answer wins.
// A `neutral` line is information only (the optional seat map): it never blocks Publish.
// `saved` is the event as the server has it: one that is already published keeps its start, as on
// the server (only a draft must start in the future to go on sale).
export function readyCheck(event, { saved = null, now = Date.now() } = {}) {
    const tiers = event.tiers ?? [];
    const showAt = Date.parse(event.startsAt ?? "");
    const tiersValid =
        tiers.length > 0 &&
        tiers.length <= EVENT_LIMITS.tiers &&
        Object.keys(validateTiers(tiers, event.startsAt ?? "")).length === 0;
    return [
        { key: "cover", label: "Cover photo and credit", ok: Boolean(event.photoId) },
        {
            key: "details",
            label: "Date, gates and venue",
            ok:
                !hasErrors(validateDetails(detailsOf(event), { saved: saved ?? event, now })) &&
                (showAt > now || (saved != null && saved.status !== "draft")),
        },
        {
            key: "tiers",
            label:
                tiers.length > 0
                    ? `${tiers.length} ${tiers.length === 1 ? "tier" : "tiers"}, prices all-in`
                    : "At least 1 ticket tier",
            ok: tiersValid,
        },
        // TODO(EBS-45): the cancellation policy is fixed (paid tickets go through the organiser).
        {
            key: "cancellation",
            label: "Cancellation policy: paid tickets via organiser",
            // the shorter words on the 390 frame
            short: "Cancellation policy",
            ok: true,
        },
        { key: "seatmap", label: "Seat map (optional, not used)", ok: true, neutral: true },
    ];
}

// What the Refunded column of a cancelled event says. "Refunded" only when the server says every
// refund is settled; "Refunds started" while the provider has not confirmed them.
export function refundLabel(event) {
    const started = Number(event.refundedCount) || 0;
    if (event.refunded === true && started > 0) return "Refunded";
    if (started > 0) return "Refunds started";
    return "—";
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
