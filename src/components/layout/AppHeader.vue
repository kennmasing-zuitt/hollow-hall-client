<script setup>
    import {
        computed,
        nextTick,
        onBeforeUnmount,
        onMounted,
        ref,
        useTemplateRef,
        watch,
    } from "vue";
    import { RouterLink, useRoute } from "vue-router";
    import { CART_COUNT } from "../../mocks/cart.js";
    import { useAuthStore } from "../../mods/auth/auth.store.js";
    import SearchBand from "./SearchBand.vue";

    const route = useRoute();
    const auth = useAuthStore();
    const menu = useTemplateRef("menu");
    const toggler = useTemplateRef("toggler");
    const searchToggle = useTemplateRef("searchToggle");
    const band = useTemplateRef("band");

    // The search band is closed on every page and every visit.
    const searchOpen = ref(false);

    async function toggleSearch() {
        searchOpen.value = !searchOpen.value;
        if (!searchOpen.value) return;
        await nextTick();
        band.value?.focusWhat();
    }

    function onKeydown(event) {
        if (event.key !== "Escape" || !searchOpen.value) return;
        searchOpen.value = false;
        searchToggle.value?.focus();
    }

    onMounted(() => document.addEventListener("keydown", onKeydown));
    onBeforeUnmount(() => document.removeEventListener("keydown", onKeydown));

    // The public user has no firstName, so take the first word of the name.
    const firstName = computed(() => auth.user?.name?.trim().split(/\s+/)[0] ?? "");
    const cartLabel = `Cart · ${String(CART_COUNT).padStart(2, "0")}`;

    watch(
        () => route.fullPath,
        () => {
            searchOpen.value = false;
            if (menu.value?.classList.contains("show")) toggler.value.click();
        },
    );
</script>

<template>
    <header class="ah-header">
        <nav class="navbar navbar-expand-md ah-nav" aria-label="Main">
            <RouterLink class="navbar-brand ah-brand" to="/">
                <span class="ah-brand-name">Hollow Hall</span>
            </RouterLink>
            <button
                ref="toggler"
                class="navbar-toggler"
                type="button"
                data-bs-toggle="collapse"
                data-bs-target="#main-nav"
                aria-controls="main-nav"
                aria-expanded="false"
                aria-label="Toggle navigation"
            >
                <span class="navbar-toggler-icon"></span>
            </button>
            <div id="main-nav" ref="menu" class="collapse navbar-collapse">
                <div class="navbar-nav ah-nav-links">
                    <RouterLink class="nav-link" to="/events">What's on</RouterLink>
                    <RouterLink class="nav-link" to="/venues">Venues</RouterLink>
                    <RouterLink class="nav-link" to="/artists">Artists</RouterLink>
                    <RouterLink class="nav-link" to="/gift-cards">Gift cards</RouterLink>
                    <RouterLink class="nav-link ah-nav-vip" to="/vip">VIP</RouterLink>
                </div>
                <div class="navbar-nav ah-nav-account">
                    <template v-if="auth.isSignedIn">
                        <RouterLink class="nav-link" to="/account">{{ firstName }}</RouterLink>
                        <RouterLink class="nav-link" to="/my-bookings">My bookings</RouterLink>
                    </template>
                    <template v-else>
                        <RouterLink class="nav-link" to="/sign-in">Sign in</RouterLink>
                        <RouterLink class="nav-link" to="/cart">{{ cartLabel }}</RouterLink>
                    </template>
                </div>
            </div>
            <button
                ref="searchToggle"
                class="ah-search-toggle"
                :class="{ 'ah-search-toggle--open': searchOpen }"
                type="button"
                aria-label="Search"
                aria-controls="search-band"
                :aria-expanded="searchOpen ? 'true' : 'false'"
                @click="toggleSearch"
            >
                <svg
                    width="20"
                    height="20"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                    aria-hidden="true"
                    focusable="false"
                >
                    <circle cx="8.5" cy="8.5" r="6" />
                    <path d="M13 13l5 5" />
                </svg>
            </button>
        </nav>
        <SearchBand ref="band" :open="searchOpen" @submitted="searchOpen = false" />
    </header>
</template>
