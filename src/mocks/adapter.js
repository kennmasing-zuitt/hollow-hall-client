// Mock "server" for the API client. It is an axios adapter, so the request and
// response interceptors in api.js still run: headers, CSRF and 401 handling use
// the same code path as the real API. Turn it off with VITE_USE_MOCKS=false.
//
// TODO(EBS-3): endpoint paths, the CSRF header name and response shapes are
// guesses until the backend exists. Update here and in api.js together.
import { AxiosError } from "axios";
import {
    cancelAdminEvent,
    createAdminEvent,
    getAdminEvent,
    getAdminPick,
    listAdminEvents,
    pickedPublicId,
    publishAdminEvent,
    resetAdminEvents,
    unlistedPublicIds,
    updateAdminEvent,
} from "./adminEvents.js";
import { exportAdminBookings, getAdminBooking, listAdminBookings } from "./adminBookings.js";
import {
    bookingOnlyEvents,
    cancelBooking,
    getBooking,
    listBookings,
    resetBookings,
} from "./bookings.js";
import {
    createEnquiry,
    getAdminEnquiry,
    listAdminEnquiries,
    replyToEnquiry,
    resetEnquiries,
} from "./enquiries.js";
import { mockEvents } from "./events.js";
import { createHold, getHold, releaseHold, resetHolds, updateHold } from "./holds.js";
import { createPayment, getPayment, getPaymentOptions, resetPayments } from "./payments.js";
import { listAdminRefunds, retryAdminRefund } from "./refunds.js";
import { NAME_MAX, EMAIL_MAX, PASSWORD_BYTES, utf8Bytes } from "../mods/auth/lib/authForm.js";
import { paginate, searchEvents, searchProblems } from "../mods/events/lib/eventSearch.js";
import { PHOTO_LIMITS, fullNameOf, normalizeMobile } from "../mods/account/lib/profile.js";
import { getPhoto } from "./photos.js";
import {
    FORGOT_MESSAGE,
    RESET_GONE,
    RESET_INVALID,
    RESET_MESSAGE,
    RESET_TOKEN_PATTERN,
    TOO_MANY,
    forgotLimited,
    openLinkUser,
    resetPasswordResets,
    useLink,
} from "./passwordReset.js";
import { mockUsers, toMeUser, toPublicUser } from "./users.js";

const DELAY_MS = import.meta.env.MODE === "test" ? 0 : 200;
const MUTATING = new Set(["post", "put", "patch", "delete"]);

// The "server" memory: one session (cookie) and its CSRF token.
// `users` is a copy of the mock accounts: registered users are added here, and
// resetMockServer() drops them again.
const server = { userId: null, csrf: null, users: mockUsers.map((user) => ({ ...user })) };

function randomToken() {
    return globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
}

// Test and dev helpers.
export function resetMockServer() {
    server.userId = null;
    server.csrf = null;
    server.users = mockUsers.map((user) => ({ ...user }));
    resetHolds();
    resetPayments();
    resetBookings();
    resetAdminEvents();
    resetEnquiries();
    resetPasswordResets();
}

// Pretend the session cookie ran out. The next protected call answers 401.
export function expireMockSession() {
    server.userId = null;
    server.csrf = null;
}

// The real API will send the photo with the event; the mock joins it by photoId.
// VIP story steps (EBS-7) and tiers with a photoId (the Skybox, EBS-36) get their photo the same way.
const withPhoto = (event) => ({
    ...event,
    photo: getPhoto(event.photoId),
    ...(event.vipStory
        ? { vipStory: event.vipStory.map((step) => ({ ...step, photo: getPhoto(step.photoId) })) }
        : {}),
    ...(event.tiers?.some((tier) => tier.photoId)
        ? {
              tiers: event.tiers.map((tier) =>
                  tier.photoId ? { ...tier, photo: getPhoto(tier.photoId) } : tier,
              ),
          }
        : {}),
});

// The pick is the team's choice, made in the organiser pages (EBS-19), not a flag on the event.
// Like the server (publicEvent.dto.ts): a show that has started reads as "past" on its own link.
const withServerStatus = (event) =>
    event.status !== "cancelled" && new Date(event.startsAt).getTime() < Date.now()
        ? { ...event, status: "past" }
        : event;

