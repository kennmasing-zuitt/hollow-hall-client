<script setup>
    import FormField from "../form/FormField.vue";
    import { PROFILE_FIELDS } from "../../utils/profile.js";

    // The editable profile fields. The parent owns the draft (v-model) and the save.
    const props = defineProps({
        modelValue: { type: Object, required: true },
        email: { type: String, default: "" },
        errors: { type: Object, default: () => ({}) },
        saving: { type: Boolean, default: false },
    });
    const emit = defineEmits(["update:modelValue", "submit"]);

    function update(key, value) {
        emit("update:modelValue", { ...props.modelValue, [key]: value });
    }
</script>

<template>
    <form id="profile-form" class="profile-form" novalidate @submit.prevent="emit('submit')">
        <div class="profile-fields">
            <FormField
                v-for="field in PROFILE_FIELDS"
                :id="`profile-${field.key}`"
                :key="field.key"
                class="profile-field"
                :class="{ 'profile-field-half': field.half }"
                :label="field.label"
                :error="errors[field.key] ?? ''"
            >
                <template #default="{ id, invalid, describedby }">
                    <input
                        :id="id"
                        class="form-control"
                        :class="{ 'is-invalid': invalid }"
                        :type="field.type"
                        :name="field.key"
                        :value="modelValue[field.key]"
                        :autocomplete="field.autocomplete"
                        :placeholder="field.placeholder"
                        :required="field.required"
                        :readonly="saving"
                        :aria-invalid="invalid ? 'true' : undefined"
                        :aria-describedby="describedby"
                        @input="update(field.key, $event.target.value)"
                    />
                </template>
            </FormField>
            <FormField
                id="profile-email"
                class="profile-field"
                label="Email"
                hint="You sign in with this email. It cannot be changed here."
            >
                <template #default="{ id, describedby }">
                    <input
                        :id="id"
                        class="form-control"
                        type="email"
                        name="email"
                        :value="email"
                        readonly
                        :aria-describedby="describedby"
                    />
                </template>
            </FormField>
        </div>
    </form>
</template>
