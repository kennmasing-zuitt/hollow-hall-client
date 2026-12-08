import AdminRefundsPage from "../../pages/admin/AdminRefundsPage.vue";

// Same shape as `adminMeta` in router/index.js (shared by the other admin routes until card 87).
const adminMeta = (title) => ({ title, requiresAdmin: true, layout: "admin" });

export const adminRefundsRoutes = [
    // Refunds: filter by status and retry a failed one (EBS-23).
    {
        path: "/admin/refunds",
        name: "AdminRefunds",
        component: AdminRefundsPage,
        meta: adminMeta("Refunds"),
    },
];
