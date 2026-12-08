<script setup>
    // The three links under the VIEW MY TICKETS button (Figma 42-1034, 43-1125).
    import { computed } from "vue";
    import { buildIcs } from "../lib/calendar.js";
    import { downloadText } from "../../../lib/download.js";
    import TextLink from "../../../components/ui/TextLink.vue";

    const props = defineProps({
        booking: { type: Object, required: true },
    });

    const gettingThere = computed(() => ({
        name: "EventDetail",
        params: { id: props.booking.event.id },
        hash: "#getting-here",
    }));

    // The server has no calendar file: this one is built here from the event it sent.
    // TODO(EBS-91): Kenneth confirms the calendar stays browser-made.
    function addToCalendar() {
        downloadText(
            `${props.booking.ref}.ics`,
            buildIcs(props.booking.event, props.booking.ref),
            "text/calendar;charset=utf-8",
        );
    }
</script>

<template>
    <div class="confirmation-links" data-test="confirmation-links">
        <TextLink @click="addToCalendar">Add to calendar</TextLink>
        <!-- The server has no PDF ticket (no contract), so this stays off. -->
        <TextLink disabled data-test="download-pdf">Download PDF</TextLink>
        <TextLink :to="gettingThere">Getting there</TextLink>
    </div>
</template>

<style scoped>
    .confirmation-links {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 9px 32px;
    }
    /* Figma 42-1034 sets a short arrow (about 12px) here, not the long one of the shared link. */
    .confirmation-links :deep(.text-link) {
        letter-spacing: 0.27em;
    }
    .confirmation-links :deep(.text-link__arrow) {
        width: 12px;
    }
    @media (max-width: 767.98px) {
        .confirmation-links {
            flex-direction: column;
            align-items: center;
        }
    }
</style>
