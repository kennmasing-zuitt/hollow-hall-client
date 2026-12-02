<script setup>
    import AccountAvatar from "../components/account/AccountAvatar.vue";
    import AccountNav from "../components/account/AccountNav.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { useProfileData } from "../utils/useProfileData.js";
    import { formatMemberSince, fullNameOf } from "../utils/profile.js";

    // The account hub: who you are, and where to go. Also the mobile menu.
    const { profile, loading, failed, load } = useProfileData();
</script>

<template>
    <section class="account-page">
        <LoadingState v-if="loading" label="Loading your account" />
        <ErrorState
            v-else-if="failed"
            title="We could not load your account"
            message="Check your connection and try again."
            retryable
            @retry="load"
        />
        <div v-else class="account-hub">
            <div class="label">Account /</div>
            <h1 class="display page-title account-title">Account</h1>
            <AccountAvatar class="account-hub-avatar" :profile="profile" />
            <AccountNav
                variant="list"
                :name="fullNameOf(profile)"
                :member-since="formatMemberSince(profile.memberSince)"
            />
        </div>
    </section>
</template>
