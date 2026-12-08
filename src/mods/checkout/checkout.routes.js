import CheckoutPage from "../../pages/account/CheckoutPage.vue";

export const checkoutRoutes = [
    {
        // Book goes here with ?lines=<tier>:<n>,... (older links: ?tier=<id>&qty=<n>).
        // The page holds the tickets and adds &hold=<id>.
        path: "/events/:id/checkout",
        name: "Checkout",
        component: CheckoutPage,
        meta: { title: "Checkout", requiresAuth: true, noFooter: true },
    },
];
