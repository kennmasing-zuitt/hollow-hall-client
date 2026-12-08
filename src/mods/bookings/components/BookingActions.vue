<script setup>
    // The red download button and the three links under the order rows on the booking details
    // page (Figma 51-1306, 51-2854). Shown for a confirmed booking only.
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

    // TODO(EBS-42): the real PDF ticket needs the backend. Until then this only says so.
    function downloadPdf() {
        notify().open({ type: "info", message: "PDF tickets are coming soon" });
    }

    // TODO(EBS-42): replace with the calendar file made by the server when the API has one.
    function addToCalendar() {
        downloadText(
            `${props.booking.ref}.ics`,
            buildIcs(props.booking.event, props.booking.ref),
            "text/calendar;charset=utf-8",
        );
    }
</script>

<template>
    <div class="booking-actions" data-test="booking-actions">
        <button
            type="button"
            class="btn btn-primary booking-actions-download"
            data-test="download-ticket"
            @click="downloadPdf"
        >
            Download ticket (PDF)
        </button>
        <div class="booking-actions-links">
            <TextLink @click="addToCalendar">Add to calendar</TextLink>
            <TextLink :to="gettingThere">Getting there</TextLink>
            <!-- TODO(EBS-42): changing the name on a ticket needs the API. Until then this opens the
                 account page, where the account name is kept. -->
            <TextLink to="/account/profile">Change name</TextLink>
        </div>
    </div>
</template>

<style scoped>
    .booking-actions {
        margin-top: 32px;
    }
    .booking-actions-download {
        justify-content: center;
        width: 100%;
        height: 56px;
    }
    .booking-actions-links {
        display: flex;
        flex-wrap: wrap;
        gap: 9px 24px;
        margin-top: 14px;
    }
    /* The frames set a short arrow (about 12px) here, as on the confirmation page. */
    .booking-actions-links :deep(.text-link) {
        letter-spacing: 0.27em;
    }
    .booking-actions-links :deep(.text-link__arrow) {
        width: 12px;
    }
</style>
