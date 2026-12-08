import { createRouter, createWebHistory } from "vue-router";
import AccountPage from "../pages/AccountPage.vue";
import AdminEventEditPage from "../pages/AdminEventEditPage.vue";
import AdminEventNewPage from "../pages/AdminEventNewPage.vue";
import AdminBookingsPage from "../pages/AdminBookingsPage.vue";
import AdminEnquiriesPage from "../pages/AdminEnquiriesPage.vue";
import AdminEventsPage from "../pages/AdminEventsPage.vue";
import AdminRefundsPage from "../pages/AdminRefundsPage.vue";
import BookingDetailPage from "../pages/BookingDetailPage.vue";
import CheckoutPage from "../pages/CheckoutPage.vue";
import ConfirmationPage from "../pages/ConfirmationPage.vue";
import EnquiryPage from "../pages/EnquiryPage.vue";
import ErrorPage from "../pages/public/ErrorPage.vue";
import EventDetailPage from "../pages/EventDetailPage.vue";
import EventsPage from "../pages/EventsPage.vue";
import HomePage from "../pages/HomePage.vue";
import MyBookingsPage from "../pages/MyBookingsPage.vue";
import NoAccessPage from "../pages/public/NoAccessPage.vue";
import PaymentPage from "../pages/PaymentPage.vue";
import PlaceholderPage from "../pages/public/PlaceholderPage.vue";
import ProfilePage from "../pages/ProfilePage.vue";
import SignInPage from "../pages/SignInPage.vue";
import VipIndexPage from "../pages/VipIndexPage.vue";
import VipPage from "../pages/VipPage.vue";
import VipTicketsPage from "../pages/VipTicketsPage.vue";
import { installAuthGuard } from "./guards.js";

// Route `meta` marks who may open a page: requiresAuth (signed in) or requiresAdmin (admin
// role). Routes without those flags are public. `layout: "admin"` hides the public header
// and footer (the organiser pages have their own).
const adminMeta = (title) => ({ title, requiresAdmin: true, layout: "admin" });

// Developer-only page to check the photo looks. Not in the nav and not in the production build.
const devRoutes = import.meta.env.DEV
    ? [
          {
              path: "/dev/photo-looks",
              name: "PhotoLooks",
              component: () => import("../pages/public/PhotoLooksPage.vue"),
          },
      ]
    : [];

