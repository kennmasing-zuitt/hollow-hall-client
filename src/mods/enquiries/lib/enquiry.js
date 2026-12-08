// Skybox enquiry: the options, the checks and the reference. The mock server runs the same
// checks as the form, so the real API can replace it later.
//
// TODO(EBS-17): the notes limit and the reference format are guesses until the backend
// exists.
// TODO(EBS-43): the occasion options and the company limit follow the Figma frame; the API
// does not have them yet.
export const OCCASION_OPTIONS = [
    { value: "friends", label: "Friends or family" },
    { value: "company", label: "Company or clients" },
    { value: "other", label: "Something else" },
];

export const NOTES_MAX = 500;
export const COMPANY_MAX = 80;

const TIME_ZONE = "Asia/Manila";

// Philippine mobile: +63 9xx xxx xxxx or 09xxxxxxxxx (spaces and dashes are ignored).
const MOBILE_PATTERN = /^(\+63|0)9\d{9}$/;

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

    // TODO(EBS-43): the mobile number is required because Figma drops "(optional)" and the
    // contact-method choice that made it conditional is gone.
    const mobile = text(form?.mobile);
    if (!mobile) {
        errors.mobile = "Enter a mobile number so we can reach you.";
    } else if (!MOBILE_PATTERN.test(mobile.replace(/[\s-]/g, ""))) {
        errors.mobile = "Use a Philippine mobile number, like +63 917 555 0142 or 0917 555 0142.";
    }

    if (text(form?.company).length > COMPANY_MAX) {
        errors.company = `Use ${COMPANY_MAX} characters or fewer.`;
    }

    if (text(form?.notes).length > NOTES_MAX) {
        errors.notes = `Use ${NOTES_MAX} characters or fewer.`;
    }
    return errors;
}

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
});

// "HHE-260418-0093": the day the enquiry was made in Manila time (YYMMDD) and a sequence of at
// least 4 digits. Mock mode only: the server allocates the real one.
export function enquiryRef(madeAt, seq) {
    const date = new Date(madeAt);
    const parts = {};
    if (!Number.isNaN(date.getTime())) {
        for (const { type, value } of dateFormatter.formatToParts(date)) parts[type] = value;
    }
    const day = `${parts.year ?? "00"}${parts.month ?? "00"}${parts.day ?? "00"}`;
    return `HHE-${day}-${String(seq).padStart(4, "0")}`;
}
