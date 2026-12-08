import EventDetailPage from "../../pages/public/EventDetailPage.vue";
import EventsPage from "../../pages/public/EventsPage.vue";
import HomePage from "../../pages/public/HomePage.vue";

export const eventsRoutes = [
    { path: "/", name: "Home", component: HomePage },
    { path: "/events", name: "Events", component: EventsPage, meta: { title: "Events" } },
    {
        path: "/events/:id",
        name: "EventDetail",
        component: EventDetailPage,
        meta: { title: "Event" },
    },
];