const withPick = (event) => ({ ...event, pick: event.id === pickedPublicId() });

// Listings, search and Home leave out events the organiser set to Unlisted (EBS-21). Their own
// link (/events/:id) still works.
const listed = () => {
    const hidden = unlistedPublicIds();
    return mockEvents.filter((event) => !hidden.has(event.id));
};

const upcomingEvents = () =>
    listed()
        .map(withPick)
        .filter((event) => new Date(event.startsAt).getTime() >= Date.now())
        .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));

const currentUser = () => server.users.find((user) => user.id === server.userId) ?? null;

const normalizeEmail = (value) =>
    String(value ?? "")
        .trim()
        .toLowerCase();

// What the profile page sees: the editable fields, the email and the join date.
const toProfile = ({ firstName, lastName, email, mobile, city, createdAt }) => ({
    firstName,
    lastName,
    email,
    mobile,
    city,
    memberSince: createdAt,
});

// The server's validation answers (hollow-hall-server auth.dto.ts, validate.ts). The text is
// Zod's, not UI copy: the client words its own messages (authForm.js mapServerErrors).
const VALIDATION_MESSAGE = "Check the highlighted fields.";
const PASSWORD_MESSAGE = "Password must be 8 to 72 bytes long.";
const nameProblem = (value) =>
    value
        ? `Too big: expected string to have <=${NAME_MAX} characters`
        : "Too small: expected string to have >=1 characters";
const emailProblem = (email) =>
    email.length > EMAIL_MAX || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ? "Invalid email address"
        : "";
const validPasswordBytes = (password) =>
    typeof password === "string" &&
    utf8Bytes(password) >= PASSWORD_BYTES.min &&
    utf8Bytes(password) <= PASSWORD_BYTES.max;

// PATCH /account/profile (hollow-hall-server updateProfile.dto.ts): first and last name are
// required (trimmed, 1 to 50); mobile and city are optional, "" clears them, an omitted key
// stays as it is; a Philippine mobile is stored as +639XXXXXXXXX; any other key is refused.
const FORBIDDEN_KEYS = new Set([
    "email",
    "role",
    "password",
    "passwordHash",
    "id",
    "_id",
    "name",
    "memberSince",
    "createdAt",
    "updatedAt",
    "photoUrl",
    "address",
    "userId",
]);
function checkProfileUpdate(body) {
    const errors = {};
    const values = {};
    const input = body && typeof body === "object" ? body : {};
    for (const [key, label] of [
        ["firstName", "first"],
        ["lastName", "last"],
    ]) {
        const value = typeof input[key] === "string" ? input[key].trim() : "";
        if (!value) errors[key] = `Enter your ${label} name.`;
        else if (value.length > NAME_MAX) errors[key] = `Use ${NAME_MAX} characters or fewer.`;
        else values[key] = value;
    }
    if (input.mobile !== undefined) {
        if (typeof input.mobile !== "string") errors.mobile = "Enter a mobile number as text.";
        else if (!input.mobile.trim()) values.mobile = "";
        else if (!normalizeMobile(input.mobile)) {
            errors.mobile = "Enter a Philippine mobile number, for example 0917 555 0142.";
        } else values.mobile = normalizeMobile(input.mobile);
    }
    if (input.city !== undefined) {
        const city = typeof input.city === "string" ? input.city.trim() : null;
        if (city === null) errors.city = "Enter a city as text.";
        else if (city.length > 60) errors.city = "Use 60 characters or fewer.";
        else values.city = city;
    }
    for (const key of Object.keys(input)) {
        if (["firstName", "lastName", "mobile", "city"].includes(key)) continue;
        errors[key] = FORBIDDEN_KEYS.has(key) ? "This field cannot be changed." : "Unknown field.";
    }
    return { errors, values };
}

