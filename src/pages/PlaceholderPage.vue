<script setup>
    import { RouterLink, useRoute } from "vue-router";
    import AdminLayout from "../components/admin/AdminLayout.vue";
    import EmptyState from "../components/state/EmptyState.vue";

    const route = useRoute();
</script>

<template>
    <AdminLayout v-if="route.meta.layout === 'admin'">
        <EmptyState
            heading-tag="h1"
            :title="`${route.meta.title} /`"
            message="Coming soon. This page is not built yet."
        >
            <RouterLink class="ghost" :to="{ name: 'AdminEvents' }">Back to events</RouterLink>
        </EmptyState>
    </AdminLayout>
    <section v-else class="placeholder-page">
        <EmptyState
            heading-tag="h1"
            :title="`${route.meta.title} /`"
            message="Coming soon. This page is not built yet."
        >
            <RouterLink class="ghost" to="/">Back to home</RouterLink>
        </EmptyState>
    </section>
</template>
