import VipIndexPage from "../../pages/public/VipIndexPage.vue";
import VipPage from "../../pages/public/VipPage.vue";
import VipTicketsPage from "../../pages/public/VipTicketsPage.vue";

export const vipRoutes = [
    { path: "/vip", name: "VIP", component: VipIndexPage, meta: { title: "VIP" } },
    { path: "/events/:id/vip", name: "VipEvent", component: VipPage, meta: { title: "VIP" } },
    {
        path: "/events/:id/vip/tickets",
        name: "VipTickets",
        component: VipTicketsPage,
        meta: { title: "VIP tickets", noFooter: true },
    },
];
