<script setup>
    import { computed, ref, watch } from "vue";
    import { RouterLink } from "vue-router";
    import AccountAvatar from "../components/account/AccountAvatar.vue";
    import AccountNav from "../components/account/AccountNav.vue";
    import ProfileForm from "../components/account/ProfileForm.vue";
    import ErrorState from "../components/state/ErrorState.vue";
    import LoadingState from "../components/state/LoadingState.vue";
    import { updateProfile } from "../services/profile.js";
    import { useAuthStore } from "../stores/auth.js";
    import { mapServerErrors } from "../utils/authForm.js";
    import {
        formatMemberSince,
        fullNameOf,
        isProfileDirty,
        normalizeProfile,
        validateProfile,
    } from "../utils/profile.js";
    import { useProfileData } from "../utils/useProfileData.js";
    import { useUnsavedGuard } from "../utils/useUnsavedGuard.js";

    const auth = useAuthStore();
    const { profile: saved, loading, failed, load } = useProfileData();

    const draft = ref({});
    const errors = ref({});
    const saving = ref(false);
    const justSaved = ref(false);
    const saveFailed = ref(false);

    // Start the form from the saved values (first load and after a retry).
    watch(saved, (value) => {
        if (value) draft.value = normalizeProfile(value);
    });

    const isDirty = computed(
        () => Boolean(saved.value) && isProfileDirty(saved.value, draft.value),
    );

    const status = computed(() => {
        if (saving.value) return "Saving";
        if (isDirty.value) return "Unsaved changes";
        return justSaved.value ? "Saved" : "Nothing to save yet";
    });

    useUnsavedGuard(isDirty);

    function onEdit(next) {
        // Clear the error of each field the user touched.
        const rest = { ...errors.value };
        for (const key of Object.keys(next)) {
            if (next[key] !== draft.value[key]) delete rest[key];
        }
        errors.value = rest;
        draft.value = next;
        justSaved.value = false;
        saveFailed.value = false;
    }

    async function save() {
        if (!isDirty.value || saving.value) return;
        const problems = validateProfile(draft.value);
        if (Object.keys(problems).length) {
            errors.value = problems;
            return;
        }
        saving.value = true;
        saveFailed.value = false;
        try {
            const result = await updateProfile(normalizeProfile(draft.value));
            saved.value = result.profile;
            draft.value = normalizeProfile(result.profile);
            errors.value = {};
            justSaved.value = true;
            if (result.user) auth.setUser(result.user);
        } catch (e) {
            const fields = mapServerErrors(e);
            if (Object.keys(fields).length) errors.value = fields;
            else saveFailed.value = true;
        } finally {
            saving.value = false;
        }
    }
</script>

<template>
    <section class="account-page">
        <LoadingState v-if="loading" label="Loading your profile" />
        <ErrorState
            v-else-if="failed"
            title="We could not load your profile"
            message="Check your connection and try again."
            retryable
            @retry="load"
        />
        <div v-else class="account-layout">
            <AccountNav
                class="account-side"
                variant="sidebar"
                :name="fullNameOf(saved)"
                :member-since="formatMemberSince(saved.memberSince)"
            />
            <div class="account-main">
                <RouterLink class="label account-back" to="/account">← Account</RouterLink>
                <div class="label">Account / Profile</div>
                <h1 class="display page-title account-title">Profile</h1>
                <p class="account-copy">This name goes on your tickets.</p>
                <AccountAvatar class="account-profile-avatar" :profile="saved" />
                <ProfileForm
                    :model-value="draft"
                    :email="saved.email"
                    :errors="errors"
                    :saving="saving"
                    @update:model-value="onEdit"
                    @submit="save"
                />
                <hr class="account-rule" />
                <div class="account-actions">
                    <button
                        type="submit"
                        form="profile-form"
                        class="btn btn-primary"
                        :disabled="!isDirty || saving"
                    >
                        Save changes
                    </button>
                    <p class="label account-status" role="status">{{ status }}</p>
                </div>
                <p v-if="saveFailed" class="signin-error mono" role="alert">
                    We could not save your changes. Check your connection and try again.
                </p>
            </div>
        </div>
    </section>
</template>