// Each route returns [status, data]. `auth: true` means a session is required;
// `admin: true` also needs the admin role (403 for anyone else).
const routes = [
    {
        method: "get",
        path: /^\/auth\/csrf$/,
        handle: () => {
            server.csrf ??= randomToken();
            return [200, { token: server.csrf }];
        },
    },
    {
        method: "get",
        path: /^\/auth\/me$/,
        auth: true,
        handle: () => [200, { user: toMeUser(currentUser()) }],
    },
    {
        method: "post",
        path: /^\/auth\/sign-in$/,
        handle: ({ body }) => {
            const email = normalizeEmail(body?.email);
            const user = server.users.find((u) => u.email === email);
            if (!user || user.password !== body?.password) {
                return [401, { message: "Wrong email or password." }];
            }
            // A new session gets a new CSRF token.
            server.userId = user.id;
            server.csrf = randomToken();
            return [200, { user: toPublicUser(user) }];
        },
    },
    // Does an account exist for this email? Sign-in and register share one first step.
    // TODO(EBS-8): path and shapes are guesses until the backend exists.
    {
        method: "post",
        path: /^\/auth\/lookup$/,
        handle: ({ body }) => {
            const email = normalizeEmail(body?.email);
            if (emailProblem(email))
                return [
                    422,
                    { message: VALIDATION_MESSAGE, errors: { email: emailProblem(email) } },
                ];
            return [200, { exists: server.users.some((u) => u.email === email) }];
        },
    },
    {
        method: "post",
        path: /^\/auth\/register$/,
        handle: ({ body }) => {
            const firstName = String(body?.firstName ?? "").trim();
            const lastName = String(body?.lastName ?? "").trim();
            const errors = {};
            if (!firstName || firstName.length > NAME_MAX)
                errors.firstName = nameProblem(firstName);
            if (!lastName || lastName.length > NAME_MAX) errors.lastName = nameProblem(lastName);
            const email = normalizeEmail(body?.email);
            if (emailProblem(email)) errors.email = emailProblem(email);
            if (!validPasswordBytes(body?.password)) errors.password = PASSWORD_MESSAGE;
            if (Object.keys(errors).length) return [422, { message: VALIDATION_MESSAGE, errors }];

            if (server.users.some((u) => u.email === email)) {
                return [
                    409,
                    {
                        message: "An account with this email already exists.",
                        errors: { email: "An account with this email already exists." },
                    },
                ];
            }
            const user = {
                id: `u_${String(server.users.length + 1).padStart(3, "0")}`,
                name: fullNameOf({ firstName, lastName }),
                firstName,
                lastName,
                email,
                mobile: "",
                city: "",
                createdAt: new Date().toISOString(),
                role: "customer",
                password: body.password,
            };
            server.users.push(user);
            // Registering signs the user in: new session, new CSRF token.
            server.userId = user.id;
            server.csrf = randomToken();
            return [201, { user: toPublicUser(user) }];
        },
    },
    // Password recovery (hollow-hall-server auth module). Both are public, both need the CSRF token.
    // The same 200 for every valid email, known or not (the real server sends the mail afterwards).
    {
        method: "post",
        path: /^\/auth\/forgot-password$/,
        handle: ({ body }) => {
            const email = normalizeEmail(body?.email);
            if (emailProblem(email))
                return [
                    422,
                    { message: VALIDATION_MESSAGE, errors: { email: emailProblem(email) } },
                ];
            if (forgotLimited(email)) return [429, { message: TOO_MANY }];
            return [200, { message: FORGOT_MESSAGE }];
        },
    },
    // Order as on the server: token format (400), password rules (422), then the link (410).
    {
        method: "post",
        path: /^\/auth\/reset-password$/,
        handle: ({ body }) => {
            const token = body?.token;
            if (typeof token !== "string" || !RESET_TOKEN_PATTERN.test(token))
                return [400, { message: RESET_INVALID }];
            if (!validPasswordBytes(body?.password))
                return [
                    422,
                    { message: VALIDATION_MESSAGE, errors: { password: PASSWORD_MESSAGE } },
                ];
            const userId = openLinkUser(token);
            if (!userId) return [410, { message: RESET_GONE }];
            const user = server.users.find((u) => u.id === userId);
            if (user) user.password = body.password;
            useLink(token);
            // Every session of the user ends, the caller's included. Nobody is signed in.
            if (server.userId === userId) expireMockSession();
            return [200, { message: RESET_MESSAGE }];
        },
    },
    // The signed-in user's profile (Account pages): hollow-hall-server account module.
    {
        method: "get",
        path: /^\/account\/profile$/,
        auth: true,
        handle: () => [200, { profile: toProfile(currentUser()) }],
    },
    {
        method: "patch",
        path: /^\/account\/profile$/,
        auth: true,
        handle: ({ body }) => {
            const { errors, values } = checkProfileUpdate(body);
            if (Object.keys(errors).length) return [422, { message: VALIDATION_MESSAGE, errors }];
            const user = currentUser();
            Object.assign(user, values);
            user.name = fullNameOf(user);
            return [200, { profile: toProfile(user), user: toPublicUser(user) }];
        },
    },
    // The server keeps the file on disk and sets the user's photo; no route serves it and the
    // profile has no photo field. The mock answers like the server and keeps no image.
    {
        method: "post",
        path: /^\/account\/profile\/photo$/,
        auth: true,
        handle: ({ body }) => {
            const file = typeof body?.get === "function" ? body.get("photo") : null;
            const refuse = (text) => [422, { message: text, errors: { photo: text } }];
            if (!file || typeof file === "string") return refuse("Choose a photo to upload.");
            if (file.size > PHOTO_LIMITS.maxBytes) return refuse(PHOTO_LIMITS.tooBig);
            if (!PHOTO_LIMITS.types.includes(file.type)) return refuse(PHOTO_LIMITS.wrongType);
            return [200, { ok: true }];
        },
    },
    // Checkout holds (EBS-10). The deadline and the total are worked out in mocks/holds.js.
    {
        method: "post",
        path: /^\/holds$/,
        auth: true,
        handle: ({ body, headers }) =>
            createHold(body, currentUser(), headers?.get?.("Idempotency-Key") ?? undefined),
    },
    {
        method: "get",
        path: /^\/holds\/([^/]+)$/,
        auth: true,
        handle: ({ params }) => getHold(decodeURIComponent(params[0]), currentUser()),
    },
    // EBS-39: changing the tickets on a hold keeps its deadline.
    {
        method: "put",
        path: /^\/holds\/([^/]+)$/,
        auth: true,
        handle: ({ params, body }) =>
            updateHold(decodeURIComponent(params[0]), body, currentUser()),
    },
    {
        method: "delete",
        path: /^\/holds\/([^/]+)$/,
        auth: true,
        handle: ({ params }) => releaseHold(decodeURIComponent(params[0]), currentUser()),
    },
    // The payment step (EBS-20, EBS-93: the shapes of the server). Done in mocks/payments.js.
    // No card data is ever sent.
    {
        method: "get",
        path: /^\/holds\/([^/]+)\/payment-options$/,
        auth: true,
        handle: ({ params }) => getPaymentOptions(decodeURIComponent(params[0]), currentUser()),
    },
    {
        method: "post",
        path: /^\/holds\/([^/]+)\/payments$/,
        auth: true,
        handle: ({ params, body, headers }) =>
            createPayment(
                decodeURIComponent(params[0]),
                body,
                currentUser(),
                headers?.get?.("Idempotency-Key") ?? undefined,
            ),
    },
    {
        method: "get",
        path: /^\/payments\/([^/]+)$/,
        auth: true,
        handle: ({ params }) => getPayment(decodeURIComponent(params[0]), currentUser()),
    },
    // Skybox enquiries (EBS-17). No payment, no hold. Done in mocks/enquiries.js.
    // TODO(EBS-17): path and shapes are guesses until the backend exists.
    {
        method: "post",
        path: /^\/enquiries$/,
        auth: true,
        handle: ({ body }) => createEnquiry(body, currentUser()),
    },
    {
        method: "post",
        path: /^\/auth\/sign-out$/,
        handle: () => {
            // End the session only: registered accounts stay.
            expireMockSession();
            return [200, { ok: true }];
        },
    },
    // One booking, for the Confirmation page (EBS-11). Its status comes from mocks/bookings.js.
    {
        method: "get",
        path: /^\/bookings\/([^/]+)$/,
        auth: true,
        handle: ({ params }) => getBooking(decodeURIComponent(params[0]), currentUser()),
    },
    // Cancel the whole booking and start its refund (EBS-22). Owner only; no body is read.
    // TODO(EBS-22): path and shape are guesses until the backend exists.
    {
        method: "post",
        path: /^\/bookings\/([^/]+)\/cancel$/,
        auth: true,
        handle: ({ params }) => cancelBooking(decodeURIComponent(params[0]), currentUser()),
    },
    // The signed-in user's bookings, for My bookings (EBS-12). Only their own are returned.
    {
        method: "get",
        path: /^\/bookings$/,
        auth: true,
        handle: ({ query }) => listBookings(currentUser(), query),
    },
    // The organiser's events (EBS-14). Admin only. The work is done in mocks/adminEvents.js.
    // TODO(EBS-14): paths and shapes are guesses until the backend exists.
    {
        method: "get",
        path: /^\/admin\/events$/,
        auth: true,
        admin: true,
        handle: ({ query }) => listAdminEvents(query),
    },
    {
        method: "post",
        path: /^\/admin\/events$/,
        auth: true,
        admin: true,
        handle: () => createAdminEvent(),
    },
    // Which event has the Pick of the week now (EBS-19). Must stay before /admin/events/:id.
    // TODO(EBS-19): path and shape are guesses until the backend exists.
    {
        method: "get",
        path: /^\/admin\/events\/pick$/,
        auth: true,
        admin: true,
        handle: () => getAdminPick(),
    },
    {
        method: "get",
        path: /^\/admin\/events\/([^/]+)$/,
        auth: true,
        admin: true,
        handle: ({ params }) => getAdminEvent(decodeURIComponent(params[0])),
    },
    {
        method: "patch",
        path: /^\/admin\/events\/([^/]+)$/,
        auth: true,
        admin: true,
        handle: ({ params, body }) => updateAdminEvent(decodeURIComponent(params[0]), body),
    },
    {
        method: "post",
        path: /^\/admin\/events\/([^/]+)\/publish$/,
        auth: true,
        admin: true,
        handle: ({ params }) => publishAdminEvent(decodeURIComponent(params[0])),
    },
    {
        method: "post",
        path: /^\/admin\/events\/([^/]+)\/cancel$/,
        auth: true,
        admin: true,
        handle: ({ params }) => cancelAdminEvent(decodeURIComponent(params[0])),
    },
    // Every booking, for the organiser (EBS-15). Admin only. Done in mocks/adminBookings.js.
    // TODO(EBS-15): paths and shapes are guesses until the backend exists.
    {
        method: "get",
        path: /^\/admin\/bookings$/,
        auth: true,
        admin: true,
        handle: ({ query }) => listAdminBookings(query),
    },
    // The CSV of every booking that matches. Must stay before /admin/bookings/:ref (EBS-21).
    {
        method: "get",
        path: /^\/admin\/bookings\/export$/,
        auth: true,
        admin: true,
        handle: ({ query }) => exportAdminBookings(query),
    },
    {
        method: "get",
        path: /^\/admin\/bookings\/([^/]+)$/,
        auth: true,
        admin: true,
        handle: ({ params }) => getAdminBooking(decodeURIComponent(params[0])),
    },
    // Refunds for the organiser (EBS-23). Admin only. Done in mocks/refunds.js. A retry reads no body.
    // TODO(EBS-23): paths and shapes are guesses until the backend exists.
    {
        method: "get",
        path: /^\/admin\/refunds$/,
        auth: true,
        admin: true,
        handle: ({ query }) => listAdminRefunds(query),
    },
    {
        method: "post",
        path: /^\/admin\/refunds\/([^/]+)\/retry$/,
        auth: true,
        admin: true,
        handle: ({ params }) => retryAdminRefund(decodeURIComponent(params[0])),
    },
    // The Skybox enquiry inbox for the organiser (EBS-18, EBS-99). Admin only. Done in
    // mocks/enquiries.js, with the answers of hollow-hall-server v1.3.0.
    {
        method: "get",
        path: /^\/admin\/enquiries$/,
        auth: true,
        admin: true,
        handle: ({ query }) => listAdminEnquiries(query),
    },
    {
        method: "get",
        path: /^\/admin\/enquiries\/([^/]+)$/,
        auth: true,
        admin: true,
        handle: ({ params }) => getAdminEnquiry(decodeURIComponent(params[0])),
    },
    {
        method: "post",
        path: /^\/admin\/enquiries\/([^/]+)\/replies$/,
        auth: true,
        admin: true,
        handle: ({ params, body }) =>
            replyToEnquiry(decodeURIComponent(params[0]), body, currentUser()),
    },
    // Upcoming events, earliest first. Paged /events (12 per page) is the Events list ticket.
    { method: "get", path: /^\/events$/, handle: () => [200, upcomingEvents().map(withPhoto)] },
    // Search, filters and paging for the Events list (12 per page). Must stay before /events/:id.
    // Same envelope and 422 as hollow-hall-server v1.3.0.
    {
        method: "get",
        path: /^\/events\/search$/,
        handle: ({ query }) => {
            const errors = searchProblems(query);
            if (Object.keys(errors).length) return [422, { message: VALIDATION_MESSAGE, errors }];
            const result = paginate(
                searchEvents(listed().map(withPick), query, new Date()),
                query.page,
            );
            const venues = [...new Set(upcomingEvents().map((event) => event.venue))].sort();
            const categories = [
                ...new Set(
                    upcomingEvents()
                        .map((event) => event.category)
                        .filter(Boolean),
                ),
            ].sort();
            return [200, { ...result, items: result.items.map(withPhoto), venues, categories }];
        },
    },
    // Must stay before /events/:id. { event: null } when nobody is picked.
    {
        method: "get",
        path: /^\/events\/pick$/,
        handle: () => {
            const event = upcomingEvents().find((e) => e.pick && e.status !== "cancelled");
            return [200, { event: event ? withPhoto(event) : null }];
        },
    },
    {
        method: "get",
        path: /^\/events\/([^/]+)$/,
        handle: ({ params }) => {
            const id = decodeURIComponent(params[0]);
            // Events that only exist for a booking (EBS-42) are found by their link too.
            const event = [...mockEvents, ...bookingOnlyEvents].find((e) => e.id === id);
            return event
                ? [200, withPhoto(withPick(withServerStatus(event)))]
                : [404, { message: "Event not found." }];
        },
    },
];

