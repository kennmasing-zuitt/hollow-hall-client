// Mock reset links, answering like hollow-hall-server v1.3.0 (auth module: forgotPassword.ts,
// resetPassword.ts, service/passwordReset/resetPassword.ts). The real emailed link is
// /reset-password#token=<43 base64url characters>; these fixed tokens stand in for four of them,
// all for the mock customer u_001, so testers can open each state.
export const RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const token = (name) => name.padEnd(43, "0");

export const RESET_TOKENS = {
    openA: token("MockOpenLinkA"),
    openB: token("MockOpenLinkB"),
    used: token("MockUsedLink"),
    expired: token("MockExpiredLink"),
};

export const FORGOT_MESSAGE = "We've sent a reset link.";
export const RESET_MESSAGE = "Your password has been reset. Sign in with your new password.";
export const RESET_INVALID = "This reset link is not valid.";
export const RESET_GONE = "This reset link has expired or was already used.";
export const TOO_MANY = "Too many requests. Try again later.";

// The server allows 3 requests per email per hour (rateLimit.ts); the 4th is 429.
export const FORGOT_EMAIL_LIMIT = 3;

const initialLinks = () =>
    new Map([
        [RESET_TOKENS.openA, { userId: "u_001", open: true }],
        [RESET_TOKENS.openB, { userId: "u_001", open: true }],
        [RESET_TOKENS.used, { userId: "u_001", open: false }],
        [RESET_TOKENS.expired, { userId: "u_001", open: false }],
    ]);

const state = { links: initialLinks(), forgot: new Map() };

export function resetPasswordResets() {
    state.links = initialLinks();
    state.forgot = new Map();
}

// Counts a forgot-password request for this email. True when it is over the limit.
export function forgotLimited(email) {
    const count = (state.forgot.get(email) ?? 0) + 1;
    state.forgot.set(email, count);
    return count > FORGOT_EMAIL_LIMIT;
}

// The token is well formed (checked by the caller). Returns the link's user id when the link
// is still open, or null when it is used, expired or unknown (410).
export function openLinkUser(value) {
    const link = state.links.get(value);
    return link?.open ? link.userId : null;
}

// A good reset uses the link and cancels the user's other open links, like the server.
export function useLink(value) {
    const { userId } = state.links.get(value);
    for (const link of state.links.values()) {
        if (link.userId === userId) link.open = false;
    }
    return userId;
}
