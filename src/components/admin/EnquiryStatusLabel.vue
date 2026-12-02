<script setup>
    // The enquiry status as a dot and a small label. New is bone with a signal dot; Replied is
    // ash. No green (DESIGN.md keeps success for confirmed bookings) and no brass (not VIP).
    import { computed } from "vue";
    import { enquiryStatusLabel } from "../../utils/adminEnquiries.js";

    const props = defineProps({
        status: { type: String, required: true },
    });

    const text = computed(() => enquiryStatusLabel(props.status) || props.status);
</script>

<template>
    <span class="label enquiry-status" :class="`is-${status}`">
        <span class="enquiry-dot" aria-hidden="true" />
        {{ text }}
    </span>
</template>

<style scoped>
    .enquiry-status {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        color: var(--ah-ash);
    }
    .enquiry-dot {
        flex: none;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--ah-ash);
    }
    .enquiry-status.is-new {
        color: var(--ah-bone);
    }
    .enquiry-status.is-new .enquiry-dot {
        background: var(--ah-signal);
    }
</style>
