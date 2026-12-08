<script setup>
    import { RouterLink } from "vue-router";
    import EmptyState from "../../components/ui/EmptyState.vue";
</script>

<template>
    <section class="placeholder-page">
        <EmptyState
            heading-tag="h1"
            title="No access /"
            message="Your account cannot open this page. If you think this is a mistake, contact support."
        >
            <RouterLink class="ghost" to="/">Back to home</RouterLink>
        </EmptyState>
    </section>
</template>
