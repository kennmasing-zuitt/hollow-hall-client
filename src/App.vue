<script setup>
    import { computed } from "vue";
    import { RouterView, useRoute } from "vue-router";
    import AccountLayout from "./layouts/AccountLayout.vue";
    import AdminLayout from "./layouts/AdminLayout.vue";
    import PublicLayout from "./layouts/PublicLayout.vue";

    // Which frame a page gets. The organiser pages (meta.layout "admin") bring their own header
    // and navigation. The account pages sit in the account section inside the public frame.
    // A module card that adds an account page adds its route name to ACCOUNT_ROUTES.
    const ACCOUNT_ROUTES = ["Account", "Profile"];
    const route = useRoute();
    const isAdmin = computed(() => route.meta.layout === "admin");
    const isAccount = computed(() => ACCOUNT_ROUTES.includes(route.name));
</script>

<template>
    <a class="skip-link" href="#main">Skip to content</a>
    <AdminLayout v-if="isAdmin">
        <RouterView />
    </AdminLayout>
    <PublicLayout v-else>
        <AccountLayout v-if="isAccount">
            <RouterView />
        </AccountLayout>
        <RouterView v-else />
    </PublicLayout>
</template>
