import { createRouter, createWebHistory } from "vue-router";
import ErrorPage from "./pages/ErrorPage.vue";
import HomePage from "./pages/HomePage.vue";
import PlaceholderPage from "./pages/PlaceholderPage.vue";

// Pages that later tickets replace. Each one shows a "Coming soon" state for now.
const placeholders = [
    { path: "/events", name: "Events", title: "Events" },
    { path: "/vip", name: "VIP", title: "VIP" },
    { path: "/sign-in", name: "SignIn", title: "Sign in" },
    { path: "/my-bookings", name: "MyBookings", title: "My bookings" },
    { path: "/account", name: "Account", title: "Account" },
];

export const routes = [
    { path: "/", name: "Home", component: HomePage },
    ...placeholders.map(({ path, name, title }) => ({
        path,
        name,
        component: PlaceholderPage,
        meta: { title },
    })),
    { path: "/:pathMatch(.*)*", name: "Error", component: ErrorPage },
];

export const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes,
});
