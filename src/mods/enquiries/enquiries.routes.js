import EnquiryPage from "../../pages/account/EnquiryPage.vue";

export const enquiriesRoutes = [
    {
        // The Skybox enquiry form. Guests sign in first, then come back here.
        path: "/events/:id/enquire/:tierId",
        name: "Enquire",
        component: EnquiryPage,
        meta: { title: "Enquiry", requiresAuth: true },
    },
];