// TODO(EBS-74): Kenneth confirms where the shell routes (NoAccess, Error, PhotoLooks and the
// placeholder pages) live. They stay here until each module card adds its own <area>.routes.js.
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
        meta: { title: "VIP tickets", noFooter: true },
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
    // Account pages with no content yet (EBS-38). They show the "coming soon" page.
    // TODO(EBS-38): replace each placeholder when its page and backend exist.
    {
        path: "/account/security",
        name: "AccountSecurity",
        component: PlaceholderPage,
        meta: { title: "Sign-in and security", requiresAuth: true },
    },
    {
        path: "/account/payment-methods",
        name: "AccountPaymentMethods",
        component: PlaceholderPage,
        meta: { title: "Payment methods", requiresAuth: true },
    },
    {
        path: "/account/notifications",
        name: "AccountNotifications",
        component: PlaceholderPage,
        meta: { title: "Notifications", requiresAuth: true },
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
    // Organiser pages (EBS-14). Only administrators may open them.
    { path: "/admin", name: "Admin", redirect: { name: "AdminEvents" } },
    {
        path: "/admin/events",
        name: "AdminEvents",
        component: AdminEventsPage,
        meta: adminMeta("Events"),
    },
    {
        // Makes an empty draft, then goes to step 1 of its editor.
        path: "/admin/events/new",
        name: "AdminEventNew",
        component: AdminEventNewPage,
        meta: adminMeta("New event"),
    },
    {
        // step: details | tickets | publish
        path: "/admin/events/:id/:step(details|tickets|publish)",
        name: "AdminEventEdit",
        component: AdminEventEditPage,
        meta: adminMeta("Edit event"),
    },
    // Bookings of every buyer (EBS-15). Both routes use one page: the list, and with a ref the
    // details (a drawer on wide screens, full screen on narrow ones). The query is kept.
    {
        path: "/admin/bookings",
        name: "AdminBookings",
        component: AdminBookingsPage,
        meta: adminMeta("Bookings"),
    },
    {
        path: "/admin/bookings/:ref",
        name: "AdminBookingDetail",
        component: AdminBookingsPage,
        meta: adminMeta("Booking"),
    },
    // The Skybox enquiry inbox (EBS-18). Same pattern: one page, details with a ref.
    {
        path: "/admin/enquiries",
        name: "AdminEnquiries",
        component: AdminEnquiriesPage,
        meta: adminMeta("Enquiries"),
    },
    {
        path: "/admin/enquiries/:ref",
        name: "AdminEnquiryDetail",
        component: AdminEnquiriesPage,
        meta: adminMeta("Enquiry"),
    },
    // Refunds: filter by status and retry a failed one (EBS-23).
    {
        path: "/admin/refunds",
        name: "AdminRefunds",
        component: AdminRefundsPage,
        meta: adminMeta("Refunds"),
    },
    // Organiser Reports and Settings (EBS-44): the menu shows them, the pages are not built.
    // TODO(EBS-44): replace each placeholder when its page and backend exist.
    {
        path: "/admin/reports",
        name: "AdminReports",
        component: PlaceholderPage,
        meta: adminMeta("Reports"),
    },
    {
        path: "/admin/settings",
        name: "AdminSettings",
        component: PlaceholderPage,
        meta: adminMeta("Settings"),
    },
    // Header links with no page yet (EBS-25). They show the "coming soon" page.
    // TODO(EBS-n): replace each placeholder when its page and backend exist.
    {
        path: "/venues",
        name: "Venues",
        component: PlaceholderPage,
        meta: { title: "Venues" },
    },
    {
        path: "/artists",
        name: "Artists",
        component: PlaceholderPage,
        meta: { title: "Artists" },
    },
    {
        path: "/gift-cards",
        name: "GiftCards",
        component: PlaceholderPage,
        meta: { title: "Gift cards" },
    },
    {
        path: "/cart",
        name: "Cart",
        component: PlaceholderPage,
        meta: { title: "Cart" },
    },
    { path: "/sign-in", name: "SignIn", component: SignInPage, meta: { title: "Sign in" } },
    { path: "/no-access", name: "NoAccess", component: NoAccessPage, meta: { title: "No access" } },
    {
        // Book goes here with ?lines=<tier>:<n>,... (older links: ?tier=<id>&qty=<n>).
        // The page holds the tickets and adds &hold=<id>.
        path: "/events/:id/checkout",
        name: "Checkout",
        component: CheckoutPage,
        meta: { title: "Checkout", requiresAuth: true, noFooter: true },
    },
    {
        path: "/events/:id/checkout/payment",
        name: "CheckoutPayment",
        component: PaymentPage,
        meta: { title: "Payment", requiresAuth: true, noFooter: true },
    },
    {
        // The page after payment. It reads the booking from the server by ref.
        // The payment step redirects here with the new ref.
        path: "/bookings/:ref/confirmation",
        name: "BookingConfirmation",
        component: ConfirmationPage,
        meta: { title: "Confirmation", requiresAuth: true },
    },
    {
        // The Skybox enquiry form. Guests sign in first, then come back here.
        path: "/events/:id/enquire/:tierId",
        name: "Enquire",
        component: EnquiryPage,
        meta: { title: "Enquiry", requiresAuth: true },
    },
    ...devRoutes,
    { path: "/:pathMatch(.*)*", name: "Error", component: ErrorPage },
];

export const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes,
    scrollBehavior(to, from, saved) {
        if (saved) return saved;
        // Links like #compare scroll to that element. If it is not on the page yet (a page that
        // is still loading), the page scrolls itself once it has loaded.
        if (to.hash) {
            try {
                return document.querySelector(to.hash) ? { el: to.hash } : false;
            } catch {
                return false; // not a valid selector
            }
        }
        // Moving between pages of the events list: back to the top.
        if (to.name === "Events" && from.name === "Events" && to.query.page !== from.query.page) {
            return { top: 0 };
        }
        return false;
    },
});

installAuthGuard(router);

// Browser tab title: "<page> · Hollow Hall", or just the site name.
router.afterEach((to) => {
    document.title = to.meta.title ? `${to.meta.title} · Hollow Hall` : "Hollow Hall";
});
