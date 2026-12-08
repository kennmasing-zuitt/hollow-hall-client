<script setup>
    import AuthSubmit from "./AuthSubmit.vue";
    import FormField from "../../../components/ui/FormField.vue";
    import { notify } from "../../../lib/notify.js";
    import { EMAIL_MAX } from "../lib/authForm.js";

    // Step 1: only the email address.
    const email = defineModel({ type: String, required: true });
    defineProps({
        error: { type: String, default: "" },
        formError: { type: String, default: "" },
        submitting: { type: Boolean, default: false },
    });
    defineEmits(["submit", "edit"]);

    // TODO(EBS-3): real Google sign-in needs the auth backend. Until then the button only says so.
    function googleSignIn() {
        notify().open({
            type: "info",
            message: "Google sign-in is not available yet",
            icon: false,
        });
    }
</script>

<template>
    <form class="signin-form" novalidate @submit.prevent="$emit('submit')">
        <FormField id="signin-email" label="Email address" :error="error">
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
                    @input="$emit('edit')"
                />
            </template>
        </FormField>
        <AuthSubmit
            label="Continue"
            busy-label="Checking"
            :submitting="submitting"
            :error="formError"
        />
        <div class="signin-or label" aria-hidden="true">
            <span class="signin-or__line"></span>
            <span>Or</span>
            <span class="signin-or__line"></span>
        </div>
        <button type="button" class="btn btn-outline signin-google" @click="googleSignIn">
            Continue with Google
        </button>
    </form>
</template>
