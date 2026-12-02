<script setup>
    import AccountAvatar from "../components/account/AccountAvatar.vue";
    import AccountNav from "../components/account/AccountNav.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { useProfileData } from "../utils/useProfileData.js";
    import { formatMemberSince, fullNameOf } from "../utils/profile.js";

    // The account hub: who you are, and where to go. Also the mobile menu and, with no
    // desktop frame, the desktop /account page (EBS-38).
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
            <h1 class="visually-hidden">Account</h1>
            <div class="account-hub-head">
                <AccountAvatar :profile="profile" :size="56" />
                <div>
                    <p class="account-hub-name">{{ fullNameOf(profile) }}</p>
                    <p class="label account-hub-since">
                        Member since {{ formatMemberSince(profile.memberSince) }}
                    </p>
                </div>
            </div>
            <AccountNav variant="list" />
        </div>
    </section>
</template>
