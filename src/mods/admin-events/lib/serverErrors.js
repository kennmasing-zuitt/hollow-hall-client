// What the server's answer to a failed organiser request means for the editor (EBS-97).
// hollow-hall-server v1.3.0 answers 401/403 before any work, 404 for an unknown event, 409 with
// { message }, and 422 with { message, errors: { field: text } } (or { problems: [text] } when
// publishing). Field names are the client's own: `title`, `startsAt`, `gatesAt`, `venue`, `city`,
// `acts.3`, `faq.0.q`, `tiers`, `tiers.0.quantity`, `tiers.1.price`, `tiers.0.salesEndAt`.
import { normalizeTime, parseDateText } from "./adminEvents.js";

export const CONNECTION_TEXT = "Check your connection and try again.";

// session: 401 (api.js already sends the user to sign in) | forbidden: 403 | invalid: 422 |
// conflict: 409 | missing: 404 | unknown: no answer or 5xx
export function errorKind(error) {
    const status = error?.response?.status;
    if (status === 401) return "session";
    if (status === 403) return "forbidden";
    if (status === 404) return "missing";
    if (status === 409) return "conflict";
    if (status === 422) return "invalid";
    return "unknown";
}

// The server's own sentence, when it sent one.
export const serverMessage = (error) => {
    const message = error?.response?.data?.message;
    return typeof message === "string" ? message : "";
};

// Fields the Details step shows an error for (same names in the form and on the server).
const DETAIL_FIELDS = new Set([
    "title",
    "headliner",
    "presentedBy",
    "description",
    "venue",
    "city",
    "category",
    "ageLimit",
    "weather",
    "photoCredit",
]);
// Fields a tier row shows an error for.
const TIER_FIELDS = new Set(["name", "type", "price", "quantity", "salesStartAt", "salesEndAt"]);
// A short name in front of a server sentence that has no field of its own on screen.
const OTHER_LABELS = {
    acts: "Lineup",
    faq: "FAQ",
    tiers: "Tickets",
    pick: "Pick of the week",
    visibility: "Visibility",
    goLive: "Go live",
    salesStartAt: "Sales start",
};

// Splits the 422 `errors` of a save over the editor:
//   details: { [field]: text } for the Details step,
//   tiers:   { [tierId]: { [field]: text } } for the tier rows (the payload keeps the draft order),
//   other:   [text] for everything that has no field on screen.
export function mapEventErrors(error, draft = {}) {
    const result = { details: {}, tiers: {}, other: [] };
    const errors = error?.response?.data?.errors;
    if (errorKind(error) !== "invalid" || !errors || typeof errors !== "object") return result;
    const tiers = draft.tiers ?? [];
    for (const [key, text] of Object.entries(errors)) {
        if (typeof text !== "string") continue;
        const [head, index, field] = key.split(".");
        if (key === "startsAt") {
            const dateOk = parseDateText(draft.date) && normalizeTime(draft.showTime);
            result.details[dateOk ? "showTime" : "date"] = text;
        } else if (key === "gatesAt") {
            result.details.gatesTime = text;
        } else if (DETAIL_FIELDS.has(key)) {
            result.details[key] = text;
        } else if (head === "tiers" && tiers[Number(index)] && TIER_FIELDS.has(field)) {
            const id = tiers[Number(index)].id;
            result.tiers[id] = { ...result.tiers[id], [field]: text };
        } else {
            const label = OTHER_LABELS[head];
            result.other.push(label ? `${label}: ${text}` : text);
        }
    }
    return result;
}

// The sentence for a failed write: the server's own for a 409, 403 or 404, the plain "check the
// highlighted fields" for a 422, and `fallback` (a connection text) when there was no answer.
export function failureText(error, fallback) {
    const kind = errorKind(error);
    if (kind === "invalid") return serverMessage(error) || "Check the highlighted fields.";
    if (kind === "conflict" || kind === "forbidden" || kind === "missing") {
        return serverMessage(error) || fallback;
    }
    return fallback;
}
