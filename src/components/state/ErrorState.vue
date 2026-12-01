<script setup>
    import { getCurrentInstance } from "vue";

    defineProps({
        title: { type: String, default: "Something went wrong" },
        message: { type: String, default: "" },
    });
    defineEmits(["retry"]);

    // Show the retry button only when the parent listens for "retry".
    const instance = getCurrentInstance();
    const canRetry = () => Boolean(instance.vnode.props?.onRetry);
</script>

<template>
    <div class="state-block state-error" role="alert">
        <div class="label-lg">{{ title }}</div>
        <p v-if="message" class="state-message">{{ message }}</p>
        <button v-if="canRetry()" type="button" class="btn btn-outline" @click="$emit('retry')">
            Try again
        </button>
    </div>
</template>
