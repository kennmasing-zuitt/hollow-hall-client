<script setup>
    import { RouterLink } from "vue-router";
    import AuthSubmit from "./AuthSubmit.vue";
    import EmailChip from "./EmailChip.vue";
    import FormField from "../../../components/ui/FormField.vue";

    // Step 2 for an email that already has an account.
    const password = defineModel({ type: String, required: true });
    defineProps({
        email: { type: String, required: true },
        error: { type: String, default: "" },
        formError: { type: String, default: "" },
        submitting: { type: Boolean, default: false },
    });
    defineEmits(["submit", "change-email", "edit"]);
</script>

<template>
    <form class="signin-form" novalidate @submit.prevent="$emit('submit')">
        <EmailChip :email="email" @change="$emit('change-email')" />
        <FormField id="signin-password" label="Password" :error="error">
            <template #default="{ id, invalid, describedby }">
                <input
                    :id="id"
                    v-model="password"
                    class="form-control"
                    :class="{ 'is-invalid': invalid }"
                    type="password"
                    name="password"
                    autocomplete="current-password"
                    required
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                    @input="$emit('edit')"
                />
            </template>
        </FormField>
        <AuthSubmit
            label="Continue"
            busy-label="Signing in"
            :submitting="submitting"
            :error="formError"
        />
        <p class="signin-forgot">
            <RouterLink to="/forgot-password" class="recovery-back">Forgot password?</RouterLink>
        </p>
    </form>
</template>
