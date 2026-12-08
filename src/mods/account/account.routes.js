import AccountPage from "../../pages/account/AccountPage.vue";
import ProfilePage from "../../pages/account/ProfilePage.vue";

export const accountRoutes = [
    {
        path: "/account",
        name: "Account",
        component: AccountPage,
        meta: { title: "Account", requiresAuth: true },
    },
    {
        path: "/account/profile",
        name: "Profile",
        component: ProfilePage,
        meta: { title: "Profile", requiresAuth: true },
    },
];
