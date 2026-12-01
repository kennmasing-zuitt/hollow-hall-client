<script setup>
    import { RouterView } from "vue-router";
    import AppFooter from "./components/layout/AppFooter.vue";
    import AppHeader from "./components/layout/AppHeader.vue";
</script>

<template>
    <a class="skip-link" href="#main">Skip to content</a>
    <AppHeader />
    <main id="main" class="page" tabindex="-1"><RouterView /></main>
    <AppFooter />
</template>
