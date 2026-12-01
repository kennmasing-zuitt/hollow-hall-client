<script setup>
    defineProps({
        title: { type: String, required: true },
        message: { type: String, default: "" },
        // Use "h1" (or another heading) when the state is the main content of a page.
        headingTag: { type: String, default: "div" },
    });
</script>

<template>
    <div class="state-block state-empty">
        <component :is="headingTag" class="label-lg">{{ title }}</component>
        <p v-if="message" class="state-message">{{ message }}</p>
        <div v-if="$slots.default" class="state-action"><slot /></div>
    </div>
</template>
