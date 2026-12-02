// The single API client. Pages and stores import `api` from here; nothing else
// creates an axios instance.
//
// Auth is a server cookie (httpOnly, set by the API): the client keeps no token.
// The only secret held here is the CSRF token, in memory, never in web storage.
// TODO(EBS-3): the CSRF endpoint (GET /auth/csrf) and header name (X-CSRF-Token)
// are assumptions until the backend exists.
import axios from "axios";
import { mockAdapter } from "./mocks/adapter.js";

const CSRF_HEADER = "X-CSRF-Token";
const MUTATING = new Set(["post", "put", "patch", "delete"]);
// A 401 from these is expected (not signed in, wrong password): not "session ended".
const NO_SESSION_REDIRECT = new Set([
    "/auth/me",
    "/auth/sign-in",
    "/auth/sign-out",
    "/auth/csrf",
    "/auth/lookup",
    "/auth/register",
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

export function clearCsrf() {
    csrfToken = null;
    csrfRequest = null;
}

export function fetchCsrf() {
    csrfRequest ??= api
        .get("/auth/csrf")
        .then(({ data }) => {
            csrfToken = data.token;
            return csrfToken;
        })
        .finally(() => {
            csrfRequest = null;
        });
    return csrfRequest;
}

api.interceptors.request.use(async (config) => {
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

// A new session (sign-in) or no session (sign-out) means the CSRF token is stale.
const CHANGES_SESSION = new Set(["/auth/sign-in", "/auth/sign-out", "/auth/register"]);

api.interceptors.response.use(
    (response) => {
        if (CHANGES_SESSION.has(String(response.config.url ?? "").split("?")[0])) clearCsrf();
        return response;
    },
    (error) => {
        const path = String(error.config?.url ?? "").split("?")[0];
        if (error.response?.status === 401 && !NO_SESSION_REDIRECT.has(path)) {
            clearCsrf();
            onUnauthorized?.();
        }
        return Promise.reject(error);
    },
);
