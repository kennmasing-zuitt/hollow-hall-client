// The three photo looks and which part of the site may use each one.
// The look comes from the place, never from the caller, so a red duotone
// cannot end up on a card by accident (DESIGN.md "Photography").
export const LOOKS = {
    duotone: "duotone",
    mono: "mono",
    faded: "faded",
};

export const LOOK_BY_PLACE = {
    hero: LOOKS.duotone,
    poster: LOOKS.duotone,
    card: LOOKS.mono,
    listing: LOOKS.mono,
    thumb: LOOKS.mono,
    pick: LOOKS.faded,
};

export const PLACES = Object.keys(LOOK_BY_PLACE);

export function isPlace(value) {
    return Object.hasOwn(LOOK_BY_PLACE, value);
}

export function lookForPlace(place) {
    return isPlace(place) ? LOOK_BY_PLACE[place] : LOOKS.mono;
}

// "PHOTO: AUTHOR · LICENSE · EDITED". Returns "" when no credit is needed.
// `hideEdited` leaves the EDITED word out (the Figma sign-in photo shows none).
export function formatCredit(credit, { hideEdited = false } = {}) {
    if (!credit || !credit.author) return "";
    const parts = [`PHOTO: ${credit.author.toUpperCase()}`];
    if (credit.license) parts.push(credit.license);
    if (credit.edited && !hideEdited) parts.push("EDITED");
    return parts.join(" · ");
}

// Faded colour is allowed on one image per screen. The first faded photo that
// is mounted keeps the look; any other one falls back to soft monochrome.
// A photo gives its claim back when it unmounts, so a route change resets it.
const fadedOwners = new Set();
let nextOwner = 0;

export function claimFaded() {
    const owner = ++nextOwner;
    if (fadedOwners.size === 0) {
        fadedOwners.add(owner);
        return { owner, granted: true };
    }
    if (import.meta.env.DEV) {
        console.warn(
            "[EventPhoto] Only one faded-colour photo is allowed per screen. Using soft monochrome instead.",
        );
    }
    return { owner, granted: false };
}

export function releaseFaded(owner) {
    fadedOwners.delete(owner);
}
