<script setup>
    import { isNavigationFailure, NavigationFailureType, RouterLink, useRouter } from "vue-router";
    import { useAuthStore } from "../../stores/auth.js";

    // Name, member since, and the account links.
    // "sidebar" sits beside the form on wide screens; "list" is the Account page itself.
    // TODO(EBS-9): Sign-in and security, Payment methods and Notifications are not built.
    defineProps({
        name: { type: String, required: true },
        memberSince: { type: String, default: "" },
        variant: {
            type: String,
            default: "sidebar",
            validator: (v) => ["sidebar", "list"].includes(v),
        },
    });

    const router = useRouter();
    const auth = useAuthStore();

    // Go home first so a page can ask to confirm; sign out only if we left.
    async function signOut() {
        const failure = await router.push("/");
        if (failure && !isNavigationFailure(failure, NavigationFailureType.duplicated)) return;
        await auth.signOut();
    }
</script>

<template>
    <nav class="account-nav" :class="`account-nav-${variant}`" aria-label="Account">
        <p class="account-nav-name">{{ name }}</p>
        <p v-if="memberSince" class="label account-nav-since">Member since {{ memberSince }}</p>
        <ul class="account-nav-links">
            <li>
                <RouterLink class="account-nav-link" to="/account/profile">Profile</RouterLink>
            </li>
        </ul>
        <div class="account-nav-extra">
            <RouterLink class="label account-nav-action" to="/my-bookings"
                >My bookings →</RouterLink
            >
            <button type="button" class="label account-nav-action" @click="signOut">
                Sign out
            </button>
        </div>
    </nav>
</template>
