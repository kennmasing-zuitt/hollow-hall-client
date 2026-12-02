// Pure helpers for the VIP pages (EBS-7).
import { isSelectable, tierAvailability, tierMeta } from "./booking.js";
import { formatDateMixed, formatTime } from "./format.js";

export const GA_TIER_ID = "ga";

export const isVipTier = (tier) => Boolean(tier?.vip);

export const vipTiers = (event) => (event?.tiers ?? []).filter(isVipTier);

export const hasVip = (event) => vipTiers(event).length > 0;

export const gaTier = (event) =>
    (event?.tiers ?? []).find((tier) => tier.id === GA_TIER_ID) ?? null;

// The VIP tier chosen when a page opens: the first one on sale. "" when none can be bought.
export function defaultVipTierId(event, now = new Date()) {
    return vipTiers(event).find((tier) => isSelectable(tier, now))?.id ?? "";
}

// The VIP tier that ?tier=<id> names, but only when it is a VIP tier on sale; otherwise the default.
export function resolveVipTierId(event, wantedId, now = new Date()) {
    const wanted = vipTiers(event).find((tier) => tier.id === wantedId);
    return wanted && isSelectable(wanted, now) ? wanted.id : defaultVipTierId(event, now);
}

// Rows for the "Three ways in" list, in the order the event lists its tiers.
// kind: "ga" | "vip" | "request" | "other".
export function compareRows(event, now = new Date()) {
    return (event?.tiers ?? []).map((tier) => {
        const vip = isVipTier(tier);
        let kind = "other";
        if (tier.id === GA_TIER_ID) kind = "ga";
        else if (vip) kind = "vip";
        else if (tier.onRequest) kind = "request";
        const benefits = vip ? (tier.benefits ?? []) : [];
        return {
            id: tier.id,
            name: tier.name,
            kind,
            price: Number.isFinite(tier.price) ? tier.price : null,
            availability: tierAvailability(tier, now),
            selectable: isSelectable(tier, now),
            benefits,
            note: kind === "ga" ? "Admission only" : "",
        };
    });
}

// "14:00" gets the PHT suffix; free text such as "After the show" stays as written.
export const storyTime = (time) => (/^\d{2}:\d{2}$/.test(String(time)) ? `${time} PHT` : time);

const SMALL_WORDS = new Set(["a", "an", "and", "at", "in", "of", "on", "or", "the", "to"]);

// "WAKAS AT SIMULA" -> "Wakas at Simula". Titles that already have lower case stay as written.
function mixedCase(text) {
    if (/[a-z]/.test(text)) return text;
    return text
        .toLowerCase()
        .split(" ")
        .map((word, i) =>
            i > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1),
        )
        .join(" ");
}

// Line 2 of the VIP tickets strip: "SB19 · Wakas at Simula · Sat, Apr 18 · Gate 1 from 15:00 PHT".
export function stripLine(event) {
    if (!event) return "";
    const title = mixedCase(String(event.title ?? ""));
    const lead = event.acts?.[0];
    const name = lead && !title.includes(lead) ? `${lead} · ${title}` : title;
    const parts = [name, formatDateMixed(event.startsAt)];
    if (event.doorsAt) parts.push(`Gate 1 from ${formatTime(event.doorsAt)}`);
    return parts.filter(Boolean).join(" · ");
}

// The back link text in the VIP hero: "SB19 · WAKAS AT SIMULA" (lead act + title, upper case).
// The act is left out when the title already has it.
export function backLabel(event) {
    if (!event) return "";
    const title = String(event.title ?? "").toUpperCase();
    const lead = String(event.acts?.[0] ?? "").toUpperCase();
    return lead && !title.includes(lead) ? `${lead} · ${title}` : title;
}

// The label over the VIP price: "VIP STANDING · TIER 1 · 38 LEFT". `number` is the tier's place
// among the VIP tiers, from 1.
export const tierLine = (tier, number = 1, now = new Date()) =>
    `${String(tier?.name ?? "").toUpperCase()} · ${tierMeta(tier, number - 1, now)}`;

// The first four steps that have a clock time (the page leaves out "After the last song").
export const perkSteps = (event) =>
    (event?.vipStory ?? []).filter((step) => /^\d{2}:\d{2}$/.test(String(step.time))).slice(0, 4);

// One-line caption under a thumbnail: the short caption when the step has one.
export const perkCaption = (step) => step?.caption ?? step?.title ?? "";
