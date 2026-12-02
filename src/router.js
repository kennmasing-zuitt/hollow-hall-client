import { createRouter, createWebHistory } from "vue-router";
import AccountPage from "./pages/AccountPage.vue";
import BookingDetailPage from "./pages/BookingDetailPage.vue";
import CheckoutPage from "./pages/CheckoutPage.vue";
import ConfirmationPage from "./pages/ConfirmationPage.vue";
import ErrorPage from "./pages/ErrorPage.vue";
import EventDetailPage from "./pages/EventDetailPage.vue";
import EventsPage from "./pages/EventsPage.vue";
import HomePage from "./pages/HomePage.vue";
import MyBookingsPage from "./pages/MyBookingsPage.vue";
import NoAccessPage from "./pages/NoAccessPage.vue";
import PlaceholderPage from "./pages/PlaceholderPage.vue";
import ProfilePage from "./pages/ProfilePage.vue";
import SignInPage from "./pages/SignInPage.vue";
import VipIndexPage from "./pages/VipIndexPage.vue";
import VipPage from "./pages/VipPage.vue";
import VipTicketsPage from "./pages/VipTicketsPage.vue";
import { installAuthGuard } from "./routerGuard.js";

// Pages that later tickets replace. Each one shows a "Coming soon" state for now.
// `meta` marks who may open it: requiresAuth (signed in) or requiresAdmin (admin role).
// Routes without those flags are public.
const placeholders = [{ path: "/admin", name: "Admin", title: "Admin", requiresAdmin: true }];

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
    { path: "/events", name: "Events", component: EventsPage, meta: { title: "Events" } },
    {
        path: "/events/:id",
        name: "EventDetail",
        component: EventDetailPage,
        meta: { title: "Event" },
    },
    { path: "/vip", name: "VIP", component: VipIndexPage, meta: { title: "VIP" } },
    { path: "/events/:id/vip", name: "VipEvent", component: VipPage, meta: { title: "VIP" } },
    {
        path: "/events/:id/vip/tickets",
        name: "VipTickets",
        component: VipTicketsPage,
        meta: { title: "VIP tickets" },
    },
    {
        path: "/account",
        name: "Account",
        component: AccountPage,
        meta: { title: "Account", requiresAuth: true },
    },
    {
        path: "/account/profile",
        name: "Profile",
        component: ProfilePage,
        meta: { title: "Profile", requiresAuth: true },
    },
    {
        path: "/my-bookings",
        name: "MyBookings",
        component: MyBookingsPage,
        meta: { title: "My bookings", requiresAuth: true },
    },
    {
        path: "/bookings/:ref",
        name: "BookingDetail",
        component: BookingDetailPage,
        meta: { title: "Booking", requiresAuth: true },
    },
    ...placeholders.map(({ path, name, title, ...access }) => ({
        path,
        name,
        component: PlaceholderPage,
        meta: { title, ...access },
    })),
    { path: "/sign-in", name: "SignIn", component: SignInPage, meta: { title: "Sign in" } },
    { path: "/no-access", name: "NoAccess", component: NoAccessPage, meta: { title: "No access" } },
    {
        // Book goes here with ?tier=<id>&qty=<n>. The page holds the tickets and adds &hold=<id>.
        path: "/events/:id/checkout",
        name: "Checkout",
        component: CheckoutPage,
        meta: { title: "Checkout", requiresAuth: true },
    },
    {
        // TODO(EBS-20): the payment step. Continue to payment lands here until it is built.
        path: "/events/:id/checkout/payment",
        name: "CheckoutPayment",
        component: PlaceholderPage,
        meta: { title: "Payment", requiresAuth: true },
    },
    {
        // The page after payment. It reads the booking from the server by ref.
        // TODO(EBS-20): the payment step redirects here with the new ref.
        path: "/bookings/:ref/confirmation",
        name: "BookingConfirmation",
        component: ConfirmationPage,
        meta: { title: "Confirmation", requiresAuth: true },
    },
    ...devRoutes,
    { path: "/:pathMatch(.*)*", name: "Error", component: ErrorPage },
];

export const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes,
    scrollBehavior(to, from, saved) {
        if (saved) return saved;
        // Links like #compare scroll to that element.
        if (to.hash) return { el: to.hash };
        // Moving between pages of the events list: back to the top.
        if (to.name === "Events" && from.name === "Events" && to.query.page !== from.query.page) {
            return { top: 0 };
        }
        return false;
    },
});

installAuthGuard(router);
