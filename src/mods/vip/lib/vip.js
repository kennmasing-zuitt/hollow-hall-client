// Pure helpers for the VIP pages (EBS-7).
import { isSelectable, tierMeta } from "../../bookings/lib/booking.js";
import { formatDateMixed, formatTime } from "../../../lib/format.js";

export const GA_TIER_ID = "ga";

export const isVipTier = (tier) => Boolean(tier?.vip);

// The VIP tiers a buyer can pick on the page. The server marks the Skybox `vip: true` too, but it is
// sold by enquiry only (`onRequest`, price null), so it is not a VIP ticket tier.
export const vipTiers = (event) =>
    (event?.tiers ?? []).filter((tier) => isVipTier(tier) && !tier.onRequest);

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

const isSoldOut = (tier) =>
    Boolean(tier?.soldOut) || (Number.isFinite(tier?.remaining) && tier.remaining <= 0);

// The first tier that is sold by enquiry only (the Skybox), or null.
export const skyboxTier = (event) => (event?.tiers ?? []).find((tier) => tier.onRequest) ?? null;

// The number in every "TIER n" on the VIP page: the tier's admin order (`sortOrder`) when it is a
// whole number from 1, else its place in the event's tier list (from 1). A tier the admin never
// saved arrives with `sortOrder: 0`, which must not print as "TIER 0". The hero label, the rows
// and the tickets page all use this.
export function tierNumber(tier, tiers = []) {
    if (Number.isInteger(tier?.sortOrder) && tier.sortOrder >= 1) return tier.sortOrder;
    return (
        Math.max(
            0,
            tiers.findIndex((t) => t.id === tier?.id),
        ) + 1
    );
}

// The small line under the price in a "Three ways in" row: "TIER 1 · 38 LEFT", "SOLD OUT".
// `number` is the tier's number (see tierNumber).
// Unlike tierMeta this never adds "SALES END ...": the Figma rows do not show it.
export function rowMeta(tier, number = 1) {
    if (isSoldOut(tier)) return "SOLD OUT";
    const parts = [`TIER ${number}`];
    if (Number.isFinite(tier?.remaining)) parts.push(`${tier.remaining} LEFT`);
    return parts.join(" · ");
}

// Rows for the "Three ways in" list, in the order the event lists its tiers. Tiers sold by
// enquiry (the Skybox) have their own block and are not rows.
// kind: "ga" | "vip" | "other".
// cta: "selected" (the tier picked on the page), "ga" (Choose GA) or null. A sold-out row has no
// action: the server has no buyer waitlist.
export function compareRows(event, selectedId = "", now = new Date()) {
    const all = event?.tiers ?? [];
    return all
        .filter((tier) => !tier.onRequest)
        .map((tier) => {
            let kind = "other";
            if (tier.id === GA_TIER_ID) kind = "ga";
            else if (isVipTier(tier)) kind = "vip";
            const selected = Boolean(selectedId) && tier.id === selectedId;
            const soldOut = isSoldOut(tier);
            const selectable = isSelectable(tier, now);
            let cta = null;
            if (selected) cta = "selected";
            else if (kind === "ga" && selectable) cta = "ga";
            return {
                id: tier.id,
                name: tier.name,
                kind,
                price: Number.isFinite(tier.price) ? tier.price : null,
                selectable,
                selected,
                soldOut,
                meta: rowMeta(tier, tierNumber(tier, all)),
                cta,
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

// The label over the VIP price: "VIP STANDING · TIER 2 · 38 LEFT". `number` is the tier's number
// (see tierNumber), the same one its "Three ways in" row shows.
export const tierLine = (tier, number = 1, now = new Date()) =>
    `${String(tier?.name ?? "").toUpperCase()} · ${tierMeta(tier, number - 1, now)}`;

// The first four steps that have a clock time (the page leaves out "After the last song").
export const perkSteps = (event) =>
    (event?.vipStory ?? []).filter((step) => /^\d{2}:\d{2}$/.test(String(step.time))).slice(0, 4);

// One-line caption under a thumbnail: the short caption when the step has one.
export const perkCaption = (step) => step?.caption ?? step?.title ?? "";
