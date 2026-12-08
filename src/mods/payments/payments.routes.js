import PaymentPage from "../../pages/account/PaymentPage.vue";

export const paymentsRoutes = [
    {
        path: "/events/:id/checkout/payment",
        name: "CheckoutPayment",
        component: PaymentPage,
        meta: { title: "Payment", requiresAuth: true, noFooter: true },
    },
];
