<script setup>
    import { computed } from "vue";
    import { formatDateTime, formatRelativeDateTime } from "../../lib/format.js";

    const props = defineProps({
        value: { type: [String, Number, Date], required: true },
        withTime: { type: Boolean, default: true },
        // "TODAY · 21:00 PHT" / "TOMORROW · 20:00 PHT" instead of the weekday and date.
        relative: { type: Boolean, default: false },
    });

    const iso = computed(() => {
        const date = new Date(props.value);
        return Number.isNaN(date.getTime()) ? "" : date.toISOString();
    });
    const text = computed(() =>
        props.relative
            ? formatRelativeDateTime(props.value)
            : formatDateTime(props.value, { withTime: props.withTime }),
    );
</script>

<template>
    <time class="mono" :datetime="iso">{{ text }}</time>
</template>
