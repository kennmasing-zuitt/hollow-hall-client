<script setup>
    import { RouterLink, useRoute } from "vue-router";
    import EmptyState from "../../components/ui/EmptyState.vue";

    const route = useRoute();
</script>

<template>
    <EmptyState
        v-if="route.meta.layout === 'admin'"
        heading-tag="h1"
        :title="`${route.meta.title} /`"
        message="Coming soon. This page is not built yet."
    >
        <RouterLink class="ghost" :to="{ name: 'AdminEvents' }">Back to events</RouterLink>
    </EmptyState>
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
