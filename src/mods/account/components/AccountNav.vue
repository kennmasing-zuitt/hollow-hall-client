<script setup>
    import { isNavigationFailure, NavigationFailureType, RouterLink, useRouter } from "vue-router";
    import { useAuthStore } from "../../auth/auth.store.js";
    import { signOutAndLeave } from "../../auth/lib/signOut.js";
    import { ACCOUNT_LINKS } from "../lib/profile.js";
    import TextLink from "../../../components/ui/TextLink.vue";

    // The account links.
    // "sidebar" sits beside the form on wide screens: name, four links, My bookings, Sign out.
    // "list" is the Account page itself: five rows with arrows, then Sign out.
    // TODO(EBS-38): Sign-in and security, Payment methods and Notifications are placeholders.
    const props = defineProps({
        name: { type: String, default: "" },
        memberSince: { type: String, default: "" },
        variant: {
            type: String,
            default: "sidebar",
            validator: (v) => ["sidebar", "list"].includes(v),
        },
    });

    const router = useRouter();
    const auth = useAuthStore();

    const links =
        props.variant === "list"
            ? [...ACCOUNT_LINKS, { label: "My bookings", to: "/my-bookings" }]
            : ACCOUNT_LINKS;

    // Go home first so a page can ask to confirm; sign out only if we left.
    async function signOut() {
        const failure = await router.push("/");
        if (failure && !isNavigationFailure(failure, NavigationFailureType.duplicated)) return;
        await signOutAndLeave(auth, router);
    }
</script>

<template>
    <nav class="account-nav" :class="`account-nav-${variant}`" aria-label="Account">
        <template v-if="variant === 'sidebar'">
            <p class="account-nav-name">{{ name }}</p>
            <p v-if="memberSince" class="label account-nav-since">Member since {{ memberSince }}</p>
        </template>
        <ul class="account-nav-links">
            <li v-for="link in links" :key="link.to">
                <RouterLink class="account-nav-link" :to="link.to">
                    <span>{{ link.label }}</span>
                    <span v-if="variant === 'list'" class="account-nav-arrow" aria-hidden="true">
                        →
                    </span>
                </RouterLink>
            </li>
        </ul>
        <div class="account-nav-extra">
            <TextLink v-if="variant === 'sidebar'" to="/my-bookings">My bookings</TextLink>
            <button type="button" class="label account-nav-action" @click="signOut">
                Sign out
            </button>
        </div>
    </nav>
</template>
