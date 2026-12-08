import BookingDetailPage from "../../pages/account/BookingDetailPage.vue";
import ConfirmationPage from "../../pages/account/ConfirmationPage.vue";
import MyBookingsPage from "../../pages/account/MyBookingsPage.vue";

export const bookingsRoutes = [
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
    {
        // The page after payment. It reads the booking from the server by ref.
        // The payment step redirects here with the new ref.
        path: "/bookings/:ref/confirmation",
        name: "BookingConfirmation",
        component: ConfirmationPage,
        meta: { title: "Confirmation", requiresAuth: true },
    },
];
