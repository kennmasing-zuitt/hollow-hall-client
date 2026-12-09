<script setup>
    import { computed, nextTick, onMounted, ref } from "vue";
    import { RouterLink, useRoute, useRouter } from "vue-router";
    import AuthSubmit from "../../mods/auth/components/AuthSubmit.vue";
    import FormField from "../../components/ui/FormField.vue";
    import { useAuthStore } from "../../mods/auth/auth.store.js";
    import {
        NETWORK_ERROR,
        PASSWORD_HINT,
        PASSWORD_RANGE,
        mapServerErrors,
        validateNewPassword,
    } from "../../mods/auth/lib/authForm.js";
    import { takeResetToken } from "../../mods/auth/lib/resetToken.js";

    const route = useRoute();
    const router = useRouter();
    const auth = useAuthStore();

    // First thing, before any await: the token leaves the address bar. It lives in this local
    // variable only (no ref, store, route query or storage) and goes out in the POST body.
    let token = takeResetToken(window.location, window.history);
    // The router still holds the fragment in its own current route: take it out there too.
    if (route.hash) router.replace({ path: route.path, query: route.query, hash: "" });

    // "form" | "malformed" (no token, or 400) | "gone" (410) | "rejected" (422) | "done" (200)
    const state = ref(token ? "form" : "malformed");
    const password = ref("");
    const error = ref("");
    const rejected = ref("");
    const formError = ref("");
    const submitting = ref(false);
    const root = ref(null);

    const TITLES = {
        form: "Set new password",
        malformed: "Invalid reset link",
        gone: "Link used or expired",
        rejected: "Password not accepted",
        done: "Password reset",
    };
    const title = computed(() => TITLES[state.value]);
    const showsForm = computed(() => state.value === "form" || state.value === "rejected");

    async function focusFirst() {
        await nextTick();
        const area = root.value;
        const target = showsForm.value
            ? (area?.querySelector(".is-invalid") ?? area?.querySelector("input"))
            : area?.querySelector("h1");
        target?.focus();
    }

    function show(next) {
        state.value = next;
        focusFirst();
    }

    async function submit() {
        if (submitting.value) return;
        const problem = validateNewPassword(password.value);
        if (problem) {
            error.value = problem;
            rejected.value = "";
            return focusFirst();
        }
        error.value = "";
        formError.value = "";
        submitting.value = true;
        try {
            await auth.resetPassword({ token, password: password.value });
            token = "";
            password.value = "";
            show("done");
        } catch (e) {
            const status = e.response?.status;
            if (status === 400) show("malformed");
            else if (status === 410) show("gone");
            else if (status === 422) {
                rejected.value = mapServerErrors(e, { password: password.value }).password ?? PASSWORD_RANGE;
                show("rejected");
            } else formError.value = mapServerErrors(e).form ?? NETWORK_ERROR;
        } finally {
            submitting.value = false;
        }
    }

    onMounted(focusFirst);
</script>

<template>
    <section class="recovery">
        <div ref="root" class="recovery-main">
            <h1 class="display page-title signin-title" tabindex="-1">{{ title }}</h1>

            <p v-if="state === 'malformed'" class="recovery-message">
                This reset link is malformed. Request a new link.
            </p>
            <p v-else-if="state === 'gone'" class="recovery-message">
                This reset link has already been used or has expired. Request a new link.
            </p>
            <p v-else-if="state === 'done'" class="recovery-message">
                Your password has changed. Sign in again.
            </p>
            <p v-else-if="state === 'rejected'" class="recovery-message" role="alert">
                {{ rejected }}
            </p>

            <form v-if="showsForm" class="signin-form" novalidate @submit.prevent="submit">
                <FormField id="reset-password" label="New password" :error="error" :hint="PASSWORD_HINT">
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            v-model="password"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="password"
                            name="password"
                            autocomplete="new-password"
                            required
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="error = ''"
                        />
                    </template>
                </FormField>
                <AuthSubmit
                    :label="state === 'rejected' ? 'Try again' : 'Set new password'"
                    busy-label="Saving"
                    :submitting="submitting"
                    :error="formError"
                />
            </form>
            <RouterLink
                v-else-if="state === 'done'"
                to="/sign-in"
                class="btn btn-primary recovery-action"
                >Sign in again</RouterLink
            >
            <RouterLink v-else to="/forgot-password" class="btn btn-primary recovery-action"
                >Request a new link</RouterLink
            >

            <RouterLink to="/sign-in" class="recovery-back">Back to sign in</RouterLink>
        </div>
    </section>
</template>
