<script setup>
    import { computed } from "vue";
    import { useRoute } from "vue-router";
    import AppFooter from "../components/layout/AppFooter.vue";
    import AppHeader from "../components/layout/AppHeader.vue";

    // The public frame: header, the page, footer. A few checkout-flow pages (meta.noFooter)
    // end without the footer.
    const route = useRoute();
    const showFooter = computed(() => !route.meta.noFooter);
</script>

<template>
    <AppHeader />
    <main id="main" class="page" tabindex="-1">
        <slot />
    </main>
    <AppFooter v-if="showFooter" />
</template>
