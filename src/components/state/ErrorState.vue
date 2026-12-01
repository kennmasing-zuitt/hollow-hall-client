<script setup>
    defineProps({
        title: { type: String, default: "Something went wrong" },
        message: { type: String, default: "" },
        // Show the "Try again" button; the parent listens for "retry".
        retryable: { type: Boolean, default: false },
    });
    defineEmits(["retry"]);
</script>

<template>
    <div class="state-block state-error" role="alert">
        <div class="label-lg">{{ title }}</div>
        <p v-if="message" class="state-message">{{ message }}</p>
        <button v-if="retryable" type="button" class="btn btn-outline" @click="$emit('retry')">
            Try again
        </button>
    </div>
</template>
