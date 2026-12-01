<script setup>
    import { useTemplateRef, watch } from "vue";
    import {
        isNavigationFailure,
        NavigationFailureType,
        RouterLink,
        useRoute,
        useRouter,
    } from "vue-router";
    import { useAuthStore } from "../../stores/auth.js";

    const route = useRoute();
    const router = useRouter();
    const auth = useAuthStore();
    const menu = useTemplateRef("menu");
    const toggler = useTemplateRef("toggler");

    watch(
        () => route.fullPath,
        () => {
            if (menu.value?.classList.contains("show")) toggler.value.click();
        },
    );

    async function signOut() {
        // Go home first: a page can ask to confirm (unsaved changes). Sign out only if we left.
        const failure = await router.push("/");
        if (failure && !isNavigationFailure(failure, NavigationFailureType.duplicated)) return;
        await auth.signOut();
    }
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
                    <RouterLink class="nav-link" to="/events">Events</RouterLink>
                    <RouterLink class="nav-link" to="/vip">VIP</RouterLink>
                </div>
                <div class="navbar-nav ah-nav-account">
                    <template v-if="auth.isSignedIn">
                        <RouterLink class="nav-link ah-nav-user" to="/account">{{
                            auth.user.name
                        }}</RouterLink>
                        <RouterLink class="nav-link" to="/my-bookings">My bookings</RouterLink>
                        <button type="button" class="nav-link ah-nav-button" @click="signOut">
                            Sign out
                        </button>
                    </template>
                    <RouterLink v-else class="nav-link" to="/sign-in">Sign in</RouterLink>
                </div>
            </div>
        </nav>
    </header>
</template>
