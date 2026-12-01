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

// Developer-only page to check the photo looks. Not in the nav and not in the production build.
const devRoutes = import.meta.env.DEV
    ? [
          {
              path: "/dev/photo-looks",
              name: "PhotoLooks",
              component: () => import("./pages/PhotoLooksPage.vue"),
          },
      ]
    : [];

export const routes = [
    { path: "/", name: "Home", component: HomePage },
    ...placeholders.map(({ path, name, title }) => ({
        path,
        name,
        component: PlaceholderPage,
        meta: { title },
    })),
    ...devRoutes,
    { path: "/:pathMatch(.*)*", name: "Error", component: ErrorPage },
];

export const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes,
});
