<script setup>
    import { computed } from "vue";
    import { RouterView, useRoute } from "vue-router";
    import AppFooter from "./components/layout/AppFooter.vue";
    import AppHeader from "./components/layout/AppHeader.vue";

    // The organiser pages (meta.layout "admin") bring their own header and navigation.
    const route = useRoute();
    const isAdmin = computed(() => route.meta.layout === "admin");
    // A few checkout-flow pages (meta.noFooter) end without the footer.
    const showFooter = computed(() => !isAdmin.value && !route.meta.noFooter);
</script>

<template>
    <a class="skip-link" href="#main">Skip to content</a>
    <AppHeader v-if="!isAdmin" />
    <main id="main" class="page" :class="{ 'page-admin': isAdmin }" tabindex="-1">
        <RouterView />
    </main>
    <AppFooter v-if="showFooter" />
</template>
