// Skybox enquiry: the options, the checks and the reference. The mock server runs the same
// checks as the form, and the checks follow the real server (hollow-hall-server v1.3.0,
// enquiryInput.dto.ts): where the two differ, the server wins.
import { formatRef, manilaYYMMDD } from "../../../mocks/refs.js";

export const OCCASION_OPTIONS = [
    { value: "friends", label: "Friends or family" },
    { value: "company", label: "Company or clients" },
    { value: "other", label: "Something else" },
];

export const NOTES_MAX = 500;
export const COMPANY_MAX = 80;

// The stored form of a Philippine mobile number: +639XXXXXXXXX.
const MOBILE_STORED = /^\+639\d{9}$/;

export const MOBILE_MESSAGE = "Enter a Philippine mobile number, for example 0917 555 0142.";

// Same rule as the server (users/db/mobile.ts): 09XXXXXXXXX or +639XXXXXXXXX, spaces and dashes
// ignored. Returns +639XXXXXXXXX, or null for anything else. The browser never stores it: the
// server does. This exists for the check on the form and for mock mode.
export function normalizePhMobile(input) {
    const compact = String(input ?? "")
        .trim()
        .replace(/[\s-]/g, "");
    const normalized = /^09\d{9}$/.test(compact) ? `+63${compact.slice(1)}` : compact;
    return MOBILE_STORED.test(normalized) ? normalized : null;
}

const text = (value) => String(value ?? "").trim();

export const occasionLabel = (value) =>
    OCCASION_OPTIONS.find((option) => option.value === value)?.label ?? "";

// Returns { field: message } for each problem. An empty object means the enquiry is fine.
// `maxParty` is the most guests one box takes.
export function validateEnquiry(form, { maxParty = 8 } = {}) {
    const errors = {};
    const partySize = Number(form?.partySize);
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > maxParty) {
        errors.partySize = `Choose between 1 and ${maxParty} guests.`;
    }

    if (!OCCASION_OPTIONS.some((option) => option.value === form?.occasion)) {
        errors.occasion = "Choose who the box is for.";
    }

    // The mobile number is required for every occasion (server: enquiryInput.dto.ts).
    const mobile = text(form?.mobile);
    if (!mobile) {
        errors.mobile = "Enter a mobile number so we can reach you.";
    } else if (normalizePhMobile(mobile) === null) {
        errors.mobile = MOBILE_MESSAGE;
    }

    if (text(form?.company).length > COMPANY_MAX) {
        errors.company = `Use ${COMPANY_MAX} characters or fewer.`;
    }

    if (text(form?.notes).length > NOTES_MAX) {
        errors.notes = `Use ${NOTES_MAX} characters or fewer.`;
    }
    return errors;
}

// "HHE-260418-0093": the day the enquiry was made in Manila time (YYMMDD, the date made, not the
// event date) and a counter of at least 4 digits. Mock mode only: the server allocates the real
// one.
export function enquiryRef(madeAt, seq) {
    const made = new Date(madeAt);
    const day = Number.isNaN(made.getTime()) ? "000000" : manilaYYMMDD(made);
    return formatRef("HHE", day, seq);
}
