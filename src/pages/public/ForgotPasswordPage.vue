<script setup>
    import { nextTick, onMounted, ref } from "vue";
    import { RouterLink } from "vue-router";
    import AuthSubmit from "../../mods/auth/components/AuthSubmit.vue";
    import FormField from "../../components/ui/FormField.vue";
    import { useAuthStore } from "../../mods/auth/auth.store.js";
    import {
        EMAIL_MAX,
        NETWORK_ERROR,
        mapServerErrors,
        validateEmail,
    } from "../../mods/auth/lib/authForm.js";

    // Step one of a password reset: the email. The answer is the same for an address with an
    // account and one without, so the page never says which (and never says the mail arrived).
    const SENT = "We've sent a reset link.";

    const auth = useAuthStore();
    const email = ref("");
    const error = ref("");
    const formError = ref(""); // 429 or network trouble, above the button
    const submitting = ref(false);
    const sent = ref(false);
    const area = ref(null);

    async function focusField() {
        await nextTick();
        const root = area.value;
        (root?.querySelector(".is-invalid") ?? root?.querySelector("input"))?.focus();
    }

    async function focusMessage() {
        await nextTick();
        area.value?.querySelector("[data-test=reset-sent]")?.focus();
    }

    async function submit() {
        if (submitting.value) return;
        const problem = validateEmail(email.value);
        if (problem) {
            error.value = problem;
            return focusField();
        }
        email.value = email.value.trim();
        formError.value = "";
        submitting.value = true;
        try {
            await auth.requestPasswordReset(email.value);
            sent.value = true;
            focusMessage();
        } catch (e) {
            const { form, email: emailProblem } = mapServerErrors(e, { email: email.value });
            if (form) formError.value = form;
            else if (emailProblem) {
                error.value = emailProblem;
                focusField();
            } else formError.value = NETWORK_ERROR;
        } finally {
            submitting.value = false;
        }
    }

    onMounted(focusField);
</script>

<template>
    <section class="recovery">
        <div ref="area" class="recovery-main">
            <h1 class="display page-title signin-title">Forgot password</h1>
            <div role="status">
                <p v-if="sent" class="recovery-message" data-test="reset-sent" tabindex="-1">
                    {{ SENT }}
                </p>
            </div>
            <form v-if="!sent" class="signin-form" novalidate @submit.prevent="submit">
                <FormField id="forgot-email" label="Email address" :error="error">
                    <template #default="{ id, invalid, describedby }">
                        <input
                            :id="id"
                            v-model="email"
                            class="form-control"
                            :class="{ 'is-invalid': invalid }"
                            type="email"
                            :maxlength="EMAIL_MAX"
                            name="email"
                            autocomplete="username"
                            required
                            :aria-invalid="invalid ? 'true' : undefined"
                            :aria-describedby="describedby"
                            @input="error = ''"
                        />
                    </template>
                </FormField>
                <AuthSubmit
                    label="Send reset link"
                    busy-label="Sending"
                    :submitting="submitting"
                    :error="formError"
                />
            </form>
            <RouterLink to="/sign-in" class="recovery-back">Back to sign in</RouterLink>
        </div>
    </section>
</template>
