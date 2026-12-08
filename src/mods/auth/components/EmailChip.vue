<script setup>
    // The email typed in step one, shown read-only with a way back to change it.
    defineProps({ email: { type: String, required: true } });
    defineEmits(["change"]);
</script>

<template>
    <div class="signin-email-chip">
        <span class="label">Email address</span>
        <div class="signin-email-row">
            <span class="signin-email mono" data-test="email-chip">{{ email }}</span>
            <button type="button" class="signin-change mono" @click="$emit('change')">
                Change email
            </button>
        </div>
    </div>
</template>
