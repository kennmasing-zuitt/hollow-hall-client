<script setup>
    import AuthSubmit from "./AuthSubmit.vue";
    import EmailChip from "./EmailChip.vue";
    import FormField from "../../../components/ui/FormField.vue";
    import { NAME_MAX, PASSWORD_HINT } from "../lib/authForm.js";

    // Step 2 for a new email: create the account.
    const firstName = defineModel("firstName", { type: String, required: true });
    const lastName = defineModel("lastName", { type: String, required: true });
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
        <FormField id="register-first-name" label="First name" :error="errors.firstName">
            <template #default="{ id, invalid, describedby }">
                <input
                    :id="id"
                    v-model="firstName"
                    class="form-control"
                    :class="{ 'is-invalid': invalid }"
                    type="text"
                    name="firstName"
                    autocomplete="given-name"
                    :maxlength="NAME_MAX"
                    required
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                    @input="$emit('edit', 'firstName')"
                />
            </template>
        </FormField>
        <FormField id="register-last-name" label="Last name" :error="errors.lastName">
            <template #default="{ id, invalid, describedby }">
                <input
                    :id="id"
                    v-model="lastName"
                    class="form-control"
                    :class="{ 'is-invalid': invalid }"
                    type="text"
                    name="lastName"
                    autocomplete="family-name"
                    :maxlength="NAME_MAX"
                    required
                    :aria-invalid="invalid ? 'true' : undefined"
                    :aria-describedby="describedby"
                    @input="$emit('edit', 'lastName')"
                />
            </template>
        </FormField>
        <FormField
            id="register-password"
            label="Password"
            :hint="PASSWORD_HINT"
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
