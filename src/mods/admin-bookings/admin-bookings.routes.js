import AdminBookingsPage from "../../pages/admin/AdminBookingsPage.vue";

// Same shape as `adminMeta` in router/index.js (shared by the other admin routes until cards 86-87).
const adminMeta = (title) => ({ title, requiresAdmin: true, layout: "admin" });

export const adminBookingsRoutes = [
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
];
