<script setup>
    import { computed } from "vue";
    import { formatDateTime } from "../utils/format.js";

    const props = defineProps({
        value: { type: [String, Number, Date], required: true },
        withTime: { type: Boolean, default: true },
    });

    const iso = computed(() => {
        const date = new Date(props.value);
        return Number.isNaN(date.getTime()) ? "" : date.toISOString();
    });
    const text = computed(() => formatDateTime(props.value, { withTime: props.withTime }));
</script>

<template>
    <time class="mono" :datetime="iso">{{ text }}</time>
</template>
