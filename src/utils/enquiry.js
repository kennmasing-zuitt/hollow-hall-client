// Skybox enquiry: the options, the checks and the reference. The mock server runs the same
// checks as the form, so the real API can replace it later.
//
// TODO(EBS-17): the contact options, the notes limit and the reference format are guesses
// until the backend exists.
export const CONTACT_OPTIONS = [
    { value: "email", label: "Email" },
    { value: "phone", label: "Phone call" },
    { value: "sms", label: "SMS" },
];

export const NOTES_MAX = 500;

const TIME_ZONE = "Asia/Manila";

// Philippine mobile: +63 9xx xxx xxxx or 09xxxxxxxxx (spaces and dashes are ignored).
const MOBILE_PATTERN = /^(\+63|0)9\d{9}$/;

const text = (value) => String(value ?? "").trim();

export const contactLabel = (value) =>
    CONTACT_OPTIONS.find((option) => option.value === value)?.label ?? "";

// Returns { field: message } for each problem. An empty object means the enquiry is fine.
// `maxParty` is the most guests one box takes.
export function validateEnquiry(form, { maxParty = 8 } = {}) {
    const errors = {};
    const partySize = Number(form?.partySize);
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > maxParty) {
        errors.partySize = `Choose between 1 and ${maxParty} guests.`;
    }

    const contact = form?.contact;
    if (!CONTACT_OPTIONS.some((option) => option.value === contact)) {
        errors.contact = "Choose how we should reach you.";
    }

    const mobile = text(form?.mobile);
    if (!mobile && (contact === "phone" || contact === "sms")) {
        errors.mobile = "Enter a mobile number so we can reach you.";
    } else if (mobile && !MOBILE_PATTERN.test(mobile.replace(/[\s-]/g, ""))) {
        errors.mobile = "Use a Philippine mobile number, like +63 917 555 0142 or 0917 555 0142.";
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

// "ENQ-260418-0093": the event date in Manila time (YYMMDD) and a 4-digit sequence.
export function enquiryRef(eventStartsAt, seq) {
    const date = new Date(eventStartsAt);
    const parts = {};
    if (!Number.isNaN(date.getTime())) {
        for (const { type, value } of dateFormatter.formatToParts(date)) parts[type] = value;
    }
    const day = `${parts.year ?? "00"}${parts.month ?? "00"}${parts.day ?? "00"}`;
    return `ENQ-${day}-${String(seq).padStart(4, "0")}`;
}
