<script setup>
    import { computed, onBeforeUnmount, ref, watch } from "vue";
    import { RouterLink } from "vue-router";
    import AccountAvatar from "../../mods/account/components/AccountAvatar.vue";
    import AccountNav from "../../mods/account/components/AccountNav.vue";
    import PhotoDropZone from "../../mods/account/components/PhotoDropZone.vue";
    import ProfileForm from "../../mods/account/components/ProfileForm.vue";
    import ErrorState from "../../components/ui/ErrorState.vue";
    import LoadingState from "../../components/ui/LoadingState.vue";
    import { currentEpoch } from "../../api.js";
    import { updateProfile, uploadPhoto } from "../../mods/account/account.api.js";
    import { useAuthStore } from "../../mods/auth/auth.store.js";
    import { mapServerErrors } from "../../mods/auth/lib/authForm.js";
    import {
        formatMemberSince,
        fullNameOf,
        isProfileDirty,
        PROFILE_FIELDS,
        normalizeProfile,
        validateProfile,
    } from "../../mods/account/lib/profile.js";
    import { useProfileData } from "../../mods/account/composables/useProfileData.js";
    import { useUnsavedGuard } from "../../lib/useUnsavedGuard.js";

    const PHOTO_FAILED = "We could not upload that photo. Try again.";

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

    // The chosen photo. It is not part of the form's dirty state. The server stores the photo
    // but has no route that serves it and the profile has no photo field, so the preview is
    // the file the user just sent, shown after the server said 200, for this visit only.
    // TODO(EBS-89): Kenneth confirms whether the preview should stay until a serving route exists.
    const photoUrl = ref("");
    const photoError = ref("");
    const uploading = ref(false);
    const progress = ref(0);
    let uploadAbort = null;

    function revokePhoto() {
        if (photoUrl.value) URL.revokeObjectURL(photoUrl.value);
    }
    onBeforeUnmount(() => {
        uploadAbort?.abort();
        revokePhoto();
    });

    // The server's own words for a photo it refused (too big, not a JPG or PNG).
    function photoMessage(e) {
        const text = e?.response?.data?.errors?.photo;
        return e?.response?.status === 422 && typeof text === "string" ? text : PHOTO_FAILED;
    }

    async function onPhoto(file) {
        if (uploading.value) return;
        const epoch = currentEpoch();
        uploadAbort = new AbortController();
        const { signal } = uploadAbort;
        photoError.value = "";
        progress.value = 0;
        uploading.value = true;
        try {
            await uploadPhoto(file, {
                signal,
                onProgress: (fraction) => (progress.value = fraction),
            });
            // The session changed while the file went up: nothing here belongs to this user.
            if (epoch !== currentEpoch() || signal.aborted) return;
            revokePhoto();
            photoUrl.value = URL.createObjectURL(file);
        } catch (e) {
            if (epoch !== currentEpoch() || signal.aborted) return;
            photoError.value = photoMessage(e);
        } finally {
            if (!signal.aborted) uploading.value = false;
        }
    }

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
        const epoch = currentEpoch();
        const sent = normalizeProfile(draft.value);
        try {
            const result = await updateProfile(sent);
            // The session changed while saving: this answer is for someone else's page.
            if (epoch !== currentEpoch()) return;
            saved.value = result.profile;
            draft.value = normalizeProfile(result.profile);
            errors.value = {};
            justSaved.value = true;
            if (result.user) auth.setUser(result.user);
        } catch (e) {
            if (epoch !== currentEpoch()) return;
            // Only fields the form shows can carry an error; anything else is a failed save.
            const known = new Set(PROFILE_FIELDS.map(({ key }) => key));
            const fields = Object.fromEntries(
                Object.entries(mapServerErrors(e, sent)).filter(([key]) => known.has(key)),
            );
            if (Object.keys(fields).length) errors.value = fields;
            else saveFailed.value = true;
        } finally {
            saving.value = false;
        }
    }
</script>

<template>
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
            <div class="account-photo-row">
                <AccountAvatar :profile="saved" :photo-url="photoUrl" />
                <PhotoDropZone :uploading="uploading" :progress="progress" @select="onPhoto" />
            </div>
            <p v-if="photoError" class="signin-error mono" role="alert">{{ photoError }}</p>
            <ProfileForm
                :model-value="draft"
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
                <p class="mono account-status" role="status">{{ status }}</p>
            </div>
            <p v-if="saveFailed" class="signin-error mono" role="alert">
                We could not save your changes. Check your connection and try again.
            </p>
        </div>
    </div>
</template>
