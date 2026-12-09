import ForgotPasswordPage from "../../pages/public/ForgotPasswordPage.vue";
import SetNewPasswordPage from "../../pages/public/SetNewPasswordPage.vue";
import SignInPage from "../../pages/public/SignInPage.vue";

export const authRoutes = [
    { path: "/sign-in", name: "SignIn", component: SignInPage, meta: { title: "Sign in" } },
    {
        path: "/forgot-password",
        name: "ForgotPassword",
        component: ForgotPasswordPage,
        meta: { title: "Forgot password" },
    },
    {
        path: "/reset-password",
        name: "SetNewPassword",
        component: SetNewPasswordPage,
        meta: { title: "Set new password" },
    },
];
