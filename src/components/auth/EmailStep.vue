<script setup>
    import AuthSubmit from "./AuthSubmit.vue";
    import FormField from "../form/FormField.vue";

    // Step 1: only the email address.
    const email = defineModel({ type: String, required: true });
    defineProps({
        error: { type: String, default: "" },
        formError: { type: String, default: "" },
        submitting: { type: Boolean, default: false },
    });
    defineEmits(["submit", "edit"]);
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
    </form>
</template>
