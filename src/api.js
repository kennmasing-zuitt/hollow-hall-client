// The single API client. Pages and stores import `api` from here; nothing else
// creates an axios instance.
//
// Auth is a server cookie (httpOnly, set by the API): the client keeps no token.
// The only secret held here is the CSRF token, in memory, never in web storage.
//
// "Which session is current" has one owner: `sessionEpoch`. It moves whenever the session
// changes (sign-in, register, sign-out, a 401). Every request is stamped with the epoch it
// started in, so a late answer from an older session cannot change the newer one.
import axios from "axios";
import { mockAdapter } from "./mocks/adapter.js";

const CSRF_HEADER = "X-CSRF-Token";
const CSRF_MESSAGE = "Invalid CSRF token.";
const MUTATING = new Set(["post", "put", "patch", "delete"]);
// A 401 from these is expected (not signed in, wrong password): not "session ended".
const NO_SESSION_REDIRECT = new Set([
    "/auth/me",
    "/auth/sign-in",
    "/auth/sign-out",
    "/auth/csrf",
    "/auth/lookup",
    "/auth/register",
    "/auth/forgot-password",
    "/auth/reset-password",
]);

// Mocks are on unless VITE_USE_MOCKS is "false".
export const useMocks = import.meta.env.VITE_USE_MOCKS !== "false";

export const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL,
    withCredentials: true,
    ...(useMocks ? { adapter: mockAdapter } : {}),
});

let csrfToken = null;
let csrfRequest = null;
let sessionEpoch = 0;

export function currentEpoch() {
    return sessionEpoch;
}

// The session changed: forget the token and start a new epoch.
export function clearCsrf() {
    csrfToken = null;
    csrfRequest = null;
    sessionEpoch += 1;
}

export function fetchCsrf() {
    if (!csrfRequest) {
        const epoch = sessionEpoch;
        const request = api
            .get("/auth/csrf")
            .then(({ data }) => {
                // A token fetched for an older session would make the next write fail.
                if (epoch === sessionEpoch) csrfToken = data.token;
                return data.token;
            })
            .finally(() => {
                if (csrfRequest === request) csrfRequest = null;
            });
        csrfRequest = request;
    }
    return csrfRequest;
}

api.interceptors.request.use(async (config) => {
    config.epoch ??= sessionEpoch;
    if (MUTATING.has((config.method ?? "get").toLowerCase())) {
        const token = csrfToken ?? (await fetchCsrf());
        config.headers.set(CSRF_HEADER, token);
    }
    return config;
});

// Registered from main.js so this file does not import the router.
let onUnauthorized = null;
export function setUnauthorizedHandler(handler) {
    onUnauthorized = handler;
}

// A new session (sign-in) or no session (sign-out) means the CSRF token is stale. A password reset
// ends every session of the user on the server, so it moves the epoch too: a poll or a private
// answer that was already on its way is dropped.
const CHANGES_SESSION = new Set([
    "/auth/sign-in",
    "/auth/sign-out",
    "/auth/register",
    "/auth/reset-password",
]);

api.interceptors.response.use(
    (response) => {
        if (CHANGES_SESSION.has(String(response.config.url ?? "").split("?")[0])) clearCsrf();
        return response;
    },
    (error) => {
        const config = error.config;
        const path = String(config?.url ?? "").split("?")[0];
        const current = (config?.epoch ?? sessionEpoch) === sessionEpoch;
        const status = error.response?.status;
        // The server session can end under an open tab: its token is gone too. Ask for a fresh
        // one and send the write once more (only if the session did not change meanwhile).
        if (
            status === 403 &&
            current &&
            !config._csrfRetried &&
            MUTATING.has((config.method ?? "get").toLowerCase()) &&
            error.response.data?.message === CSRF_MESSAGE
        ) {
            config._csrfRetried = true;
            csrfToken = null;
            csrfRequest = null;
            return api.request(config);
        }
        // A 401 from a request sent before the session changed is old news.
        if (status === 401 && current && !NO_SESSION_REDIRECT.has(path)) {
            clearCsrf();
            onUnauthorized?.();
        }
        return Promise.reject(error);
    },
);
