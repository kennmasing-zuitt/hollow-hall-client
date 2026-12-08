<script setup>
    import AuthSubmit from "./AuthSubmit.vue";
    import EmailChip from "./EmailChip.vue";
    import FormField from "../../../components/ui/FormField.vue";
    import { MIN_PASSWORD_LENGTH } from "../lib/authForm.js";

    // Step 2 for a new email: create the account.
    const name = defineModel("name", { type: String, required: true });
    const password = defineModel("password", { type: String, required: true });
    defineProps({
        email: { type: String, required: true },
        errors: { type: Object, default: () => ({}) },
        formError: { type: String, default: "" },
        submitting: { type: Boolean, default: false },
    });
    defineEmits(["submit", "change-email", "edit"]);
</script>

<template>
    <form class="signin-form" novalidate @submit.prevent="$emit('submit')">
        <EmailChip :email="email" @change="$emit('change-email')" />
        <FormField id="register-name" label="Full name" :error="errors.name">
            <template #default="{ id, invalid, describedby }">
                <input
                    :id="id"
                    v-model="name"
                    class="form-control"
                    :class="{ 'is-invalid': invalid }"
                    type="text"
                    name="name"
                    autocomplete="name"
                    required
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                    @input="$emit('edit', 'name')"
                />
            </template>
        </FormField>
        <FormField
            id="register-password"
            label="Password"
            :hint="`At least ${MIN_PASSWORD_LENGTH} characters.`"
            :error="errors.password"
        >
            <template #default="{ id, invalid, describedby }">
                <input
                    :id="id"
                    v-model="password"
                    class="form-control"
                    :class="{ 'is-invalid': invalid }"
                    type="password"
                    name="new-password"
                    autocomplete="new-password"
                    required
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                    @input="$emit('edit', 'password')"
                />
            </template>
        </FormField>
        <AuthSubmit
            label="Create account"
            busy-label="Creating account"
            :submitting="submitting"
            :error="formError"
        />
    </form>
</template>
