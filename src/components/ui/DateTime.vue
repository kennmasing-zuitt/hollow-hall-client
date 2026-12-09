<script setup>
    import { computed } from "vue";
    import { formatDateTime, formatRelativeDateTime } from "../../lib/format.js";

    const props = defineProps({
        // Nothing (null, undefined, "" or a bad date) renders nothing, not 1 Jan 1970.
        value: { type: [String, Number, Date], default: null },
        withTime: { type: Boolean, default: true },
        // "TODAY · 21:00 PHT" / "TOMORROW · 20:00 PHT" instead of the weekday and date.
        relative: { type: Boolean, default: false },
    });

    const iso = computed(() => {
        if (props.value === null || props.value === undefined || props.value === "") return "";
        const date = new Date(props.value);
        return Number.isNaN(date.getTime()) ? "" : date.toISOString();
    });
    const text = computed(() => {
        if (!iso.value) return "";
        return props.relative
            ? formatRelativeDateTime(props.value)
            : formatDateTime(props.value, { withTime: props.withTime });
    });
</script>

<template>
    <time v-if="iso" class="mono" :datetime="iso">{{ text }}</time>
</template>
