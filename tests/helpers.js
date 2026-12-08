import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { h } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { clearCsrf } from "../src/api.js";
import { resetMockServer } from "../src/mocks/adapter.js";
import { giveBooking } from "../src/mocks/bookings.js";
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
