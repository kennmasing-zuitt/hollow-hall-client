// Pure helpers for the VIP pages (EBS-7).
import { isSelectable, tierAvailability } from "./booking.js";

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
