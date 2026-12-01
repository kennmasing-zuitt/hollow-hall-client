<script setup>
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import EmptyState from "../components/state/EmptyState.vue";
    import { notify } from "../notify.js";
    import { useAuthStore } from "../stores/auth.js";

    const route = useRoute();
    const router = useRouter();
    const auth = useAuthStore();

    // TODO(EBS-8): replace this demo button with the real sign-in form.
    function signInAsDemo() {
        auth.signIn();
        notify().success(`Signed in as ${auth.user.name}`);
        router.push("/");
    }
</script>

<template>
    <section class="placeholder-page">
        <EmptyState
            heading-tag="h1"
            :title="`${route.meta.title} /`"
            message="Coming soon. This page is not built yet."
        >
            <button
                v-if="route.path === '/sign-in'"
                type="button"
                class="btn btn-primary"
                @click="signInAsDemo"
            >
                Sign in as demo user
            </button>
            <RouterLink v-else class="ghost" to="/">Back to home</RouterLink>
        </EmptyState>
    </section>
</template>
