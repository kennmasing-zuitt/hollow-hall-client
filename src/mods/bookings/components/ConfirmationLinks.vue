<script setup>
    // The three links under the VIEW MY TICKETS button (Figma 42-1034, 43-1125).
    import { computed } from "vue";
    import { notify } from "../../../lib/notify.js";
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

    // TODO(EBS-41): replace with the calendar file made by the server when the API has one.
    function addToCalendar() {
        downloadText(
            `${props.booking.ref}.ics`,
            buildIcs(props.booking.event, props.booking.ref),
            "text/calendar;charset=utf-8",
        );
    }

    // TODO(EBS-41): the real PDF ticket needs the backend. Until then this only says so.
    function downloadPdf() {
        notify().open({ type: "info", message: "PDF tickets are coming soon" });
    }
</script>

<template>
    <div class="confirmation-links" data-test="confirmation-links">
        <TextLink @click="addToCalendar">Add to calendar</TextLink>
        <TextLink @click="downloadPdf">Download PDF</TextLink>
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