function parseBody(data) {
    if (typeof data !== "string") return data ?? null;
    try {
        return JSON.parse(data);
    } catch {
        return null;
    }
}

function answer(config, status, data) {
    const response = { data, status, statusText: "", headers: {}, config, request: {} };
    if (!config.validateStatus || config.validateStatus(status)) return response;
    throw new AxiosError(
        `Request failed with status code ${status}`,
        status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
        config,
        response.request,
        response,
    );
}

export async function mockAdapter(config) {
    if (DELAY_MS > 0) await new Promise((resolve) => setTimeout(resolve, DELAY_MS));

    const method = (config.method ?? "get").toLowerCase();
    const path = String(config.url ?? "").split("?")[0];

    for (const route of routes) {
        if (route.method !== method) continue;
        const match = route.path.exec(path);
        if (!match) continue;

        if (route.auth && !currentUser()) {
            return answer(config, 401, { message: "Sign in required." });
        }
        if (route.admin && currentUser().role !== "admin") {
            return answer(config, 403, { message: "Administrators only." });
        }
        if (MUTATING.has(method)) {
            const sent = config.headers?.get?.("X-CSRF-Token");
            if (!server.csrf || sent !== server.csrf) {
                return answer(config, 403, { message: "Invalid CSRF token." });
            }
        }
        const [status, data] = route.handle({
            body: parseBody(config.data),
            params: match.slice(1),
            query: config.params ?? {},
            headers: config.headers,
        });
        return answer(config, status, data);
    }
    return answer(config, 404, { message: "Not found." });
}
