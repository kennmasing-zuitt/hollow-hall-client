// Profile fields, checks and small helpers for the Account pages.
// The mock server runs the same checks, so the real API can replace it later.
//
// TODO(EBS-9): the field list is a placeholder until FR-02 is decided. It follows the
// Figma frame. Change the fields here and the form, the checks and the mock follow.
export const PROFILE_FIELDS = [
    {
        key: "firstName",
        label: "First name",
        type: "text",
        autocomplete: "given-name",
        required: true,
        maxLength: 50,
        half: true,
    },
    {
        key: "lastName",
        label: "Last name",
        type: "text",
        autocomplete: "family-name",
        required: true,
        maxLength: 50,
        half: true,
    },
    {
        key: "mobile",
        label: "Mobile number (for SMS reminders)",
        // Narrow screens show this shorter label (Figma 390).
        mobileShort: "Mobile number",
        type: "tel",
        autocomplete: "tel",
        placeholder: "+63 917 555 0142",
    },
    {
        key: "city",
        label: "City",
        type: "text",
        autocomplete: "address-level2",
        maxLength: 60,
    },
];

// The account menu: the sidebar shows these four, the Account page adds My bookings.
export const ACCOUNT_LINKS = [
    { label: "Profile", to: "/account/profile" },
    { label: "Sign-in and security", to: "/account/security" },
    { label: "Payment methods", to: "/account/payment-methods" },
    { label: "Notifications", to: "/account/notifications" },
];

const TIME_ZONE = "Asia/Manila";

// Philippine mobile: +63 9xx xxx xxxx or 09xxxxxxxxx (spaces and dashes are ignored).
const MOBILE_PATTERN = /^(\+63|0)9\d{9}$/;

const text = (value) => String(value ?? "").trim();

// Only the editable fields, trimmed.
export function normalizeProfile(profile) {
    return Object.fromEntries(PROFILE_FIELDS.map(({ key }) => [key, text(profile?.[key])]));
}

// Returns { field: message } for each problem. An empty object means the profile is fine.
export function validateProfile(profile) {
    const values = normalizeProfile(profile);
    const errors = {};
    if (!values.firstName) errors.firstName = "Enter your first name.";
    else if (values.firstName.length > 50) errors.firstName = "Use 50 characters or fewer.";
    if (!values.lastName) errors.lastName = "Enter your last name.";
    else if (values.lastName.length > 50) errors.lastName = "Use 50 characters or fewer.";
    if (values.mobile && !MOBILE_PATTERN.test(values.mobile.replace(/[\s-]/g, ""))) {
        errors.mobile = "Use a Philippine mobile number, like +63 917 555 0142 or 0917 555 0142.";
    }
    if (values.city.length > 60) errors.city = "Use 60 characters or fewer.";
    return errors;
}

// True when any field differs from the saved profile (compared after trimming).
export function isProfileDirty(saved, draft) {
    const a = normalizeProfile(saved);
    const b = normalizeProfile(draft);
    return PROFILE_FIELDS.some(({ key }) => a[key] !== b[key]);
}

// "AR" for Ana Reyes. Falls back to the email, then "?".
export function initialsOf(profile) {
    const first = text(profile?.firstName).charAt(0);
    const last = text(profile?.lastName).charAt(0);
    const initials = `${first}${last}`.toUpperCase();
    return initials || text(profile?.email).charAt(0).toUpperCase() || "?";
}

export function fullNameOf(profile) {
    return `${text(profile?.firstName)} ${text(profile?.lastName)}`.trim();
}

const monthFormatter = new Intl.DateTimeFormat("en-PH", {
    timeZone: TIME_ZONE,
    month: "short",
    year: "numeric",
});

// "NOV 2026", in Manila time.
export function formatMemberSince(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const parts = {};
    for (const { type, value: part } of monthFormatter.formatToParts(date)) parts[type] = part;
    return `${parts.month} ${parts.year}`.toUpperCase();
}
