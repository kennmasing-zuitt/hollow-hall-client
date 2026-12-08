import AdminEventEditPage from "../../pages/admin/AdminEventEditPage.vue";
import AdminEventNewPage from "../../pages/admin/AdminEventNewPage.vue";
import AdminEventsPage from "../../pages/admin/AdminEventsPage.vue";

// Same shape as `adminMeta` in router/index.js (shared by the other admin routes until cards 85-87).
const adminMeta = (title) => ({ title, requiresAdmin: true, layout: "admin" });

export const adminEventsRoutes = [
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
];
