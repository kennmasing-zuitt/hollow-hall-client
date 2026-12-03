<script setup>
    import { computed, useTemplateRef, watch } from "vue";
    import { RouterLink, useRoute } from "vue-router";
    import { CART_COUNT } from "../../mocks/cart.js";
    import { useAuthStore } from "../../stores/auth.js";

    const route = useRoute();
    const auth = useAuthStore();
    const menu = useTemplateRef("menu");
    const toggler = useTemplateRef("toggler");

    // The public user has no firstName, so take the first word of the name.
    const firstName = computed(() => auth.user?.name?.trim().split(/\s+/)[0] ?? "");
    const cartLabel = `Cart · ${String(CART_COUNT).padStart(2, "0")}`;

    watch(
        () => route.fullPath,
        () => {
            if (menu.value?.classList.contains("show")) toggler.value.click();
        },
    );
</script>

<template>
    <header>
        <nav class="navbar navbar-expand-md ah-nav" aria-label="Main">
            <RouterLink class="navbar-brand ah-brand" to="/">
                <span class="ah-brand-name">Hollow Hall</span>
                <span class="ah-brand-tagline">Live · Events · Tickets</span>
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
        </nav>
    </header>
</template>
