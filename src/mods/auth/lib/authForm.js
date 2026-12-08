// Form checks for sign-in and register. Each returns an error message, or "" when fine.
// The mock server runs the same checks, so the real API can replace it later.
// TODO(EBS-8): the password rule (8 characters) is a guess until the backend exists.
export const MIN_PASSWORD_LENGTH = 8;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(value) {
    const email = String(value ?? "").trim();
    if (!email) return "Enter your email address.";
    if (!EMAIL_PATTERN.test(email)) return "Enter a valid email address, like name@example.com.";
    return "";
}

export function validateName(value) {
    return String(value ?? "").trim() ? "" : "Enter your full name.";
}

// `isNew` is true when creating an account (the length rule only applies then).
export function validatePassword(value, { isNew = false } = {}) {
    const password = String(value ?? "");
    if (!password) return "Enter your password.";
    if (isNew && password.length < MIN_PASSWORD_LENGTH) {
        return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
    }
    return "";
}

// Turn a 409 / 422 answer ({ errors: { field: message } }) into { field: message }.
export function mapServerErrors(error) {
    const status = error?.response?.status;
    const errors = error?.response?.data?.errors;
    if ((status === 409 || status === 422) && errors && typeof errors === "object") {
        return Object.fromEntries(
            Object.entries(errors).filter(([, message]) => typeof message === "string"),
        );
    }
    return {};
}
