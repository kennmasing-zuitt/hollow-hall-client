// Form checks for sign-in and register. Each returns an error message, or "" when fine.
// The mock server answers with the real server's limits, so mock mode matches the real contract.
// The limits are the server's (hollow-hall-server auth.dto.ts): names 1..50, email up to 254,
// password 8..72 UTF-8 bytes (bcrypt reads 72 bytes; nothing is cut silently).
// Exported for reuse by the password recovery screens (FE-056).
export const NAME_MAX = 50;
export const EMAIL_MAX = 254;
export const PASSWORD_BYTES = { min: 8, max: 72 };
export const PASSWORD_HINT = "8–72 characters";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_INVALID = "Enter a valid email address, like name@example.com.";
const PASSWORD_TOO_LONG = "Password is too long.";
export const PASSWORD_RANGE = "Use 8–72 characters.";
// A request that never got an answer (offline, 5xx, a refused write): no claim about what happened.
export const NETWORK_ERROR = "We could not reach Hollow Hall. Check your connection and try again.";

// The server counts bytes, not characters: "ñ" is 2 bytes and an emoji is 4.
export function utf8Bytes(value) {
    return new TextEncoder().encode(String(value ?? "")).length;
}

export function validateEmail(value) {
    const email = String(value ?? "").trim();
    if (!email) return "Enter your email address.";
    if (email.length > EMAIL_MAX || !EMAIL_PATTERN.test(email)) return EMAIL_INVALID;
    return "";
}

function validateOneName(value, missing) {
    const name = String(value ?? "").trim();
    if (!name) return missing;
    if (name.length > NAME_MAX) return `Use ${NAME_MAX} characters or fewer.`;
    return "";
}

export function validateFirstName(value) {
    return validateOneName(value, "Enter your first name.");
}

export function validateLastName(value) {
    return validateOneName(value, "Enter your last name.");
}

// A new password: 8 to 72 bytes. Not trimmed: spaces count, and the server does not trim either.
export function validateNewPassword(value) {
    const password = String(value ?? "");
    if (!password) return "Enter your password.";
    const bytes = utf8Bytes(password);
    if (bytes > PASSWORD_BYTES.max) return PASSWORD_TOO_LONG;
    if (bytes < PASSWORD_BYTES.min) return PASSWORD_RANGE;
    return "";
}

// `isNew` is true when creating an account. The server checks a sign-in password for presence
// only, so an account made under an older rule can still sign in.
export function validatePassword(value, { isNew = false } = {}) {
    if (isNew) return validateNewPassword(value);
    return String(value ?? "") ? "" : "Enter your password.";
}

// Server messages are Zod text, not UI copy. Show the client's own words for the fields it
// checks itself ("bytes" never reaches the user), and the server's text for a conflict (409).
function fieldMessage(field, message, status, values) {
    if (status === 409) return message;
    if (field === "password") return validateNewPassword(values?.password) || PASSWORD_RANGE;
    if (field === "email") return validateEmail(values?.email) || EMAIL_INVALID;
    if (field === "firstName")
        return validateFirstName(values?.firstName) || "Check your first name.";
    if (field === "lastName") return validateLastName(values?.lastName) || "Check your last name.";
    return message;
}

// Turn a failed request into { field: message } for the form.
// 409 / 422: { errors: { field: message } }. 429: { form: message } (shown above the button).
// `values` is what was sent, so the message can match what the user typed.
export function mapServerErrors(error, values = {}) {
    const status = error?.response?.status;
    const data = error?.response?.data;
    if (status === 429 && typeof data?.message === "string") return { form: data.message };
    const errors = data?.errors;
    if ((status === 409 || status === 422) && errors && typeof errors === "object") {
        return Object.fromEntries(
            Object.entries(errors)
                .filter(([, message]) => typeof message === "string")
                .map(([field, message]) => [field, fieldMessage(field, message, status, values)]),
        );
    }
    return {};
}
