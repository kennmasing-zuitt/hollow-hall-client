import AdminEnquiriesPage from "../../pages/admin/AdminEnquiriesPage.vue";

// Same shape as `adminMeta` in router/index.js (shared by the other admin routes until card 87).
const adminMeta = (title) => ({ title, requiresAdmin: true, layout: "admin" });

export const adminEnquiriesRoutes = [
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
];
