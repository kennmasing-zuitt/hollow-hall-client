<script setup>
    // The error line for the whole form (network trouble) and the one red button.
    defineProps({
        label: { type: String, required: true },
        busyLabel: { type: String, required: true },
        submitting: { type: Boolean, default: false },
        error: { type: String, default: "" },
    });
</script>

<template>
    <div class="signin-error mono" aria-live="polite">{{ error }}</div>
    <button type="submit" class="btn btn-primary" :disabled="submitting">
        <span
            v-if="submitting"
            class="spinner-border spinner-border-sm me-2"
            aria-hidden="true"
        ></span>
        {{ submitting ? busyLabel : label }}
    </button>
</template>
