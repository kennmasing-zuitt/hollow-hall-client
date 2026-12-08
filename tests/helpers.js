import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { h } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { clearCsrf } from "../src/api.js";
import { resetMockServer } from "../src/mocks/adapter.js";
import { giveBooking } from "../src/mocks/bookings.js";
import { daysFromNow, mockEvents } from "../src/mocks/events.js";
import AdminLayout from "../src/layouts/AdminLayout.vue";
import { mockUsers } from "../src/mocks/users.js";
import { routes } from "../src/router/index.js";
import { installAuthGuard } from "../src/router/guards.js";

// Fresh mock server (no session) and empty web storage for each test.
export function resetEnvironment() {
    resetMockServer();
    clearCsrf();
    localStorage.clear();
    sessionStorage.clear();
}

// A fresh Pinia store and an in-memory router. Pass { guard: true } to also install
// the sign-in guard.
export async function createTestApp({ guard = false } = {}) {
    const pinia = createPinia();
    setActivePinia(pinia);
    const router = createRouter({ history: createMemoryHistory(), routes });
    if (guard) installAuthGuard(router);
    return { pinia, router };
}

// Mount a component at a path.
export async function mountAt(component, path = "/", options = {}) {
    const { pinia, router } = await createTestApp(options);
    router.push(path);
    await router.isReady();
    const wrapper = mount(component, { global: { plugins: [pinia, router] } });
    return { wrapper, router, pinia };
}

// Mount an organiser page inside the admin frame, as App.vue does: the top bar and the side
// navigation belong to the layout, not to the page.
export function mountInAdminLayout(page, options = {}) {
    return mount({ render: () => h(AdminLayout, null, { default: () => h(page) }) }, options);
}

// Keys in web storage, ignoring vue-router's own scroll position entry.
export function storedKeys() {
    return [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter(
        (key) => key !== "vue-router:scroll",
    );
}

// The first user only has the Figma sample bookings. A test that needs another seeded booking
// (a VIP one, a cancel, a refund state) calls this after resetEnvironment() to own it.
export function bookFor(refs, user = mockUsers[0]) {
    for (const ref of [].concat(refs)) giveBooking(ref, user.id);
}

// One tier line of a booking, as the server sends it in `items`.
export function bookingLine(over = {}) {
    const line = {
        tierId: "ga",
        name: "General admission",
        type: "ga",
        qty: 1,
        unitPrice: 2500,
        inclusions: [],
        ...over,
    };
    return { lineTotal: line.unitPrice * line.qty, ...line };
}

// A zero-price event that exists for a test only. The mock data has no free event (the server has
// no zero-price tier), but the in-app cancel (offered only when nothing was paid) is still tested.
// TODO(EBS-90): Kenneth confirms whether in-app cancel goes: no real booking can have a total of 0.
// It is added to the mock events of the calling test file only (each file has its own modules).
export function addFreeBookingEvent() {
    const event = {
        id: "test-free-event",
        title: "Test free show",
        acts: [],
        venue: "Test Lounge, Makati",
        startsAt: daysFromNow(24, "20:00"),
        doorsAt: daysFromNow(24, "19:00"),
        tiers: [{ id: "ga", name: "General admission", price: 0, inclusions: [] }],
    };
    mockEvents.push(event);
    return event;
}
